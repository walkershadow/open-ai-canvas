package app

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"yingce/backend/internal/balancemigration"
	"yingce/backend/internal/model"
)

func TestBalanceMigrationSourceProtocolAndRecovery(t *testing.T) {
	s, db, _, _ := creationTestService(t)
	ctx := context.Background()
	actor, err := s.repo.User("user")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.BeginBalanceMigration(actor); err == nil {
		t.Fatal("unconfigured migration enabled")
	}
	secret := strings.Repeat("k", 32)
	reserved := false
	failCommit := true
	forged := false
	var snapshot model.BalanceMigrationSnapshot
	var hash string
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		h := r.Header
		want := balancemigration.Sign(secret, "request", r.Method, r.URL.Path, h.Get("X-Migration-Timestamp"), h.Get("X-Migration-Nonce"), "key", "new", "old", raw)
		if want != h.Get("X-Migration-Signature") {
			t.Error("invalid request signature")
			w.WriteHeader(401)
			return
		}
		status := 200
		response := migrationSourceResponse{}
		switch {
		case strings.HasSuffix(r.URL.Path, "/exchange"):
			response.SourceUserID = "source"
			response.BindingID = "binding"
			response.Ticket = "private-ticket"
		case r.Method == "GET":
			if !reserved {
				status = 404
			} else {
				response.Status = "reserved"
				response.Snapshot = snapshot
				response.SnapshotHash = hash
			}
		case strings.HasSuffix(r.URL.Path, "/reserve"):
			reserved = true
			response.Status = "reserved"
			response.Snapshot = snapshot
			response.SnapshotHash = hash
		case strings.HasSuffix(r.URL.Path, "/commit"):
			if failCommit {
				status = 503
			} else {
				response.Status = "committed"
				response.SnapshotHash = hash
				response.SyncStatus = "deferred"
			}
		default:
			t.Error("unexpected source route", r.URL.Path)
		}
		body, _ := json.Marshal(response)
		signature := balancemigration.Sign(secret, "response:"+strconv.Itoa(status), r.Method, r.URL.Path, h.Get("X-Migration-Timestamp"), h.Get("X-Migration-Nonce"), "key", "old", "new", body)
		if forged {
			signature = "wrong"
		}
		w.Header().Set("X-Migration-Signature", signature)
		w.WriteHeader(status)
		_, _ = w.Write(body)
	}))
	defer server.Close()
	s.balanceMigrationClient = server.Client()
	t.Setenv("CANVAS_ALLOWED_PRIVATE_UPSTREAM_HOSTS", "127.0.0.1")
	for key, value := range map[string]string{"CANVAS_BALANCE_MIGRATION_ENABLED": "true", "CANVAS_BALANCE_MIGRATION_SOURCE_SITE": "old", "CANVAS_BALANCE_MIGRATION_SITE": "new", "CANVAS_BALANCE_MIGRATION_SOURCE_URL": server.URL, "CANVAS_BALANCE_MIGRATION_KEY_ID": "key", "CANVAS_BALANCE_MIGRATION_KEYS": `{"key":"` + secret + `"}`} {
		t.Setenv(key, value)
	}
	started, err := s.BeginBalanceMigration(actor)
	if err != nil {
		t.Fatal(err)
	}
	row := started["migration"].(model.BalanceMigration)
	snapshot = model.BalanceMigrationSnapshot{ContractVersion: "1", MigrationID: row.ID, SourceSite: "old", SourceUserID: "source", DestinationSite: "new", DestinationUserID: "user", BindingID: "binding", Currency: "USD", PaidQuota: "1", QuotaToMicrocredits: "200", TargetMicrocredits: "200", AuthorizationVersion: row.AuthorizationVersion, SourceRevision: "r1", SourceReceipt: "hold"}
	_, hash, _, _ = balancemigration.Snapshot(snapshot)
	if _, err = s.AuthorizeBalanceMigration(ctx, actor, row.ID, "wrong", "code"); err == nil {
		t.Fatal("state mismatch accepted")
	}
	forged = true
	if _, err = s.AuthorizeBalanceMigration(ctx, actor, row.ID, started["state"].(string), "code"); err == nil {
		t.Fatal("forged response accepted")
	}
	forged = false
	if _, err = s.AuthorizeBalanceMigration(ctx, actor, row.ID, started["state"].(string), "code"); err == nil {
		t.Fatal("unknown commit reported success")
	}
	saved, _ := s.repo.BalanceMigration("user", row.ID)
	if saved.Status != "destination_credited" {
		t.Fatalf("lost durable credit %+v", saved)
	}
	// Recovery is permitted even when new admissions are disabled.
	t.Setenv("CANVAS_BALANCE_MIGRATION_ENABLED", "false")
	failCommit = false
	for range 2 {
		done, err := s.ResumeBalanceMigration(ctx, actor, row.ID)
		if err != nil || done.Status != "completed" || done.SyncStatus != "deferred" {
			t.Fatal(done, err)
		}
	}
	account, _ := s.repo.CreditAccount("user")
	if account.AvailableMicrocredits != 10200 {
		t.Fatal("duplicate credit", account.AvailableMicrocredits)
	}
	var entries int64
	db.Model(&model.CreditLedgerEntry{}).Where("type = ?", "balance_migration").Count(&entries)
	if entries != 1 {
		t.Fatal(entries)
	}
	if _, err = s.ResumeBalanceMigration(ctx, &model.User{ID: "another", Status: model.UserStatusActive}, row.ID); err == nil {
		t.Fatal("cross-user recovery accepted")
	}
	if err = s.AllowBalanceMigrationAgain(actor, "user", "unauthorized", 0, true); err == nil {
		t.Fatal("nonadmin authorization accepted")
	}
	view, _ := s.BalanceMigrations(actor)
	raw, _ := json.Marshal(view)
	if strings.Contains(string(raw), "private-ticket") || strings.Contains(string(raw), "stateHash") {
		t.Fatal("secret leaked")
	}
}
