package auth

import (
	"encoding/json"
	"strings"
	"testing"
	"yingce/backend/internal/model"
)

func TestGoogleAdminSettingsOverrideEnvironment(t *testing.T) {
	s, db := newRegistrationTestService(t)
	s.host = wechatTestHost{}
	admin := &model.User{ID: "google-admin-settings", Role: model.UserRoleAdmin}
	t.Setenv("CANVAS_GOOGLE_CLIENT_ID", "env-client")
	t.Setenv("CANVAS_GOOGLE_CLIENT_SECRET", "env-secret")
	t.Setenv("CANVAS_GOOGLE_REDIRECT_URL", "https://canvas.example/api/auth/google/callback")
	if !s.GoogleEnabled() {
		t.Fatal("environment fallback missing")
	}
	if _, err := s.AdminGoogleSetting(&model.User{}); err == nil {
		t.Fatal("non-admin read allowed")
	}
	if _, err := s.UpdateGoogleSetting(&model.User{}, GoogleSettingRequest{}); err == nil {
		t.Fatal("non-admin write allowed")
	}
	req := GoogleSettingRequest{Enabled: true, ClientID: "admin-client", ClientSecret: "admin-secret", RedirectURL: "http://canvas.example/api/auth/google/callback"}
	if _, err := s.UpdateGoogleSetting(admin, req); err == nil {
		t.Fatal("insecure callback accepted")
	}
	req.RedirectURL = "https://canvas.example/api/auth/google/callback"
	saved, err := s.UpdateGoogleSetting(admin, req)
	if err != nil {
		t.Fatal(err)
	}
	public, _ := json.Marshal(saved)
	if strings.Contains(string(public), "admin-secret") || !saved.HasClientSecret {
		t.Fatal("public secret leak or missing marker")
	}
	var stored model.SystemSetting
	if err := db.Where("key = ?", googleSettingKey).First(&stored).Error; err != nil {
		t.Fatal(err)
	}
	var raw GoogleSettingRequest
	if err := json.Unmarshal([]byte(stored.ValueJSON), &raw); err != nil {
		t.Fatal(err)
	}
	if raw.ClientSecret != "encrypted:admin-secret" {
		t.Fatal("secret was not encrypted")
	}
	req.ClientSecret = ""
	req.Enabled = false
	if _, err := s.UpdateGoogleSetting(admin, req); err != nil {
		t.Fatal(err)
	}
	if s.GoogleEnabled() {
		t.Fatal("environment bypassed explicit disable")
	}
	req.Enabled = true
	if _, err := s.UpdateGoogleSetting(admin, req); err != nil {
		t.Fatal(err)
	}
	cfg, err := s.googleConfig()
	if err != nil || cfg.clientID != "admin-client" || cfg.clientSecret != "admin-secret" {
		t.Fatal("saved settings or retained secret missing")
	}
	if err := db.Model(&model.SystemSetting{}).Where("key = ?", googleSettingKey).Update("value_json", "{").Error; err != nil {
		t.Fatal(err)
	}
	if s.GoogleEnabled() {
		t.Fatal("invalid stored config fell back to environment")
	}
}
