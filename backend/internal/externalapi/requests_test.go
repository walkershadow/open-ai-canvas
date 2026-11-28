package externalapi

import (
	"encoding/json"
	"errors"
	"github.com/google/uuid"
	"strings"
	"sync"
	"testing"
	"yingce/backend/internal/database"
	"yingce/backend/internal/kernel"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

func TestEffectiveInputFingerprint(t *testing.T) {
	var a, b EffectiveInput
	for raw, target := range map[string]*EffectiveInput{
		`{"model":"m","prompt":"p","parameters":{"height":720,"width":1280},"ignored":"secret"}`: &a,
		`{"prompt":"p","parameters":{"width":1280,"height":720},"model":"m","extra":true}`:       &b,
	} {
		if err := json.Unmarshal([]byte(raw), target); err != nil {
			t.Fatal(err)
		}
	}
	first, err := Fingerprint(a)
	if err != nil {
		t.Fatal(err)
	}
	second, _ := Fingerprint(b)
	if first != second {
		t.Fatal("equivalent inputs differ")
	}
	a.References = []InputReference{{URL: "https://example.test/a"}, {URL: "https://example.test/b"}}
	b.References = []InputReference{a.References[1], a.References[0]}
	first, _ = Fingerprint(a)
	second, _ = Fingerprint(b)
	if first == second {
		t.Fatal("ordered references collapsed")
	}
	if err := ValidateIdempotencyKey(nil, false); err != nil {
		t.Fatal(err)
	}
	for _, value := range []string{"", "has space", "a\nb", strings.Repeat("x", 129), "中文"} {
		if ValidateIdempotencyKey(&value, true) == nil {
			t.Fatalf("accepted %q", value)
		}
	}
}

func TestExternalRequestReplayRecoveryAndAudit(t *testing.T) {
	dir := t.TempDir()
	db, err := database.Open(database.Config{Driver: "sqlite", DataDir: dir})
	if err != nil {
		t.Fatal(err)
	}
	if err := database.ConfigurePool(db); err != nil {
		t.Fatal(err)
	}
	sqlDB, _ := db.DB()
	t.Cleanup(func() { _ = sqlDB.Close() })
	if err := db.AutoMigrate(&model.User{}, &model.ExternalAPIKey{}, &model.ExternalRequest{}, &model.Task{}, &model.TaskLog{}, &model.CreditAccount{}, &model.CreditLedgerEntry{}, &model.BillingOrder{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.User{ID: "u", Username: "u", Status: model.UserStatusActive}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.CreditAccount{UserID: "u", AvailableMicrocredits: 1000}).Error; err != nil {
		t.Fatal(err)
	}
	svc := New(repository.New(db))
	key, err := svc.Create("u", CreateKeyRequest{Name: "test", Scopes: []string{"tasks:read", "tasks:write"}})
	if err != nil {
		t.Fatal(err)
	}
	p := &Principal{UserID: "u", APIKeyID: key.Key.ID}
	prepare := func() (*model.Task, *model.BillingOrder, int, error) {
		id := uuid.NewString()
		task := &model.Task{ID: id, UserID: "u", Status: model.TaskStatusQueued, Operation: "video", BillingOrderID: "bill-" + id}
		order := &model.BillingOrder{ID: task.BillingOrderID, UserID: "u", TaskID: id, IdempotencyKey: id, AmountMicrocredits: 100, Status: model.BillingStatusReserved}
		return task, order, 100, nil
	}
	idem := "private-idempotency-value"
	input := EffectiveInput{Model: "m", Prompt: "sensitive-prompt"}
	poor := "insufficient"
	_, _, err = svc.Submit(p, "video.create", &poor, input, "api", func() (*model.Task, *model.BillingOrder, int, error) {
		task, order, limit, err := prepare()
		order.AmountMicrocredits = 1001
		return task, order, limit, err
	})
	var insufficient *kernel.AppError
	if !errors.As(err, &insufficient) || insufficient.Status != 429 {
		t.Fatalf("insufficient balance: %v", err)
	}
	var wg sync.WaitGroup
	results := make(chan *RequestStatus, 8)
	failures := make(chan error, 8)
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			r, _, e := svc.Submit(p, "video.create", &idem, input, "api", prepare)
			results <- r
			failures <- e
		}()
	}
	wg.Wait()
	close(results)
	close(failures)
	for err := range failures {
		if err != nil {
			t.Fatal(err)
		}
	}
	id := ""
	taskID := ""
	for result := range results {
		if id != "" && id != result.RequestID {
			t.Fatal("duplicate acceptance")
		}
		id = result.RequestID
		taskID = result.TaskID
	}
	for _, table := range []any{&model.ExternalRequest{}, &model.Task{}, &model.BillingOrder{}, &model.CreditLedgerEntry{}} {
		var n int64
		if err := db.Model(table).Count(&n).Error; err != nil || n != 1 {
			t.Fatalf("duplicate %T: %d %v", table, n, err)
		}
	}
	if err := db.Model(&model.Task{}).Where("id = ?", taskID).Updates(map[string]any{"status": model.TaskStatusSucceeded, "result_json": `{"url":"https://upstream.test/?secret=private"}`}).Error; err != nil {
		t.Fatal(err)
	}
	// Close/reopen the file-backed database: recovery cannot depend on memory.
	if err := sqlDB.Close(); err != nil {
		t.Fatal(err)
	}
	reopened, err := database.Open(database.Config{Driver: "sqlite", DataDir: dir})
	if err != nil {
		t.Fatal(err)
	}
	conn, _ := reopened.DB()
	t.Cleanup(func() { _ = conn.Close() })
	svc = New(repository.New(reopened))
	recovered, err := svc.Recover(p, "video.create", idem)
	if err != nil || recovered.RequestID != id || recovered.Status != model.TaskStatusSucceeded || recovered.ResultURL != "" {
		t.Fatalf("recovery: %+v %v", recovered, err)
	}
	replay, created, err := svc.Submit(p, "video.create", &idem, input, "mcp", func() (*model.Task, *model.BillingOrder, int, error) {
		t.Fatal("replay attempted preparation")
		return nil, nil, 0, nil
	})
	if err != nil || created || replay.TaskID != taskID {
		t.Fatalf("replay %v %v", created, err)
	}
	changed := input
	changed.Prompt = "different"
	_, _, err = svc.Submit(p, "video.create", &idem, changed, "api", nil)
	var ae *kernel.AppError
	if !errors.As(err, &ae) || ae.Status != 409 {
		t.Fatalf("conflict %v", err)
	}
	other, err := svc.Create("u", CreateKeyRequest{Name: "other", Scopes: []string{"tasks:read"}})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Recover(&Principal{UserID: "u", APIKeyID: other.Key.ID}, "video.create", idem); !errors.As(err, &ae) || ae.Status != 404 {
		t.Fatalf("key namespace %v", err)
	}
	var logs []model.TaskLog
	if err := reopened.Find(&logs).Error; err != nil {
		t.Fatal(err)
	}
	accepted := 0
	conflict := 0
	for _, log := range logs {
		if log.Message == "external_request.accepted" {
			accepted++
		}
		if log.Message == "external_request.conflict" {
			conflict++
		}
		for _, sensitive := range []string{idem, input.Prompt, key.Secret, "upstream.test"} {
			if strings.Contains(log.Payload, sensitive) {
				t.Fatal("audit leaked sensitive input")
			}
		}
		if log.RequestID != id || log.TaskID != taskID {
			t.Fatal("audit association missing")
		}
	}
	if accepted != 1 || conflict != 1 {
		t.Fatalf("audit counts %d %d", accepted, conflict)
	}
	wallet, err := repository.New(reopened).CreditAccount("u")
	if err != nil || wallet.AvailableMicrocredits != 900 || wallet.ReservedMicrocredits != 100 {
		t.Fatalf("wallet %+v %v", wallet, err)
	}
	// Audit failure must roll back the receipt, task and reservation as well.
	if err := reopened.Migrator().DropTable(&model.TaskLog{}); err != nil {
		t.Fatal(err)
	}
	fresh := "audit-failure"
	if _, _, err := svc.Submit(p, "video.create", &fresh, input, "api", prepare); err == nil {
		t.Fatal("audit failure accepted")
	}
	wallet, err = repository.New(reopened).CreditAccount("u")
	if err != nil || wallet.AvailableMicrocredits != 900 || wallet.ReservedMicrocredits != 100 {
		t.Fatal("audit failure reserved funds")
	}
	var count int64
	if err := reopened.Model(&model.ExternalRequest{}).Count(&count).Error; err != nil || count != 1 {
		t.Fatal("audit failure left receipt")
	}
}
