package app

import (
	"context"
	"testing"
	"yingce/backend/internal/model"
)

func TestPromotionValidationAndPermissions(t *testing.T) {
	s, db := siteTrafficServiceFixture(t)
	if err := db.AutoMigrate(&model.PromotionLink{}, &model.PromotionVisitor{}, &model.PromotionVisit{}); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	admin := &model.User{ID: "admin", Role: model.UserRoleAdmin, Status: model.UserStatusActive}
	user := &model.User{ID: "user", Role: model.UserRoleUser, Status: model.UserStatusActive}
	link := model.PromotionLink{Code: "reddit-post", Name: "Reddit", Source: "reddit", Medium: "social", Landing: "/", Enabled: true}
	if _, err := s.AdminCreatePromotionLink(ctx, user, link); err == nil {
		t.Fatal("non-admin created link")
	}
	if _, err := s.AdminPromotionLinks(ctx, user); err == nil {
		t.Fatal("non-admin read links")
	}
	bad := link
	bad.Landing = "https://evil.test"
	if _, err := s.AdminCreatePromotionLink(ctx, admin, bad); err == nil {
		t.Fatal("external landing accepted")
	}
	if _, err := s.AdminCreatePromotionLink(ctx, admin, link); err != nil {
		t.Fatal(err)
	}
	if _, err := s.AdminCreatePromotionLink(ctx, admin, link); err == nil {
		t.Fatal("duplicate code accepted")
	}
	token, err := s.CapturePromotion(ctx, "", PromotionCapture{Code: link.Code, Source: "forged"})
	if err != nil {
		t.Fatal(err)
	}
	var visit model.PromotionVisit
	if err := db.First(&visit).Error; err != nil {
		t.Fatal(err)
	}
	if visit.Source != "reddit" || visit.VisitorHash == token {
		t.Fatal("untrusted dimension or raw visitor persisted", visit)
	}
	if err := s.AdminUpdatePromotionLink(ctx, admin, link.Code, link.Name, false); err != nil {
		t.Fatal(err)
	}
	if _, err := s.CapturePromotion(ctx, token, PromotionCapture{Code: link.Code}); err == nil {
		t.Fatal("disabled campaign captured")
	}
	for _, req := range []PromotionCapture{{Source: "x?token=secret"}, {ReferrerHost: "google.com/path?secret=1"}, {ReferrerHost: "evil@google.com"}, {Code: "unknown"}} {
		if _, err := s.CapturePromotion(ctx, "", req); err == nil {
			t.Fatal("unsafe payload accepted", req)
		}
	}
}
