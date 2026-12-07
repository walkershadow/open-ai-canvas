package database

import "testing"

func TestMigrateDurationBillingPreservesOldOrders(t *testing.T) {
	db, err := Open(Config{Driver: "sqlite", DSN: "file:duration-billing-v118?mode=memory&cache=shared"})
	if err != nil {
		t.Fatal(err)
	}
	if err := db.Exec("CREATE TABLE billing_orders (id TEXT PRIMARY KEY, amount_microcredits BIGINT NOT NULL, quantity BIGINT NOT NULL)").Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec("INSERT INTO billing_orders VALUES ('old',12345,13)").Error; err != nil {
		t.Fatal(err)
	}
	for _, migration := range schemaMigrations {
		if migration.version != 118 && migration.version != 119 {
			continue
		}
		for range 2 {
			if err := migration.apply(db); err != nil {
				t.Fatal(err)
			}
		}
	}
	var row struct {
		AmountMicrocredits, Quantity, BilledDurationMillis int64
		ReferenceVideoBillingMode                          string
	}
	if err := db.Table("billing_orders").Where("id = ?", "old").Take(&row).Error; err != nil {
		t.Fatal(err)
	}
	if row.AmountMicrocredits != 12345 || row.Quantity != 13 || row.BilledDurationMillis != 0 || row.ReferenceVideoBillingMode != "" {
		t.Fatalf("old order changed: %+v", row)
	}
}
