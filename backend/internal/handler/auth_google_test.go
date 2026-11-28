package handler

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"yingce/backend/internal/auth"
	"yingce/backend/internal/model"
)

func TestGoogleSettingsHTTPAdminAndSecretProtection(t *testing.T) {
	router, db, cookie := profileHandlerFixture(t)
	RegisterFinanceRoutes(router.Group("/api"), runtimeService)
	path := "/api/admin/settings/google"
	body := `{"enabled":true,"clientId":"google-test-client","clientSecret":"private-google-secret","redirectUrl":"https://canvas.example/api/auth/google/callback"}`
	for _, method := range []string{"GET", "PATCH"} {
		if res := profileRequest(router, method, path, body, ""); res.Code != 401 {
			t.Fatalf("anonymous %s: %d", method, res.Code)
		}
		if res := profileRequest(router, method, path, body, cookie); res.Code != 403 {
			t.Fatalf("user %s: %d", method, res.Code)
		}
	}
	if err := db.Model(&model.User{}).Where("id = ?", "profile-user").Update("role", model.UserRoleAdmin).Error; err != nil {
		t.Fatal(err)
	}
	for _, method := range []string{"PATCH", "GET"} {
		res := profileRequest(router, method, path, body, cookie)
		if res.Code != 200 || strings.Contains(res.Body.String(), "private-google-secret") {
			t.Fatalf("admin %s: %d %s", method, res.Code, res.Body.String())
		}
		var result struct {
			Data struct {
				Setting auth.PublicGoogleSetting `json:"setting"`
			} `json:"data"`
		}
		if err := json.Unmarshal(res.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		if !result.Data.Setting.Enabled || !result.Data.Setting.HasClientSecret {
			t.Fatal("saved configuration missing")
		}
	}
	var setting model.SystemSetting
	if err := db.Where("key = ?", "google_oauth").First(&setting).Error; err != nil {
		t.Fatal(err)
	}
	if strings.Contains(setting.ValueJSON, "private-google-secret") {
		t.Fatal("plaintext secret persisted")
	}
	disabled := `{"enabled":false,"clientId":"google-test-client","clientSecret":"","redirectUrl":"https://canvas.example/api/auth/google/callback"}`
	if res := profileRequest(router, "PATCH", path, disabled, cookie); res.Code != 200 {
		t.Fatalf("disable: %d %s", res.Code, res.Body.String())
	}
	res := profileRequest(router, "GET", "/api/auth/settings", "", "")
	if res.Code != 200 || !strings.Contains(res.Body.String(), `"googleEnabled":false`) {
		t.Fatalf("public settings: %d %s", res.Code, res.Body.String())
	}
}

func TestGoogleCallbackRejectsMissingBrowserState(t *testing.T) {
	router, _, _ := profileHandlerFixture(t)
	request := httptest.NewRequest("GET", "/api/auth/google/callback?state=forged&code=code", nil)
	request.AddCookie(&http.Cookie{Name: oidcStateCookie, Value: "forged"})
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusBadRequest {
		t.Fatalf("Google accepted OIDC cookie: %d %s", response.Code, response.Body.String())
	}
	for _, cookie := range response.Result().Cookies() {
		if cookie.Name == auth.SessionCookieName {
			t.Fatal("callback created session")
		}
	}
}

func TestGoogleStateCookieIsSecureAndSeparate(t *testing.T) {
	response := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(response)
	setProviderStateCookie(c, "__Host-yingce-google-state", "nonce", 600)
	cookies := response.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name == oidcStateCookie || !cookies[0].Secure || !cookies[0].HttpOnly || cookies[0].SameSite != http.SameSiteLaxMode || cookies[0].Path != "/" || cookies[0].Domain != "" {
		t.Fatalf("unsafe state cookie: %#v", cookies)
	}
}
