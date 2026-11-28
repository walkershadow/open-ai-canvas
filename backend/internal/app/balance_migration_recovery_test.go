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

// Simulate durable source writes followed by lost replies, without invoking a provider.
func TestBalanceMigrationReserveLossAndReleaseRecovery(t *testing.T) {
	for _, cancelTransfer := range []bool{false, true} {
		t.Run(strconv.FormatBool(cancelTransfer), func(t *testing.T) {
			s, db, _, _ := creationTestService(t)
			actor, _ := s.repo.User("user")
			secret := strings.Repeat("r", 32)
			var snapshot model.BalanceMigrationSnapshot
			var hash string
			held, released := false, false
			reserves, releases := 0, 0
			server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				raw, _ := io.ReadAll(r.Body)
				h := r.Header
				if h.Get("X-Migration-Signature") != balancemigration.Sign(secret, "request", r.Method, r.URL.Path, h.Get("X-Migration-Timestamp"), h.Get("X-Migration-Nonce"), "key", "new", "old", raw) {
					t.Error("bad request signature")
				}
				status := 200
				response := migrationSourceResponse{}
				switch {
				case strings.HasSuffix(r.URL.Path, "/exchange"):
					response.SourceUserID, response.BindingID, response.Ticket = "source", "binding", "ticket"
				case r.Method == "GET":
					if !held {
						status = 404
					} else {
						response.Status, response.Snapshot, response.SnapshotHash = "reserved", snapshot, hash
					}
				case strings.HasSuffix(r.URL.Path, "/reserve"):
					reserves++
					held = true
					status = 503 // The source persisted its hold; its success response was lost.
				case strings.HasSuffix(r.URL.Path, "/release"):
					releases++
					var proof map[string]string
					if err := json.Unmarshal(raw, &proof); err != nil {
						t.Error(err)
					}
					if proof["status"] != "cancelled" {
						t.Error("missing durable cancellation")
					}
					for _, key := range []string{"snapshot_hash", "ledger_id"} {
						if value, exists := proof[key]; !exists || value != "" {
							t.Error("invalid empty cancellation proof", key)
						}
					}
					released = true
					if releases == 1 {
						status = 503
					} else {
						response.Status, response.SyncStatus = "released", "succeeded"
						if releases == 2 {
							response.SyncStatus = "deferred"
						}
					}
				case strings.HasSuffix(r.URL.Path, "/commit"):
					if released {
						t.Error("commit after release")
					}
					response.Status, response.SnapshotHash, response.SyncStatus = "committed", hash, "succeeded"
				default:
					t.Error("unexpected path", r.URL.Path)
				}
				body, _ := json.Marshal(response)
				w.Header().Set("X-Migration-Signature", balancemigration.Sign(secret, "response:"+strconv.Itoa(status), r.Method, r.URL.Path, h.Get("X-Migration-Timestamp"), h.Get("X-Migration-Nonce"), "key", "old", "new", body))
				w.WriteHeader(status)
				_, _ = w.Write(body)
			}))
			defer server.Close()
			s.balanceMigrationClient = server.Client()
			t.Setenv("CANVAS_ALLOWED_PRIVATE_UPSTREAM_HOSTS", "127.0.0.1")
			for key, value := range map[string]string{"ENABLED": "true", "SOURCE_SITE": "old", "SITE": "new", "SOURCE_URL": server.URL, "KEY_ID": "key", "KEYS": `{"key":"` + secret + `"}`} {
				t.Setenv("CANVAS_BALANCE_MIGRATION_"+key, value)
			}
			started, err := s.BeginBalanceMigration(actor)
			if err != nil {
				t.Fatal(err)
			}
			row := started["migration"].(model.BalanceMigration)
			snapshot = model.BalanceMigrationSnapshot{ContractVersion: "1", MigrationID: row.ID, SourceSite: "old", SourceUserID: "source", DestinationSite: "new", DestinationUserID: actor.ID, BindingID: "binding", Currency: "USD", PaidQuota: "500001", QuotaToMicrocredits: "200", TargetMicrocredits: "100000200", AuthorizationVersion: row.AuthorizationVersion, SourceRevision: "r1", SourceReceipt: "hold"}
			_, hash, _, _ = balancemigration.Snapshot(snapshot)
			ctx := context.Background()
			if _, err = s.AuthorizeBalanceMigration(ctx, actor, row.ID, started["state"].(string), "code"); err == nil {
				t.Fatal("lost reserve reported success")
			}
			saved, _ := s.repo.BalanceMigration(actor.ID, row.ID)
			if saved.Status != "authorized" {
				t.Fatal(saved.Status)
			}
			t.Setenv("CANVAS_BALANCE_MIGRATION_ENABLED", "false")
			wantStatus, wantBalance, wantEntries := "completed", int64(100010200), int64(1)
			if cancelTransfer {
				if _, err := s.CancelBalanceMigration(ctx, actor, row.ID); err == nil {
					t.Fatal("lost release reported success")
				}
				saved, _ = s.repo.BalanceMigration(actor.ID, row.ID)
				if saved.Status != "cancelled" {
					t.Fatal("lost cancellation tombstone")
				}
				if _, err := s.repo.CreditBalanceMigration(snapshot, hash); err == nil {
					t.Fatal("late reserve bypassed tombstone")
				}
				wantStatus, wantBalance, wantEntries = "released", 10000, 0
			}
			for range 2 {
				result, err := s.ResumeBalanceMigration(ctx, actor, row.ID)
				if err != nil || result.Status != wantStatus {
					t.Fatal(result, err)
				}
			}
			if cancelTransfer {
				result, err := s.ResumeBalanceMigration(ctx, actor, row.ID)
				if err != nil || result.SyncStatus != "succeeded" || releases != 3 {
					t.Fatal("release sync did not recover", result, releases, err)
				}
			}
			account, _ := s.repo.CreditAccount(actor.ID)
			var entries int64
			db.Model(&model.CreditLedgerEntry{}).Where("type = ?", "balance_migration").Count(&entries)
			if reserves != 1 || account.AvailableMicrocredits != wantBalance || entries != wantEntries {
				t.Fatal(reserves, account.AvailableMicrocredits, entries)
			}
			eligibility, _, _ := s.repo.BalanceMigrationState(actor.ID)
			if eligibility.ActiveMigrationID != "" || eligibility.SuccessfulCount != wantEntries {
				t.Fatal(eligibility)
			}
		})
	}
}

