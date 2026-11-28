package database

import (
	"fmt"
	"os"
	"strings"
	"testing"
	"time"
	"yingce/backend/internal/model"
)

func TestExternalAPIFoundationPostgres(t *testing.T) {
	dsn := strings.TrimSpace(os.Getenv("CANVAS_TEST_POSTGRES_DSN"))
	if dsn == "" {
		t.Skip("CANVAS_TEST_POSTGRES_DSN not configured; isolated PostgreSQL required")
	}
	base, err := Open(Config{Driver: "postgres", DSN: dsn})
	if err != nil {
		t.Fatal(err)
	}
	baseSQL, _ := base.DB()
	t.Cleanup(func() { _ = baseSQL.Close() })
	schema := fmt.Sprintf("external_api_%d", time.Now().UnixNano())
	if err := base.Exec(`CREATE SCHEMA "` + schema + `"`).Error; err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := base.Exec(`DROP SCHEMA "` + schema + `" CASCADE`).Error; err != nil {
			t.Error(err)
		}
	})
	scoped, err := postgresDSNWithSearchPath(dsn, schema)
	if err != nil {
		t.Fatal(err)
	}
	db, err := Open(Config{Driver: "postgres", DSN: scoped})
	if err != nil {
		t.Fatal(err)
	}
	sqlDB, _ := db.DB()
	t.Cleanup(func() { _ = sqlDB.Close() })
	for range 2 {
		if err := migrateExternalAPIFoundation(db); err != nil {
			t.Fatal(err)
		}
	}
	key := "same"
	row := model.ExternalRequest{ID: "one", UserID: "u", APIKeyID: "k", Operation: "video.create", IdempotencyKey: &key, NormalizedHash: strings.Repeat("a", 64), NormalizationVersion: 1, TaskID: "task-one", Source: "api"}
	if err := db.Create(&row).Error; err != nil {
		t.Fatal(err)
	}
	row.ID, row.TaskID = "two", "task-two"
	if err := db.Create(&row).Error; err == nil {
		t.Fatal("duplicate scope accepted")
	}
	row.IdempotencyKey = nil
	if err := db.Create(&row).Error; err != nil {
		t.Fatal(err)
	}
	row.ID, row.TaskID = "three", "task-three"
	if err := db.Create(&row).Error; err != nil {
		t.Fatal(err)
	}
}

func TestExternalAPIFoundationMigrationPreservesWalletAndDoesNotGrant(t *testing.T) {
	db, err := Open(Config{Driver: "sqlite", DSN: ":memory:"})
	if err != nil {
		t.Fatal(err)
	}
	sqlDB, _ := db.DB()
	t.Cleanup(func() { _ = sqlDB.Close() })
	if err := db.AutoMigrate(&model.CreditAccount{}, &model.BillingOrder{}); err != nil {
		t.Fatal(err)
	}
	account := model.CreditAccount{UserID: "existing", AvailableMicrocredits: 123, ReservedMicrocredits: 17}
	if err := db.Create(&account).Error; err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := migrateExternalAPIFoundation(db); err != nil {
			t.Fatal(err)
		}
	}
	var got model.CreditAccount
	if err := db.First(&got, "id = ?", account.ID).Error; err != nil {
		t.Fatal(err)
	}
	if got.AvailableMicrocredits != 123 || got.ReservedMicrocredits != 17 {
		t.Fatalf("wallet changed: %+v", got)
	}
	for _, table := range []any{&model.DailyGrantPolicy{}, &model.CreditGrant{}, &model.BillingFundingAllocation{}, &model.ExternalAPIKey{}, &model.ExternalRequest{}} {
		var n int64
		if err := db.Model(table).Count(&n).Error; err != nil || n != 0 {
			t.Fatalf("unexpected rows: %T %d %v", table, n, err)
		}
	}
	grant := model.CreditGrant{ID: "g1", UserID: "u", Kind: "daily", BusinessDay: "2026-11-28", PolicyID: "p", PolicyVersion: 1, PeriodStart: time.Date(2026, 11, 28, 0, 0, 0, 0, time.UTC), PeriodEnd: time.Date(2026, 11, 29, 0, 0, 0, 0, time.UTC), ScopeSnapshot: "{}", GrantedMicrocredits: 10, AvailableMicrocredits: 10}
	if err := db.Create(&grant).Error; err != nil {
		t.Fatal(err)
	}
	grant.ID = "g2"
	if err := db.Create(&grant).Error; err == nil {
		t.Fatal("duplicate daily grant accepted")
	}
	if err := db.Model(&model.CreditGrant{}).Where("id = ?", "g1").Update("available_microcredits", -1).Error; err == nil {
		t.Fatal("negative grant accepted")
	}
	policy := model.DailyGrantPolicy{ID: "p", Version: 1, Timezone: "Asia/Shanghai"}
	if err := db.Create(&policy).Error; err == nil {
		t.Fatal("non-UTC policy accepted")
	}
}
