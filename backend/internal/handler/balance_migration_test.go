package handler

import (
	"encoding/json"
	"github.com/gin-gonic/gin"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"yingce/backend/internal/auth"
	"yingce/backend/internal/database"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
	"yingce/backend/internal/service"
)

func TestBalanceMigrationHTTPAuthorization(t *testing.T) {
	t.Setenv("REDIS_URL", "")
	t.Setenv("CANVAS_BALANCE_MIGRATION_ENABLED", "false")
	dir := t.TempDir()
	db, err := gorm.Open(sqlite.Open(filepath.Join(dir, "migrations.db")), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	if err = database.MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	for _, row := range []any{&model.User{ID: "user", Username: "user", Status: model.UserStatusActive, Role: model.UserRoleUser}, &model.User{ID: "admin", Username: "admin", Status: model.UserStatusActive, Role: model.UserRoleAdmin}, &model.AuthSession{ID: "u", UserID: "user", TokenHash: auth.HashToken("token"), ExpiresAt: time.Now().Add(time.Hour)}, &model.AuthSession{ID: "a", UserID: "admin", TokenHash: auth.HashToken("token"), ExpiresAt: time.Now().Add(time.Hour)}} {
		if err = db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	svc := service.New(repository.New(db), dir)
	ConfigureRuntime(svc)
	t.Cleanup(func() { ConfigureRuntime(nil); _ = svc.Close(); sql, _ := db.DB(); _ = sql.Close() })
	router := gin.New()
	registerBalanceMigrationRoutes(router.Group("/api"), svc)
	request := func(method, path, body, cookie string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if cookie != "" {
			req.AddCookie(&http.Cookie{Name: auth.SessionCookieName, Value: cookie})
		}
		out := httptest.NewRecorder()
		router.ServeHTTP(out, req)
		return out
	}
	if out := request("GET", "/api/wallet/migrations", "", ""); out.Code != 401 {
		t.Fatal(out.Code)
	}
	if out := request("POST", "/api/wallet/migrations", "{}", "u.token"); out.Code != 403 {
		t.Fatal("disabled", out.Code)
	}
	if out := request("PATCH", "/api/admin/users/user/balance-migrations", `{"version":0,"allowed":true,"reason":"test"}`, "u.token"); out.Code != 403 {
		t.Fatal("nonadmin", out.Code)
	}
	for key, value := range map[string]string{"CANVAS_BALANCE_MIGRATION_ENABLED": "true", "CANVAS_BALANCE_MIGRATION_SITE": "new", "CANVAS_BALANCE_MIGRATION_SOURCE_SITE": "old", "CANVAS_BALANCE_MIGRATION_SOURCE_URL": "https://old.example", "CANVAS_BALANCE_MIGRATION_KEY_ID": "key", "CANVAS_BALANCE_MIGRATION_KEYS": `{"key":"` + strings.Repeat("k", 32) + `"}`} {
		t.Setenv(key, value)
	}
	out := request("POST", "/api/wallet/migrations", "{}", "u.token")
	if out.Code != 200 {
		t.Fatal(out.Code, out.Body.String())
	}
	var reply struct {
		Data struct {
			Migration model.BalanceMigration `json:"migration"`
		}
	}
	if err = json.Unmarshal(out.Body.Bytes(), &reply); err != nil {
		t.Fatal(err)
	}
	id := reply.Data.Migration.ID
	if out = request("POST", "/api/wallet/migrations/"+id+"/resume", "{}", "a.token"); out.Code != 404 {
		t.Fatal("foreign read", out.Code)
	}
	if out = request("POST", "/api/wallet/migrations/"+id+"/cancel", "{}", "u.token"); out.Code != 200 {
		t.Fatal("cancel", out.Code, out.Body.String())
	}
	e, _, err := repository.New(db).BalanceMigrationState("user")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := json.Marshal(map[string]any{"version": e.Version, "allowed": false, "reason": "operator pause"})
	if out = request("PATCH", "/api/admin/users/user/balance-migrations", string(body), "a.token"); out.Code != 200 {
		t.Fatal("admin authorization", out.Code, out.Body.String())
	}
	if out = request("PATCH", "/api/admin/users/user/balance-migrations", string(body), "a.token"); out.Code != 409 {
		t.Fatal("stale edit", out.Code)
	}
}
