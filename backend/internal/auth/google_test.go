package auth

import (
	"context"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"testing"
	"time"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

type googleReferralSpyHost struct {
	nopHost
	users []string
	codes []string
}

func (h *googleReferralSpyHost) BindReferral(userID, code string) {
	h.users = append(h.users, userID)
	h.codes = append(h.codes, code)
}

func TestGoogleReferralOnlyBindsNewIdentity(t *testing.T) {
	s, db := newRegistrationTestService(t)
	host := &googleReferralSpyHost{}
	s.host = host
	admin := &model.User{ID: "ref-admin", Username: "ref-admin", Role: model.UserRoleAdmin, Status: model.UserStatusActive}
	if err := db.Create(admin).Error; err != nil {
		t.Fatal(err)
	}
	if _, err := s.UpdateRegistrationSetting(admin, RegistrationSettingRequest{Enabled: true}); err != nil {
		t.Fatal(err)
	}
	profile := oauthProfile{provider: googleProvider, subject: "ref-sub", email: "ref@example.com", emailVerified: true}
	state := &model.OAuthState{AcceptedTerms: true, ProfileJSON: `{"referralCode":"ABCD1234"}`}
	if _, err := s.finishOAuthLogin(state, NewLoginLog(googleProvider, "login", LoginContext{}), profile, false); err != nil {
		t.Fatal(err)
	}
	var identity model.UserIdentity
	if err := db.Where("provider = ? AND subject = ?", googleProvider, profile.subject).First(&identity).Error; err != nil {
		t.Fatal(err)
	}
	if len(host.users) != 1 || host.users[0] != identity.UserID || host.codes[0] != "ABCD1234" {
		t.Fatalf("binding mismatch: %+v", host)
	}
	state.ProfileJSON = `{"referralCode":"OTHER123"}`
	if _, err := s.finishOAuthLogin(state, NewLoginLog(googleProvider, "login", LoginContext{}), profile, false); err != nil {
		t.Fatal(err)
	}
	if len(host.users) != 1 {
		t.Fatal("existing identity rebound")
	}
}

func TestGoogleConfigurationIsSeparateAndHTTPSOnly(t *testing.T) {
	t.Setenv("CANVAS_OIDC_ISSUER", "https://other.example")
	t.Setenv("CANVAS_OIDC_CLIENT_ID", "other")
	t.Setenv("CANVAS_GOOGLE_CLIENT_ID", "google-client")
	t.Setenv("CANVAS_GOOGLE_CLIENT_SECRET", "secret")
	t.Setenv("CANVAS_GOOGLE_REDIRECT_URL", "https://example.com/api/auth/google/callback")
	c := readGoogleConfig()
	if !c.enabled() || c.issuer != "https://accounts.google.com" || c.clientID != "google-client" || c.allowedGroup != "" {
		t.Fatalf("unexpected Google configuration")
	}
	t.Setenv("CANVAS_GOOGLE_REDIRECT_URL", "http://example.com/api/auth/google/callback")
	if readGoogleConfig().enabled() {
		t.Fatal("insecure callback enabled")
	}
	t.Setenv("CANVAS_GOOGLE_CLIENT_SECRET", "")
	if readGoogleConfig().enabled() {
		t.Fatal("missing secret enabled")
	}
}

func TestGoogleDoesNotConsumeOIDCState(t *testing.T) {
	db, e := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	if e != nil {
		t.Fatal(e)
	}
	if e = db.AutoMigrate(&model.OAuthState{}, &model.LoginLog{}, &model.SystemSetting{}); e != nil {
		t.Fatal(e)
	}
	repo := repository.New(db)
	state := model.OAuthState{ID: "test-state", Provider: "oidc", StateHash: HashToken("state"), CodeVerifier: "verifier", ExpiresAt: time.Now().Add(time.Minute)}
	if e = repo.CreateOAuthState(&state); e != nil {
		t.Fatal(e)
	}
	svc := New(repo, nil, nil)
	if _, e = svc.CompleteGoogleLogin(context.Background(), "state", "code", LoginContext{}); e == nil {
		t.Fatal("OIDC state accepted for Google")
	}
	if _, e = repo.ConsumeOAuthState("oidc", HashToken("state")); e != nil {
		t.Fatalf("Google consumed another provider state: %v", e)
	}
}

func TestGoogleSignupPolicyAndExistingIdentity(t *testing.T) {
	s, db := newRegistrationTestService(t)
	admin := &model.User{ID: "admin-google", Username: "admin-google", Role: model.UserRoleAdmin, Status: model.UserStatusActive}
	if e := db.Create(admin).Error; e != nil {
		t.Fatal(e)
	}
	profile := oauthProfile{provider: googleProvider, subject: "verified-sub", name: "Google User", email: "google@example.com"}
	login := func(accepted bool) (*OAuthCallbackResult, error) {
		return s.finishOAuthLogin(&model.OAuthState{AcceptedTerms: accepted, NextPath: "/"}, NewLoginLog(googleProvider, "login", LoginContext{}), profile, false)
	}
	if _, e := s.UpdateRegistrationSetting(admin, RegistrationSettingRequest{Enabled: false}); e != nil {
		t.Fatal(e)
	}
	if _, e := login(true); e == nil {
		t.Fatal("Google bypassed closed registration")
	}
	if _, e := s.UpdateRegistrationSetting(admin, RegistrationSettingRequest{Enabled: true}); e != nil {
		t.Fatal(e)
	}
	if _, e := login(false); e == nil {
		t.Fatal("Google bypassed terms")
	}
	if _, e := login(true); e != nil {
		t.Fatal(e)
	}
	if _, e := s.UpdateRegistrationSetting(admin, RegistrationSettingRequest{Enabled: false}); e != nil {
		t.Fatal(e)
	}
	if _, e := login(false); e != nil {
		t.Fatalf("existing Google identity blocked: %v", e)
	}
	var count int64
	db.Model(&model.UserIdentity{}).Where("provider = ?", googleProvider).Count(&count)
	if count != 1 {
		t.Fatalf("duplicate Google identities: %d", count)
	}
}
