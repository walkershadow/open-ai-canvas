package repository

import (
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"
	"yingce/backend/internal/database"
	"yingce/backend/internal/model"
)

func TestExternalTaskAtomicReservationAndReplay(t *testing.T) {
	db, err := database.Open(database.Config{Driver: "sqlite", DataDir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	if err := database.ConfigurePool(db); err != nil {
		t.Fatal(err)
	}
	repo := New(db)
	sqlDB, _ := db.DB()
	t.Cleanup(func() { _ = sqlDB.Close() })
	if err := db.AutoMigrate(&model.User{}, &model.ExternalAPIKey{}, &model.ExternalRequest{}, &model.Task{}, &model.TaskLog{}, &model.CreditAccount{}, &model.BillingOrder{}, &model.CreditLedgerEntry{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.User{ID: "u", Username: "u", Status: model.UserStatusActive}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.ExternalAPIKey{ID: "key", UserID: "u", KeyHash: strings.Repeat("a", 64), Scopes: []string{"tasks:write"}}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.CreditAccount{UserID: "u", AvailableMicrocredits: 1000}).Error; err != nil {
		t.Fatal(err)
	}
	create := func(id, idem, hash string, amount int64) (*model.ExternalRequest, bool, error) {
		req := &model.ExternalRequest{ID: id, UserID: "u", APIKeyID: "key", Operation: "video.create", IdempotencyKey: &idem, NormalizedHash: hash, NormalizationVersion: 1, Source: "api"}
		task := &model.Task{ID: "task-" + id, UserID: "u", Status: model.TaskStatusQueued, Operation: "video", BillingOrderID: "bill-" + id}
		order := &model.BillingOrder{ID: task.BillingOrderID, UserID: "u", TaskID: task.ID, IdempotencyKey: "external:" + id, AmountMicrocredits: 100, Status: model.BillingStatusReserved}
		order.AmountMicrocredits = amount
		return repo.CreateExternalTask(req, task, order, 100)
	}
	if _, _, err := create("poor", "retry", strings.Repeat("b", 64), 1001); !errors.Is(err, ErrInsufficientCredits) {
		t.Fatalf("want insufficient: %v", err)
	}
	for _, table := range []any{&model.ExternalRequest{}, &model.Task{}, &model.BillingOrder{}, &model.CreditLedgerEntry{}} {
		var n int64
		if err := db.Model(table).Count(&n).Error; err != nil || n != 0 {
			t.Fatalf("partial transaction: %T %d %v", table, n, err)
		}
	}
	var wg sync.WaitGroup
	errs := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			_, _, err := create(fmt.Sprint(i), "retry", strings.Repeat("b", 64), 100)
			errs <- err
		}(i)
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	for _, table := range []any{&model.ExternalRequest{}, &model.Task{}, &model.BillingOrder{}, &model.CreditLedgerEntry{}} {
		var n int64
		if err := db.Model(table).Count(&n).Error; err != nil || n != 1 {
			t.Fatalf("duplicate transaction: %T %d %v", table, n, err)
		}
	}
	if _, _, err := create("conflict", "retry", strings.Repeat("c", 64), 100); !errors.Is(err, ErrExternalRequestConflict) {
		t.Fatalf("want conflict: %v", err)
	}
	account, err := repo.CreditAccount("u")
	if err != nil || account.AvailableMicrocredits != 900 || account.ReservedMicrocredits != 100 {
		t.Fatalf("wrong wallet: %+v %v", account, err)
	}
	// A failure after reserveBillingOrder must undo the balance, ledger and receipt.
	if err := db.Create(&model.Task{ID: "task-collision", UserID: "u", Status: model.TaskStatusQueued}).Error; err != nil {
		t.Fatal(err)
	}
	if _, _, err := create("collision", "new-key", strings.Repeat("b", 64), 100); err == nil {
		t.Fatal("duplicate task insert succeeded")
	}
	account, err = repo.CreditAccount("u")
	if err != nil || account.AvailableMicrocredits != 900 || account.ReservedMicrocredits != 100 {
		t.Fatalf("failed task reserved funds: %+v %v", account, err)
	}
	var receipts int64
	if err := db.Model(&model.ExternalRequest{}).Count(&receipts).Error; err != nil || receipts != 1 {
		t.Fatalf("failed task left receipt: %d %v", receipts, err)
	}
	// NULL keys never collapse independent requests; different Key IDs do not share a namespace.
	for i := 0; i < 2; i++ {
		id := fmt.Sprintf("no-key-%d", i)
		req := &model.ExternalRequest{ID: id, UserID: "u", APIKeyID: "key", Operation: "video.create", NormalizedHash: strings.Repeat("b", 64), NormalizationVersion: 1, Source: "mcp"}
		task := &model.Task{ID: "task-" + id, UserID: "u", Status: model.TaskStatusQueued}
		if _, created, err := repo.CreateExternalTask(req, task, nil, 100); err != nil || !created {
			t.Fatalf("nil key: %v %v", created, err)
		}
	}
	if err := db.Create(&model.ExternalAPIKey{ID: "key2", UserID: "u", KeyHash: strings.Repeat("d", 64), Scopes: []string{"tasks:write"}}).Error; err != nil {
		t.Fatal(err)
	}
	idem := "retry"
	req := &model.ExternalRequest{ID: "key2-req", UserID: "u", APIKeyID: "key2", Operation: "video.create", IdempotencyKey: &idem, NormalizedHash: strings.Repeat("b", 64), NormalizationVersion: 1, Source: "api"}
	task := &model.Task{ID: "key2-task", UserID: "u", Status: model.TaskStatusQueued}
	if _, created, err := repo.CreateExternalTask(req, task, nil, 100); err != nil || !created {
		t.Fatalf("key namespace: %v %v", created, err)
	}
}