func TestBalanceMigrationRejectUnsafeSourceResponses(t *testing.T) {
	secret := strings.Repeat("s", 32)
	for _, scenario := range []string{"unsigned-404", "reflected-signature", "wrong-nonce", "redirect", "oversized", "invalid-json", "signed-404"} {
		t.Run(scenario, func(t *testing.T) {
			requests := 0
			server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				requests++
				body, status := []byte(`{}`), 200
				switch scenario {
				case "unsigned-404", "signed-404":
					status = 404
				case "redirect":
					status = 307
					w.Header().Set("Location", "/redirect-target")
				case "oversized":
					body = []byte(strings.Repeat("x", 65537))
				case "invalid-json":
					body = []byte(`{"status":`)
				}
				h := r.Header
				nonce := h.Get("X-Migration-Nonce")
				if scenario == "wrong-nonce" {
					nonce = "another-request"
				}
				signature := balancemigration.Sign(secret, "response:"+strconv.Itoa(status), r.Method, r.URL.Path, h.Get("X-Migration-Timestamp"), nonce, "key", "old", "new", body)
				if scenario == "reflected-signature" {
					signature = h.Get("X-Migration-Signature")
				}
				if scenario != "unsigned-404" {
					w.Header().Set("X-Migration-Signature", signature)
				}
				w.WriteHeader(status)
				_, _ = w.Write(body)
			}))
			defer server.Close()
			t.Setenv("CANVAS_ALLOWED_PRIVATE_UPSTREAM_HOSTS", "127.0.0.1")
			s := &Service{balanceMigrationClient: server.Client()}
			_, err := s.migrationSourceCall(context.Background(), migrationConfig{base: server.URL, source: "old", destination: "new", keyID: "key", secret: secret}, "GET", "/internal/migrations/test", nil)
			if err == nil || requests != 1 {
				t.Fatal("unsafe response accepted or redirected", err, requests)
			}
			if (err == errMigrationNotReserved) != (scenario == "signed-404") {
				t.Fatal("incorrect reserve permission", err)
			}
		})
	}
}
