package repository

import (
	"sync"
	"testing"
	"time"
	"yingce/backend/internal/model"
)

func TestDailyGrantIssueUTCIdempotencyAndDisable(t *testing.T) {
	r, db := fundingTestRepo(t)
	if err := db.AutoMigrate(&model.User{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.User{ID: "daily-user", Username: "daily-user", Status: model.UserStatusActive}).Error; err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC()
	policy := model.DailyGrantPolicy{ID: "policy", Version: 1, Enabled: true, Timezone: "UTC", AmountMicrocredits: 500, Capabilities: []string{"video"}, ModelIDs: []string{"cm"}, EffectiveFrom: now.Add(-time.Hour)}
	if err := db.Create(&policy).Error; err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	failures := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _, err := r.CreditBalance("daily-user", now); failures <- err }()
	}
	wg.Wait()
	close(failures)
	for err := range failures {
		if err != nil {
			t.Fatal(err)
		}
	}
	var grants []model.CreditGrant
	if err := db.Where("user_id = ?", "daily-user").Find(&grants).Error; err != nil {
		t.Fatal(err)
	}
	if len(grants) != 1 || grants[0].AvailableMicrocredits != 500 || grants[0].PeriodEnd != now.Truncate(24*time.Hour).Add(24*time.Hour) {
		t.Fatalf("grants %+v", grants)
	}
	if !grantMatches(grants[0], *fundingOrder("allowed", 1), now) {
		t.Fatal("matching scope rejected")
	}
	denied := fundingOrder("denied", 1)
	denied.ChannelModelID = "other"
	if grantMatches(grants[0], *denied, now) {
		t.Fatal("other model allowed")
	}
	policy.ID = "disabled"
	policy.Version = 2
	policy.Enabled = false
	if err := db.Create(&policy).Error; err != nil {
		t.Fatal(err)
	}
	if _, err := r.CreditBalance("daily-user", now); err != nil {
		t.Fatal(err)
	}
	var still model.CreditGrant
	db.First(&still, "id = ?", grants[0].ID)
	if still.AvailableMicrocredits != 500 {
		t.Fatal("disable revoked existing grant")
	}
	tomorrow := now.Truncate(24 * time.Hour).Add(24 * time.Hour)
	if _, err := r.CreditBalance("daily-user", tomorrow); err != nil {
		t.Fatal(err)
	}
	db.First(&still, "id = ?", grants[0].ID)
	if still.AvailableMicrocredits != 0 || still.ExpiredMicrocredits != 500 {
		t.Fatal("midnight did not expire grant")
	}
	policy.ID = "enabled-again"
	policy.Version = 3
	policy.Enabled = true
	policy.AmountMicrocredits = 700
	if err := db.Create(&policy).Error; err != nil {
		t.Fatal(err)
	}
	if _, err := r.CreditBalance("daily-user", tomorrow); err != nil {
		t.Fatal(err)
	}
	db.Where("user_id = ?", "daily-user").Order("business_day").Find(&grants)
	if len(grants) != 2 || grants[1].AvailableMicrocredits != 700 {
		t.Fatalf("next day %+v", grants)
	}
	policy.ID = "changed"
	policy.Version = 4
	policy.AmountMicrocredits = 900
	if err := db.Create(&policy).Error; err != nil {
		t.Fatal(err)
	}
	if _, err := r.CreditBalance("daily-user", tomorrow); err != nil {
		t.Fatal(err)
	}
	db.Where("user_id = ?", "daily-user").Order("business_day").Find(&grants)
	if len(grants) != 2 || grants[1].AvailableMicrocredits != 700 {
		t.Fatal("same day policy change refilled grant")
	}
}

func TestDailyGrantFirstReservationWithoutBalanceRead(t *testing.T) {
	r, db := fundingTestRepo(t)
	if err := db.AutoMigrate(&model.User{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.User{ID: "first-reserve", Username: "first-reserve", Status: model.UserStatusActive}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.CreditAccount{UserID: "first-reserve"}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.DailyGrantPolicy{ID: "first-policy", Version: 1, Enabled: true, Timezone: "UTC", AmountMicrocredits: 500, Capabilities: []string{"video"}, EffectiveFrom: time.Now().Add(-time.Hour)}).Error; err != nil {
		t.Fatal(err)
	}
	order := fundingOrder("first-order", 300)
	order.UserID = "first-reserve"
	if err := r.ReserveBillingOrder(order); err != nil {
		t.Fatal(err)
	}
	var grant model.CreditGrant
	if err := db.Where("user_id = ?", order.UserID).First(&grant).Error; err != nil {
		t.Fatal(err)
	}
	if grant.AvailableMicrocredits != 200 || grant.ReservedMicrocredits != 300 || order.FundingVersion != 1 {
		t.Fatalf("grant %+v", grant)
	}
	if err := r.RefundBillingOrder(order.ID, "cancelled"); err != nil {
		t.Fatal(err)
	}
	if err := db.First(&grant, "id = ?", grant.ID).Error; err != nil {
		t.Fatal(err)
	}
	if grant.AvailableMicrocredits != 500 || grant.ReservedMicrocredits != 0 {
		t.Fatalf("refund %+v", grant)
	}
}
