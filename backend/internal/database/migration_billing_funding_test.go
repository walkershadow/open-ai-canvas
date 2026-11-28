package database

import (
	"testing"
	"yingce/backend/internal/model"
)

func TestBillingFundingMigrationPreservesLegacy(t *testing.T) {
	db, err := Open(Config{Driver: "sqlite", DataDir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	conn, _ := db.DB()
	t.Cleanup(func() { _ = conn.Close() })
	if err := db.AutoMigrate(&model.BillingOrder{}, &model.CreditAccount{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.BillingOrder{ID: "old", UserID: "u", IdempotencyKey: "old", AmountMicrocredits: 300, Status: model.BillingStatusReserved}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.CreditAccount{UserID: "u", AvailableMicrocredits: 700, ReservedMicrocredits: 300}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Migrator().DropColumn(&model.BillingOrder{}, "FundingVersion"); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := migrateBillingFundingVersion(db); err != nil {
			t.Fatal(err)
		}
	}
	var order model.BillingOrder
	if err := db.First(&order, "id = ?", "old").Error; err != nil {
		t.Fatal(err)
	}
	var account model.CreditAccount
	if err := db.First(&account, "user_id = ?", "u").Error; err != nil {
		t.Fatal(err)
	}
	if order.FundingVersion != 0 || order.AmountMicrocredits != 300 || account.AvailableMicrocredits != 700 || account.ReservedMicrocredits != 300 {
		t.Fatal("migration changed legacy accounting")
	}
}
