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
	"time"
	"yingce/backend/internal/balancemigration"
	"yingce/backend/internal/model"
)

func TestSourceMigrationHandoffRecoveryAndIsolation(t *testing.T) {
	s, db, _, _ := creationTestService(t)
	actor, _ := s.repo.User("user")
	secret := strings.Repeat("h", 32)
	state := strings.Repeat("a", 64)
	reserved, failCommit := false, true
	var snapshot model.BalanceMigrationSnapshot
	var hash string
	source := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		h := r.Header
		if h.Get("X-Migration-Signature") != balancemigration.Sign(secret, "request", r.Method, r.URL.Path, h.Get("X-Migration-Timestamp"), h.Get("X-Migration-Nonce"), "test", "new", "old", raw) {
			t.Error("source signature")
			w.WriteHeader(401)
			return
		}
		status := 200
		result := migrationSourceResponse{}
		switch {
		case strings.HasSuffix(r.URL.Path, "/exchange"):
			result.SourceUserID = "source-user"
			result.BindingID = "binding"
			result.Ticket = "test-ticket"
		case r.Method == "GET":
			if !reserved {
				status = 404
			} else {
				result.Status = "reserved"
				result.Snapshot = snapshot
				result.SnapshotHash = hash
			}
		case strings.HasSuffix(r.URL.Path, "/reserve"):
			reserved = true
			result.Status = "reserved"
			result.Snapshot = snapshot
			result.SnapshotHash = hash
		case strings.HasSuffix(r.URL.Path, "/commit"):
			if failCommit {
				status = 503
			} else {
				result.Status = "committed"
				result.SnapshotHash = hash
				result.SyncStatus = "succeeded"
			}
		default:
			t.Errorf("unexpected source path %s", r.URL.Path)
			status = 400
		}
		body, _ := json.Marshal(result)
		w.Header().Set("X-Migration-Signature", balancemigration.Sign(secret, "response:"+strconv.Itoa(status), r.Method, r.URL.Path, h.Get("X-Migration-Timestamp"), h.Get("X-Migration-Nonce"), "test", "old", "new", body))
		w.WriteHeader(status)
		_, _ = w.Write(body)
	}))
	defer source.Close()
	s.balanceMigrationClient = source.Client()
	for k, v := range map[string]string{"CANVAS_ALLOWED_PRIVATE_UPSTREAM_HOSTS": "127.0.0.1", "CANVAS_BALANCE_MIGRATION_ENABLED": "true", "CANVAS_BALANCE_MIGRATION_SOURCE_SITE": "old", "CANVAS_BALANCE_MIGRATION_SITE": "new", "CANVAS_BALANCE_MIGRATION_SOURCE_URL": source.URL, "CANVAS_BALANCE_MIGRATION_KEY_ID": "test", "CANVAS_BALANCE_MIGRATION_KEYS": `{"test":"` + secret + `"}`} {
		t.Setenv(k, v)
	}
	if status, _, _ := s.SourceMigrationRequest(context.Background(), "/api/internal/migrations/prepare", http.Header{}, []byte(`{}`)); status != 401 {
		t.Fatal("unsigned request accepted", status)
	}
	call := func(action, id, sourceUser, code string) (int, map[string]any) {
		t.Helper()
		body, _ := json.Marshal(map[string]string{"migration_id": id, "source_user_id": sourceUser, "source_label": "Source test account", "state": state, "code": code})
		path := "/api/internal/migrations/" + action
		stamp := strconv.FormatInt(time.Now().Unix(), 10)
		nonce, _ := migrationRandomToken()
		h := http.Header{}
		for k, v := range map[string]string{"Key-ID": "test", "Timestamp": stamp, "Nonce": nonce, "Sender": "old", "Receiver": "new"} {
			h.Set("X-Migration-"+k, v)
		}
		h.Set("X-Migration-Signature", balancemigration.Sign(secret, "request", "POST", path, stamp, nonce, "test", "old", "new", body))
		status, raw, sig := s.SourceMigrationRequest(context.Background(), path, h, body)
		if sig != balancemigration.Sign(secret, "response:"+strconv.Itoa(status), "POST", path, stamp, nonce, "test", "new", "old", raw) {
			t.Fatal("response not signed")
		}
		if replay, _, _ := s.SourceMigrationRequest(context.Background(), path, h, body); replay != 409 {
			t.Fatalf("replayed nonce %d", replay)
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			t.Fatal(err)
		}
		return status, out
	}
	status, p := call("prepare", "handoff", "source-user", "")
	if status != 200 {
		t.Fatal(status, p)
	}
	_, again := call("prepare", "handoff", "source-user", "")
	if p["confirmation_path"] != again["confirmation_path"] {
		t.Fatal("prepare not idempotent")
	}
	intent := strings.TrimPrefix(p["confirmation_path"].(string), "/migrations/receive?intent=")
	if _, err := s.MigrationHandoffPreview(nil, intent); err == nil {
		t.Fatal("anonymous preview")
	}
	confirmed, err := s.ConfirmMigrationHandoff(actor, intent)
	if err != nil {
		t.Fatal(err)
	}
	confirmedAgain, err := s.ConfirmMigrationHandoff(actor, intent)
	if err != nil || confirmedAgain["code"] != confirmed["code"] {
		t.Fatal("confirm not idempotent", err)
	}
	other := &model.User{ID: "other", Username: "other", Status: model.UserStatusActive}
	db.Create(other)
	if _, err = s.ConfirmMigrationHandoff(other, intent); err == nil {
		t.Fatal("target changed")
	}
	if status, _ = call("redeem", "handoff", "wrong-source", confirmed["code"].(string)); status != 403 {
		t.Fatal("source mismatch", status)
	}
	if status, _ = call("redeem", "handoff", "source-user", "wrong"); status == 200 {
		t.Fatal("wrong code")
	}
	status, redeemed := call("redeem", "handoff", "source-user", confirmed["code"].(string))
	if status != 200 || redeemed["destination_user_id"] != "user" {
		t.Fatal(status, redeemed)
	}
	// A durable redemption survives expiry and an admission shutdown.
	db.Model(&model.BalanceMigration{}).Where("id = ?", "handoff").Update("authorization_expires_at", time.Now().Add(-time.Hour))
	db.Model(&model.BalanceMigrationHandoff{}).Where("id = ?", "handoff").Update("expires_at", time.Now().Add(-time.Hour))
	t.Setenv("CANVAS_BALANCE_MIGRATION_ENABLED", "false")
	if status, _ = call("redeem", "handoff", "source-user", confirmed["code"].(string)); status != 200 {
		t.Fatal("redeem recovery blocked", status)
	}
	row, _ := s.repo.BalanceMigration("user", "handoff")
	snapshot = model.BalanceMigrationSnapshot{ContractVersion: "1", MigrationID: row.ID, SourceSite: "old", SourceUserID: "source-user", DestinationSite: "new", DestinationUserID: "user", BindingID: "binding", Currency: "USD", PaidQuota: "500001", QuotaToMicrocredits: "200", TargetMicrocredits: "100000200", AuthorizationVersion: row.AuthorizationVersion, SourceRevision: "1", SourceReceipt: "hold"}
	_, hash, _, _ = balancemigration.Snapshot(snapshot)
	if status, _ = call("execute", "handoff", "source-user", "old-internal-code"); status != 502 {
		t.Fatal("unknown commit", status)
	}
	failCommit = false
	if status, out := call("execute", "handoff", "source-user", "old-internal-code"); status != 200 || out["status"] != "completed" {
		t.Fatal(status, out)
	}
	if status, _ = call("execute", "handoff", "source-user", "old-internal-code"); status != 200 {
		t.Fatal("replay failed")
	}
	var n int64
	db.Model(&model.CreditLedgerEntry{}).Where("type = ?", "balance_migration").Count(&n)
	if n != 1 {
		t.Fatal("duplicate credit", n)
	}
	if status, _ = call("cancel", "handoff", "source-user", ""); status != 409 {
		t.Fatal("credited cancellation", status)
	}
	if status, _ = call("prepare", "closed", "source-user", ""); status != 403 {
		t.Fatal("closed admissions")
	}
	if status, _ = call("cancel", "tombstone", "source-user", ""); status != 200 {
		t.Fatal("cancel before prepare", status)
	}
	t.Setenv("CANVAS_BALANCE_MIGRATION_ENABLED", "true")
	if status, out := call("prepare", "tombstone", "source-user", ""); status == 200 && out["status"] != "cancelled" {
		t.Fatal("cancel resurrected", out)
	}
}
