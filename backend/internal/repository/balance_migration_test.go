package repository

import (
	"errors"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"path/filepath"
	"sync"
	"testing"
	"time"
	"yingce/backend/internal/balancemigration"
	"yingce/backend/internal/model"
)

func migrationRepo(t *testing.T) (*Repository, *gorm.DB) {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "migration.db")+"?_busy_timeout=5000"), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	sql, _ := db.DB()
	sql.SetMaxOpenConns(1)
	t.Cleanup(func() { _ = sql.Close() })
	if err = db.AutoMigrate(&model.BalanceMigration{}, &model.BalanceMigrationEligibility{}, &model.CreditAccount{}, &model.CreditLedgerEntry{}, &model.AdminAuditEvent{}); err != nil {
		t.Fatal(err)
	}
	return New(db), db
}
func prepareMigration(t *testing.T, r *Repository, id, user, source string) model.BalanceMigrationSnapshot {
	t.Helper()
	row := model.BalanceMigration{ID: id, UserID: user, SourceSite: "old", DestinationSite: "new", StateHash: "state", AuthorizationExpiresAt: time.Now().Add(time.Hour)}
	if err := r.BeginBalanceMigration(&row); err != nil {
		t.Fatal(err)
	}
	if err := r.AuthorizeBalanceMigration(user, id, "state", source, "binding", "encrypted"); err != nil {
		t.Fatal(err)
	}
	return model.BalanceMigrationSnapshot{ContractVersion: "1", MigrationID: id, SourceSite: "old", SourceUserID: source, DestinationSite: "new", DestinationUserID: user, BindingID: "binding", Currency: "USD", PaidQuota: "500000", QuotaToMicrocredits: "200", TargetMicrocredits: "100000000", AuthorizationVersion: row.AuthorizationVersion, SourceRevision: "r1", SourceReceipt: "hold"}
}
func TestBalanceMigrationAtomicCreditAndRepeat(t *testing.T) {
	r, db := migrationRepo(t)
	snap := prepareMigration(t, r, "one", "user", "source")
	_, hash, _, _ := balancemigration.Snapshot(snap)
	var wg sync.WaitGroup
	errs := make(chan error, 8)
	for range 8 {
		wg.Add(1)
		go func() { defer wg.Done(); _, err := r.CreditBalanceMigration(snap, hash); errs <- err }()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	account, err := r.CreditAccount("user")
	if err != nil || account.AvailableMicrocredits != 100000000 {
		t.Fatalf("account %+v %v", account, err)
	}
	var count int64
	db.Model(&model.CreditLedgerEntry{}).Count(&count)
	if count != 1 {
		t.Fatal(count)
	}
	changed := snap
	changed.PaidQuota = "1"
	changed.TargetMicrocredits = "200"
	_, other, _, _ := balancemigration.Snapshot(changed)
	if _, err = r.CreditBalanceMigration(changed, other); !errors.Is(err, ErrMigrationConflict) {
		t.Fatal("changed snapshot accepted", err)
	}
	if _, err = r.CancelBalanceMigration("user", "one"); !errors.Is(err, ErrMigrationConflict) {
		t.Fatal("credited cancelled", err)
	}
	e, _, _ := r.BalanceMigrationState("user")
	if err = r.AllowBalanceMigrationAgain("user", "admin", "repeat after refund", e.Version, true); err != nil {
		t.Fatal(err)
	}
	if err = r.FinishBalanceMigration("user", "one", "completed", "deferred"); err != nil {
		t.Fatal(err)
	}
	e, _, _ = r.BalanceMigrationState("user")
	if e.AuthorizationVersion <= e.ConsumedVersion {
		t.Fatal("completion erased later grant")
	}
	second := prepareMigration(t, r, "two", "user", "source")
	_, hash, _, _ = balancemigration.Snapshot(second)
	if _, err = r.CreditBalanceMigration(second, hash); err != nil {
		t.Fatal(err)
	}
	if err = r.FinishBalanceMigration("user", "two", "completed", "succeeded"); err != nil {
		t.Fatal(err)
	}
	if err = r.BeginBalanceMigration(&model.BalanceMigration{ID: "three", UserID: "user"}); !errors.Is(err, ErrMigrationConflict) {
		t.Fatal("third transfer accepted", err)
	}
	if err = r.BeginBalanceMigration(&model.BalanceMigration{ID: "foreign", UserID: "another", SourceSite: "old", DestinationSite: "new", StateHash: "state", AuthorizationExpiresAt: time.Now().Add(time.Hour)}); err != nil {
		t.Fatal(err)
	}
	if err = r.AuthorizeBalanceMigration("another", "foreign", "state", "source", "binding", "ticket"); err == nil {
		t.Fatal("source identity reused")
	}
}
func TestBalanceMigrationRollbackAndCancelRace(t *testing.T) {
	r, db := migrationRepo(t)
	snap := prepareMigration(t, r, "one", "user", "source")
	_, hash, _, _ := balancemigration.Snapshot(snap)
	if err := db.Callback().Create().Before("gorm:create").Register("reject-ledger", func(tx *gorm.DB) {
		if tx.Statement.Table == "credit_ledger_entries" {
			tx.AddError(errors.New("injected ledger failure"))
		}
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := r.CreditBalanceMigration(snap, hash); err == nil {
		t.Fatal("ledger failure ignored")
	}
	_ = db.Callback().Create().Remove("reject-ledger")
	e, _, _ := r.BalanceMigrationState("user")
	if e.SuccessfulCount != 0 {
		t.Fatal("failed transaction consumed eligibility")
	}
	var wg sync.WaitGroup
	wg.Add(2)
	go func() { defer wg.Done(); _, _ = r.CreditBalanceMigration(snap, hash) }()
	go func() { defer wg.Done(); _, _ = r.CancelBalanceMigration("user", "one") }()
	wg.Wait()
	row, _ := r.BalanceMigration("user", "one")
	account, _ := r.CreditAccount("user")
	if row.Status == "cancelled" {
		if account.AvailableMicrocredits != 0 {
			t.Fatal("cancelled migration credited")
		}
		if _, err := r.CreditBalanceMigration(snap, hash); err == nil {
			t.Fatal("tombstone ignored")
		}
	} else if row.Status != "destination_credited" || account.AvailableMicrocredits != 100000000 {
		t.Fatalf("invalid race result %+v %+v", row, account)
	}
	if _, err := r.BalanceMigration("other", "one"); !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Fatal("ownership failed")
	}
}
