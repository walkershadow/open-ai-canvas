package handler

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"yingce/backend/internal/auth"
	"yingce/backend/internal/database"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
	"yingce/backend/internal/service"
)

func TestExternalAPIKeyHTTPAuthBoundaries(t *testing.T) {
	t.Setenv("REDIS_URL", "")
	gin.SetMode(gin.TestMode)
	dir := t.TempDir()
	db, err := gorm.Open(sqlite.Open(filepath.Join(dir, "external.db")), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	if err := database.MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.User{ID: "external-user", Username: "external-user", Status: model.UserStatusActive, Role: model.UserRoleUser}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.AuthSession{ID: "external-session", UserID: "external-user", TokenHash: auth.HashToken("fixture"), ExpiresAt: time.Now().Add(time.Hour)}).Error; err != nil {
		t.Fatal(err)
	}
	svc := service.New(repository.New(db), dir)
	ConfigureRuntime(svc)
	t.Cleanup(func() { ConfigureRuntime(nil); svc.Close(); sqlDB, _ := db.DB(); _ = sqlDB.Close() })
	router := gin.New()
	RegisterExternalAPIKeyRoutes(router.Group("/api"), svc)
	// A protected test route exercises the reusable middleware without exposing
	// an unfinished generation or balance API in production.
	router.GET("/protected", RequireExternalAPI(svc, "tasks:read"), func(c *gin.Context) {
		p, ok := ExternalPrincipal(c)
		if !ok {
			c.AbortWithStatus(500)
			return
		}
		c.JSON(200, gin.H{"userId": p.UserID})
	})
	router.GET("/write", RequireExternalAPI(svc, "tasks:write"), func(c *gin.Context) { c.Status(200) })
	request := func(method, path, body, cookie, token string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if cookie != "" {
			req.AddCookie(&http.Cookie{Name: auth.SessionCookieName, Value: cookie})
		}
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}
	cookie := "external-session.fixture"
	if rec := request("POST", "/api/external-api-keys", `{"name":"test","scopes":["tasks:read"]}`, "", ""); rec.Code != 401 {
		t.Fatalf("anonymous create %d", rec.Code)
	}
	rec := request("POST", "/api/external-api-keys", `{"name":"test","scopes":["tasks:read"],"userId":"other"}`, cookie, "")
	if rec.Code != 200 {
		t.Fatalf("create: %d %s", rec.Code, rec.Body.String())
	}
	var response struct {
		Data service.CreatedExternalAPIKey `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	secret, id := response.Data.Secret, response.Data.Key.ID
	if secret == "" || id == "" || rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("missing one-time key or cache protection")
	}
	if rec := request("GET", "/api/external-api-keys", "", cookie, ""); rec.Code != 200 || strings.Contains(rec.Body.String(), secret) || strings.Contains(rec.Body.String(), "keyHash") {
		t.Fatalf("list leaked or failed: %s", rec.Body.String())
	}
	if rec := request("GET", "/api/external-api-keys", "", "", secret); rec.Code != 401 {
		t.Fatal("bearer accessed session management")
	}
	if rec := request("GET", "/protected", "", cookie, ""); rec.Code != 401 || !strings.Contains(rec.Body.String(), "invalid_api_key") {
		t.Fatal("cookie authorized external route")
	}
	if rec := request("GET", "/protected", "", "", secret); rec.Code != 200 || !strings.Contains(rec.Body.String(), "external-user") {
		t.Fatalf("principal: %s", rec.Body.String())
	}
	if rec := request("GET", "/write", "", "", secret); rec.Code != 403 || !strings.Contains(rec.Body.String(), "insufficient_scope") {
		t.Fatal("scope bypass")
	}
	if rec := request("DELETE", "/api/external-api-keys/"+id, "", cookie, ""); rec.Code != 200 {
		t.Fatalf("revoke: %s", rec.Body.String())
	}
	if rec := request("GET", "/protected", "", "", secret); rec.Code != 401 {
		t.Fatal("revoked key accepted")
	}
}
