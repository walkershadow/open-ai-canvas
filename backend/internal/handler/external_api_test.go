package handler

import (
	"context"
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
	RegisterExternalRequestRoutes(router.Group("/api"), svc)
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
	if err := db.Create(&model.User{ID: "other-user", Username: "other-user", Status: model.UserStatusActive, Role: model.UserRoleAdmin}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.AuthSession{ID: "other-session", UserID: "other-user", TokenHash: auth.HashToken("other"), ExpiresAt: time.Now().Add(time.Hour)}).Error; err != nil {
		t.Fatal(err)
	}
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
	t.Run("external recovery is key scoped and never exposes task internals", func(t *testing.T) {
		idem := "recover-only"
		task := &model.Task{ID: "recovery-task", UserID: "external-user", Status: model.TaskStatusQueued, Operation: "video", Prompt: "private-prompt", InputJSON: `{"key":"private-key"}`}
		receipt := &model.ExternalRequest{ID: "recovery-request", UserID: "external-user", APIKeyID: id, Operation: "video.create", IdempotencyKey: &idem, NormalizedHash: strings.Repeat("a", 64), NormalizationVersion: 1, Source: "api"}
		if _, _, err := repository.New(db).CreateExternalTask(receipt, task, nil, 10); err != nil {
			t.Fatal(err)
		}
		query := func(token, key, operation string) *httptest.ResponseRecorder {
			req := httptest.NewRequest("GET", "/api/external/requests/"+operation, nil)
			req.Header.Set("Authorization", "Bearer "+token)
			if key != "" {
				req.Header.Set("Idempotency-Key", key)
			}
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			return rec
		}
		for _, tc := range []struct {
			key, op string
			status  int
		}{{idem, "video.create", 200}, {"missing", "video.create", 404}, {"", "video.create", 400}, {"bad key", "video.create", 400}, {idem, "payment.create", 400}} {
			rec := query(secret, tc.key, tc.op)
			if rec.Code != tc.status || rec.Header().Get("X-Request-ID") == "" || rec.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("recovery: %d %s", rec.Code, rec.Body.String())
			}
			for _, sensitive := range []string{"private-prompt", "private-key", secret, idem} {
				if strings.Contains(rec.Body.String(), sensitive) {
					t.Fatal("recovery leaked task")
				}
			}
		}
		if err := db.Model(task).Updates(map[string]any{"status": model.TaskStatusSucceeded, "result_json": `{"video":{"url":"https://upstream.test/private?key=secret"}}`}).Error; err != nil {
			t.Fatal(err)
		}
		rec := query(secret, idem, "video.create")
		if rec.Code != 200 || strings.Contains(rec.Body.String(), "upstream.test") || strings.Contains(rec.Body.String(), "result_url") {
			t.Fatal("provider URL exposed")
		}
		resource := &model.Resource{ID: "external-result", UserID: "external-user", Status: "ready", Provider: "local", Kind: "video", ObjectKey: "test.mp4"}
		if err := db.Create(resource).Error; err != nil {
			t.Fatal(err)
		}
		if err := db.Model(task).Update("result_json", `{"video":{"resourceId":"external-result"}}`).Error; err != nil {
			t.Fatal(err)
		}
		rec = query(secret, idem, "video.create")
		if rec.Code != 200 || !strings.Contains(rec.Body.String(), "/api/public/resources/external-result/file?") || rec.Header().Get("X-Request-ID") != receipt.ID {
			t.Fatalf("resource delivery: %d %s", rec.Code, rec.Body.String())
		}
		if err := db.Model(resource).Update("user_id", "other-user").Error; err != nil {
			t.Fatal(err)
		}
		rec = query(secret, idem, "video.create")
		if rec.Code != 200 || strings.Contains(rec.Body.String(), "result_url") {
			t.Fatal("foreign resource exposed")
		}
	})
	t.Run("owner isolation including administrators", func(t *testing.T) {
		other := "other-session.other"
		rec := request("GET", "/api/external-api-keys", "", other, "")
		if rec.Code != 200 || strings.Contains(rec.Body.String(), id) {
			t.Fatal("cross-user list")
		}
		if rec := request("DELETE", "/api/external-api-keys/"+id, "", other, ""); rec.Code != 404 {
			t.Fatalf("cross-user revoke: %d", rec.Code)
		}
		rec = request("GET", "/protected", "", other, secret)
		if rec.Code != 200 || !strings.Contains(rec.Body.String(), "external-user") {
			t.Fatal("cookie changed bearer principal")
		}
	})
	t.Run("external balance uses dedicated scope and exact strings", func(t *testing.T) {
		if rec := request("GET", "/api/external/balance", "", cookie, ""); rec.Code != 401 {
			t.Fatal("cookie authorized balance")
		}
		if rec := request("GET", "/api/external/balance", "", "", secret); rec.Code != 403 {
			t.Fatal("task scope authorized balance")
		}
		created, err := svc.CreateExternalAPIKey(context.Background(), "external-user", service.CreateExternalAPIKeyRequest{Name: "balance", Scopes: []string{"balance:read"}})
		if err != nil {
			t.Fatal(err)
		}
		if err := db.Create(&model.CreditAccount{UserID: "external-user", AvailableMicrocredits: 9007199254740993}).Error; err != nil {
			t.Fatal(err)
		}
		rec := request("GET", "/api/external/balance?user_id=other-user", "", "", created.Secret)
		if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"available":"9007199254740993"`) || !strings.Contains(rec.Body.String(), `"microcredits_per_point":"1000000"`) || !strings.Contains(rec.Body.String(), `"grants":[]`) || rec.Header().Get("Cache-Control") != "no-store" || rec.Header().Get("X-Request-ID") == "" {
			t.Fatalf("balance response %d %s", rec.Code, rec.Body.String())
		}
		var n int64
		if err := db.Model(&model.CreditGrant{}).Count(&n).Error; err != nil || n != 0 {
			t.Fatal("balance query issued gifts")
		}
		if err := db.Model(&model.DailyGrantPolicy{}).Count(&n).Error; err != nil || n != 0 {
			t.Fatal("balance query enabled daily policy")
		}
		if err := svc.RevokeExternalAPIKey(context.Background(), "external-user", created.Key.ID); err != nil {
			t.Fatal(err)
		}
		if rec := request("GET", "/api/external/balance", "", "", created.Secret); rec.Code != 401 {
			t.Fatal("revoked key authorized balance")
		}
	})
	t.Run("expiry and disabled owner are enforced on every request", func(t *testing.T) {
		if err := db.Model(&model.ExternalAPIKey{}).Where("id = ?", id).Update("expires_at", time.Now().Add(-time.Minute)).Error; err != nil {
			t.Fatal(err)
		}
		if rec := request("GET", "/protected", "", cookie, secret); rec.Code != 401 || rec.Header().Get("WWW-Authenticate") != "Bearer" {
			t.Fatal("expired key accepted")
		}
		if err := db.Model(&model.ExternalAPIKey{}).Where("id = ?", id).Update("expires_at", nil).Error; err != nil {
			t.Fatal(err)
		}
		if err := db.Model(&model.User{}).Where("id = ?", "external-user").Update("status", model.UserStatusDisabled).Error; err != nil {
			t.Fatal(err)
		}
		if rec := request("GET", "/protected", "", "", secret); rec.Code != 401 {
			t.Fatal("disabled user accepted")
		}
		if err := db.Model(&model.User{}).Where("id = ?", "external-user").Update("status", model.UserStatusActive).Error; err != nil {
			t.Fatal(err)
		}
	})
	t.Run("last use and malformed credentials", func(t *testing.T) {
		var key model.ExternalAPIKey
		if err := db.First(&key, "id = ?", id).Error; err != nil || key.LastUsedAt == nil {
			t.Fatalf("last use not recorded: %v", err)
		}
		for _, token := range []string{"not-a-real-token", secret + " extra", "yc_" + strings.Repeat("z", 64)} {
			rec := request("GET", "/protected", "", cookie, token)
			if rec.Code != 401 || strings.Contains(rec.Body.String(), token) {
				t.Fatal("invalid credential accepted or reflected")
			}
		}
	})
	t.Run("edit scopes keeps the credential and enforces ownership", func(t *testing.T) {
		path := "/api/external-api-keys/" + id
		for _, auth := range []struct{ cookie, token string }{{"", ""}, {"", secret}} {
			if rec := request("PATCH", path, `{"scopes":["tasks:write"]}`, auth.cookie, auth.token); rec.Code != 401 {
				t.Fatalf("non-session edit: %d", rec.Code)
			}
		}
		if rec := request("PATCH", path, `{"scopes":["tasks:write"]}`, "other-session.other", ""); rec.Code != 404 {
			t.Fatalf("other edit: %d", rec.Code)
		}
		for _, body := range []string{`{}`, `{"scopes":[]}`, `{"scopes":["admin:write"]}`} {
			if rec := request("PATCH", path, body, cookie, ""); rec.Code != 400 {
				t.Fatalf("invalid edit: %d", rec.Code)
			}
		}
		if rec := request("PATCH", path, `{"scopes":["tasks:write"]}`, cookie, ""); rec.Code != 200 || strings.Contains(rec.Body.String(), secret) {
			t.Fatalf("edit: %d", rec.Code)
		}
		if rec := request("GET", "/write", "", "", secret); rec.Code != 200 {
			t.Fatal("same credential lost new permission")
		}
		if rec := request("GET", "/protected", "", "", secret); rec.Code != 403 {
			t.Fatal("removed permission still works")
		}
	})
	if rec := request("DELETE", "/api/external-api-keys/"+id, "", cookie, ""); rec.Code != 200 {
		t.Fatalf("revoke: %s", rec.Body.String())
	}
	if rec := request("GET", "/protected", "", "", secret); rec.Code != 401 {
		t.Fatal("revoked key accepted")
	}
	if rec := request("PATCH", "/api/external-api-keys/"+id, `{"scopes":["tasks:read"]}`, cookie, ""); rec.Code != 404 {
		t.Fatal("revoked key edited")
	}
}
