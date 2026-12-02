package database

import (
	"path/filepath"
	"testing"
	"yingce/backend/internal/model"
)

func TestBalanceMigrationSchemaPreservesWallet(t *testing.T) {
	db, err := Open(Config{Driver: "sqlite", DSN: filepath.Join(t.TempDir(), "migration.db")})
	if err != nil {
		t.Fatal(err)
	}
	sql, _ := db.DB()
	t.Cleanup(func() { _ = sql.Close() })
	if err = db.AutoMigrate(&model.CreditAccount{}, &model.CreditLedgerEntry{}); err != nil {
		t.Fatal(err)
	}
	account := model.CreditAccount{UserID: "existing", AvailableMicrocredits: 1234567, ReservedMicrocredits: 89}
	if err = db.Create(&account).Error; err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err = MigrateSchema(db); err != nil {
			t.Fatal(err)
		}
	}
	var got model.CreditAccount
	if err = db.First(&got, "user_id = ?", "existing").Error; err != nil {
		t.Fatal(err)
	}
	if got.AvailableMicrocredits != account.AvailableMicrocredits || got.ReservedMicrocredits != account.ReservedMicrocredits {
		t.Fatal("migration changed existing funds")
	}
	for _, row := range []any{&model.BalanceMigration{}, &model.BalanceMigrationEligibility{}, &model.BalanceMigrationHandoff{}, &model.BalanceMigrationPeerNonce{}} {
		if !db.Migrator().HasTable(row) {
			t.Fatal("missing migration table")
		}
	}
}
