package externalapi

import (
	"encoding/json"
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"yingce/backend/internal/kernel"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

func TestKeyLifecycleAndAuthorization(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "keys.db")), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	sqlDB, _ := db.DB()
	t.Cleanup(func() { _ = sqlDB.Close() })
	if err := db.AutoMigrate(&model.User{}, &model.ExternalAPIKey{}); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"u", "other"} {
		if err := db.Create(&model.User{ID: id, Username: id, Status: model.UserStatusActive}).Error; err != nil {
			t.Fatal(err)
		}
	}
	s := New(repository.New(db))
	key, err := s.Create("u", CreateKeyRequest{Name: "test", Scopes: []string{"tasks:read", "tasks:read"}})
	if err != nil {
		t.Fatal(err)
	}
	rows, err := s.List("u")
	if err != nil || len(rows) != 1 {
		t.Fatalf("list: %v %v", rows, err)
	}
	encoded, _ := json.Marshal(rows)
	if strings.Contains(string(encoded), key.Secret) || strings.Contains(string(encoded), key.Key.KeyHash) || strings.Contains(string(encoded), "keyHash") {
		t.Fatal("credential leaked")
	}
	if len(key.Key.KeyHash) != 64 || key.Key.KeyHash == key.Secret || len(key.Key.Scopes) != 1 {
		t.Fatal("invalid storage")
	}
	check := func(scope string, status int) {
		t.Helper()
		p, err := s.Authorize("Bearer "+key.Secret, scope)
		if status == 200 {
			if err != nil || p.UserID != "u" {
				t.Fatalf("principal %v %v", p, err)
			}
			return
		}
		var ae *kernel.AppError
		if !errors.As(err, &ae) || ae.Status != status {
			t.Fatalf("want %d: %v", status, err)
		}
	}
	check("tasks:read", 200)
	check("tasks:write", 403)
	if err := s.Revoke("other", key.Key.ID); err == nil {
		t.Fatal("cross-user revoke accepted")
	}
	if _, err := s.Create("u", CreateKeyRequest{Name: "bad", Scopes: []string{"admin:*"}}); err == nil {
		t.Fatal("unknown scope accepted")
	}
	past := time.Now().Add(-time.Hour)
	if _, err := s.Create("u", CreateKeyRequest{Name: "bad", Scopes: []string{"tasks:read"}, ExpiresAt: &past}); err == nil {
		t.Fatal("expired creation accepted")
	}
	if err := db.Model(&model.ExternalAPIKey{}).Where("id = ?", key.Key.ID).Update("expires_at", past).Error; err != nil {
		t.Fatal(err)
	}
	check("tasks:read", 401)
	if err := db.Model(&model.ExternalAPIKey{}).Where("id = ?", key.Key.ID).Update("expires_at", nil).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&model.User{}).Where("id = ?", "u").Update("status", model.UserStatusDisabled).Error; err != nil {
		t.Fatal(err)
	}
	check("tasks:read", 401)
	if err := db.Model(&model.User{}).Where("id = ?", "u").Update("status", model.UserStatusActive).Error; err != nil {
		t.Fatal(err)
	}
	if err := s.Revoke("u", key.Key.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.Revoke("u", key.Key.ID); err != nil {
		t.Fatal(err)
	}
	check("tasks:read", 401)
}
