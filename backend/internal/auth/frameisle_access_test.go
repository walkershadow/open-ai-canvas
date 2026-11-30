package auth

import (
	"testing"
	"time"
	"yingce/backend/internal/model"
)

func TestPasswordRegistrationSwitchKeepsGoogleSignup(t *testing.T) {
	svc, db := newRegistrationTestService(t)
	admin := model.User{ID: "admin", Username: "admin", Role: model.UserRoleAdmin, Status: model.UserStatusActive}
	if err := db.Create(&admin).Error; err != nil {
		t.Fatal(err)
	}
	disabled := false
	if _, err := svc.UpdateRegistrationSetting(&admin, RegistrationSettingRequest{Enabled: true, PasswordRegistrationEnabled: &disabled}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Register(RegisterRequest{Username: "password-user", Password: "test-password", AcceptedTerms: true}); err == nil {
		t.Fatal("password signup allowed")
	}
	if err := svc.accountNotRegistered("password-user"); err != nil {
		t.Fatalf("disabled registration leaked account lookup: %v", err)
	}
	profile := oauthProfile{provider: googleProvider, subject: "verified-sub", email: "member@example.com", emailVerified: true}
	result, err := svc.finishOAuthLogin(&model.OAuthState{AcceptedTerms: true}, NewLoginLog("google", "login", LoginContext{}), profile, false)
	if err != nil {
		t.Fatal(err)
	}
	user, err := svc.repo.User(result.Session.User.ID)
	if err != nil {
		t.Fatal(err)
	}
	if user.EmailVerifiedAt == nil {
		t.Fatal("verified Google email was lost")
	}
	id, _ := parseSessionCookie(result.Session.Session)
	session, err := svc.repo.AuthSession(id)
	if err != nil {
		t.Fatal(err)
	}
	if session.ReauthenticatedAt == nil {
		t.Fatal("fresh Google authentication not available for password setup")
	}
	if err := svc.ChangeProfilePassword(user, result.Session.Session, ProfilePasswordRequest{NewPassword: "test-password-strong"}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.CurrentUser(result.Session.Session); err == nil {
		t.Fatal("password setup did not revoke session")
	}
	if _, err := svc.Login(LoginRequest{Username: user.Email, Password: "test-password-strong"}); err != nil {
		t.Fatal(err)
	}
}

func TestGoogleEmailRepairAndProfileAuthorizationBoundaries(t *testing.T) {
	for _, tc := range []struct {
		name, email    string
		verified, want bool
	}{
		{"same verified", "member@example.com", true, true},
		{"unverified", "member@example.com", false, false},
		{"different email", "other@example.com", true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			svc, db := newRegistrationTestService(t)
			user := model.User{ID: "member", Username: "member", Email: "member@example.com", Role: model.UserRoleUser, Status: model.UserStatusActive}
			if err := db.Create(&user).Error; err != nil {
				t.Fatal(err)
			}
			if err := db.Create(&model.UserIdentity{ID: "identity", UserID: user.ID, Provider: googleProvider, Subject: "sub"}).Error; err != nil {
				t.Fatal(err)
			}
			result, err := svc.finishOAuthLogin(&model.OAuthState{}, NewLoginLog("google", "login", LoginContext{}), oauthProfile{provider: googleProvider, subject: "sub", email: tc.email, emailVerified: tc.verified}, false)
			if err != nil {
				t.Fatal(err)
			}
			stored, err := svc.repo.User(user.ID)
			if err != nil {
				t.Fatal(err)
			}
			if (stored.EmailVerifiedAt != nil) != tc.want || stored.Email != user.Email {
				t.Fatal("email verification boundary failed")
			}
			id, _ := parseSessionCookie(result.Session.Session)
			expired := time.Now().Add(-10 * time.Minute)
			if err := db.Model(&model.AuthSession{}).Where("id = ?", id).Update("reauthenticated_at", expired).Error; err != nil {
				t.Fatal(err)
			}
			if err := svc.ChangeProfilePassword(stored, result.Session.Session, ProfilePasswordRequest{NewPassword: "test-password-strong"}); err == nil {
				t.Fatal("expired identity proof allowed password setup")
			}
		})
	}
}
