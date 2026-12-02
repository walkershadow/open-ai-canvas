package app

import (
	"testing"
	"time"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

func TestDailyGrantPolicySwitchVersionAndAudit(t *testing.T) {
	db := newBulkUserTestDB(t)
	if err := db.AutoMigrate(&model.DailyGrantPolicy{}, &model.ChannelModel{}, &model.CreditGrant{}); err != nil {
		t.Fatal(err)
	}
	svc := &Service{repo: repository.New(db)}
	admin := &model.User{ID: "admin", Role: model.UserRoleAdmin}
	user := &model.User{ID: "member", Role: model.UserRoleUser}
	if _, err := svc.AdminDailyGrantPolicy(user); err == nil {
		t.Fatal("member read allowed")
	}
	if _, err := svc.UpdateDailyGrantPolicy(user, model.DailyGrantPolicy{}); err == nil {
		t.Fatal("member write allowed")
	}
	draft, err := svc.AdminDailyGrantPolicy(admin)
	if err != nil {
		t.Fatal(err)
	}
	if draft.Enabled || draft.Version != 0 || draft.Timezone != "UTC" {
		t.Fatalf("defaults: %+v", draft)
	}
	draft.AmountMicrocredits = 1234567
	draft.Capabilities = []string{"video"}
	if err := db.Create(&model.ChannelModel{ID: "cm-video", ChannelID: "channel", ModelKey: "video", Capability: "video"}).Error; err != nil {
		t.Fatal(err)
	}
	draft.ModelIDs = []string{"cm-video"}
	saved, err := svc.UpdateDailyGrantPolicy(admin, *draft)
	if err != nil {
		t.Fatal(err)
	}
	if saved.Enabled || saved.Version != 1 || saved.EffectiveFrom.Location() != time.UTC || saved.EffectiveFrom.After(time.Now()) {
		t.Fatalf("saved: %+v", saved)
	}
	if _, err := svc.UpdateDailyGrantPolicy(admin, *draft); err == nil {
		t.Fatal("stale version accepted")
	}
	for _, change := range []func(*model.DailyGrantPolicy){
		func(p *model.DailyGrantPolicy) { p.Enabled = true; p.AmountMicrocredits = 0 },
		func(p *model.DailyGrantPolicy) { p.Timezone = "Asia/Shanghai" },
		func(p *model.DailyGrantPolicy) { p.AmountMicrocredits = -1 },
		func(p *model.DailyGrantPolicy) { p.Capabilities = []string{"unknown"} },
		func(p *model.DailyGrantPolicy) { p.Capabilities = []string{"image"} },
		func(p *model.DailyGrantPolicy) { p.ModelIDs = []string{"cm-video", "cm-video"} },
		func(p *model.DailyGrantPolicy) { p.ModelIDs = []string{"missing"} },
	} {
		req := *saved
		change(&req)
		if _, err := svc.UpdateDailyGrantPolicy(admin, req); err == nil {
			t.Fatal("invalid draft accepted")
		}
	}
	var policies, audits, grants int64
	db.Model(&model.DailyGrantPolicy{}).Count(&policies)
	db.Model(&model.AdminAuditEvent{}).Where("action = ?", "daily_grant_policy.update").Count(&audits)
	db.Model(&model.CreditGrant{}).Count(&grants)
	if policies != 1 || audits != 1 || grants != 0 {
		t.Fatalf("policies/audits/grants: %d/%d/%d", policies, audits, grants)
	}
	saved.Enabled = true
	saved, err = svc.UpdateDailyGrantPolicy(admin, *saved)
	if err != nil || !saved.Enabled {
		t.Fatalf("enable: %v", err)
	}
	saved.Enabled = false
	saved, err = svc.UpdateDailyGrantPolicy(admin, *saved)
	if err != nil || saved.Enabled {
		t.Fatalf("disable: %v", err)
	}
	// An audit write failure must roll back the new version.
	if err := db.Migrator().DropTable(&model.AdminAuditEvent{}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.UpdateDailyGrantPolicy(admin, *saved); err == nil {
		t.Fatal("audit failure ignored")
	}
	latest, err := svc.AdminDailyGrantPolicy(admin)
	if err != nil || latest.Version != 3 {
		t.Fatalf("failed write persisted: %+v %v", latest, err)
	}
}
