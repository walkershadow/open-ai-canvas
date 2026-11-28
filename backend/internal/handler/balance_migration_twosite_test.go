package handler

import (
	"bytes"
	"crypto/x509"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"yingce/backend/internal/auth"
	"yingce/backend/internal/database"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
	"yingce/backend/internal/service"
)

// Opt-in integration: real Workbench handler/Prisma, real Gin/service/GORM and
// isolated PostgreSQL/Redis. The proxy changes delivery only, never business JSON.
func TestBalanceMigrationTwoSiteHTTP(t *testing.T) {
	runBalanceMigrationTwoSiteHTTP(t, false)
}

func runBalanceMigrationTwoSiteHTTP(t *testing.T, gateway bool) {
	source := os.Getenv("CANVAS_TEST_MIGRATION_SOURCE_URL")
	dsn := os.Getenv("CANVAS_TEST_POSTGRES_DSN")
	redisURL := os.Getenv("CANVAS_TEST_REDIS_URL")
	if source == "" || dsn == "" || redisURL == "" {
		t.Skip("requires local Workbench test harness, isolated PostgreSQL and Redis")
	}
	for _, raw := range []string{source, dsn, redisURL} {
		u, err := url.Parse(raw)
		if err != nil || u.Hostname() != "127.0.0.1" {
			t.Fatal("integration endpoints must use literal loopback")
		}
	}
	parsed, _ := url.Parse(dsn)
	if !strings.Contains(parsed.Path, "test") {
		t.Fatal("requires a dedicated test database")
	}
	t.Setenv("REDIS_URL", redisURL)
	t.Setenv("CANVAS_ALLOWED_PRIVATE_UPSTREAM_HOSTS", "127.0.0.1")
	t.Setenv("NO_PROXY", "127.0.0.1")
	t.Setenv("no_proxy", "127.0.0.1")
	config := &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)}
	admin, err := gorm.Open(postgres.Open(dsn), config)
	if err != nil {
		t.Fatal(err)
	}
	adminSQL, _ := admin.DB()
	t.Cleanup(func() { _ = adminSQL.Close() })
	schema := fmt.Sprintf("migration_http_%d", time.Now().UnixNano())
	if err = admin.Exec("CREATE SCHEMA " + schema).Error; err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := admin.Exec("DROP SCHEMA " + schema + " CASCADE").Error; err != nil {
			t.Error(err)
		}
	})
	query := parsed.Query()
	query.Set("search_path", schema)
	parsed.RawQuery = query.Encode()
	db, err := gorm.Open(postgres.Open(parsed.String()), config)
	if err != nil {
		t.Fatal(err)
	}
	sql, _ := db.DB()
	sql.SetMaxOpenConns(16)
	t.Cleanup(func() { _ = sql.Close() })
	if err = database.MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	svc := service.New(repository.New(db), t.TempDir())
	ConfigureRuntime(svc)
	t.Cleanup(func() { ConfigureRuntime(nil); _ = svc.Close() })
	router := gin.New()
	registerBalanceMigrationRoutes(router.Group("/api"), svc)
	destination := httptest.NewServer(router)
	defer destination.Close()
	client := &http.Client{Timeout: 110 * time.Second}
	control := func(method, path string, body any, out any) {
		t.Helper()
		raw, _ := json.Marshal(body)
		if method == http.MethodGet {
			raw = nil
		}
		req, _ := http.NewRequest(method, source+path, bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Test-Control", "local-migration-test")
		res, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		payload, _ := io.ReadAll(res.Body)
		if res.StatusCode != 200 {
			t.Fatalf("source control %s: %d %s", path, res.StatusCode, payload)
		}
		if out != nil {
			if err := json.Unmarshal(payload, out); err != nil {
				t.Fatal(err)
			}
		}
	}
	var mu sync.Mutex
	faults := map[string]string{}
	counts := map[string]int{}
	upstream := &http.Client{Timeout: 20 * time.Second}
	relay := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		req, err := http.NewRequest(r.Method, source+r.URL.RequestURI(), r.Body)
		if err != nil {
			t.Error(err)
			w.WriteHeader(502)
			return
		}
		req.Header = r.Header.Clone()
		res, err := upstream.Do(req)
		if err != nil {
			t.Error(err)
			w.WriteHeader(502)
			return
		}
		defer res.Body.Close()
		body, err := io.ReadAll(res.Body)
		if err != nil {
			t.Error(err)
			w.WriteHeader(502)
			return
		}
		mu.Lock()
		counts[r.URL.Path]++
		fault := faults[r.URL.Path]
		delete(faults, r.URL.Path)
		mu.Unlock()
		if fault != "" && res.StatusCode != 200 {
			t.Errorf("fault must follow durable success: %s HTTP %d", r.URL.Path, res.StatusCode)
		}
		if fault == "timeout" {
			if gateway {
				// Nginx times out first, after the real source committed its mutation.
				select {
				case <-r.Context().Done():
				case <-time.After(3 * time.Second):
				}
				return
			}
			// Wait for the real production 30-second source client deadline.
			select {
			case <-r.Context().Done():
			case <-time.After(35 * time.Second):
				t.Error("source client deadline did not fire")
			}
			return
		}
		if fault == "disconnect" {
			conn, _, err := w.(http.Hijacker).Hijack()
			if err != nil {
				t.Error(err)
			} else {
				_ = conn.Close()
			}
			return
		}
		for key, values := range res.Header {
			for _, value := range values {
				w.Header().Add(key, value)
			}
		}
		w.WriteHeader(res.StatusCode)
		_, _ = w.Write(body)
	})
	var proxy *httptest.Server
	if gateway {
		proxy = migrationNginxProxy(t, relay, func(path string) bool {
			mu.Lock()
			defer mu.Unlock()
			if faults[path] == "unavailable" {
				delete(faults, path)
				return true
			}
			return false
		})
	} else {
		proxy = httptest.NewTLSServer(relay)
	}
	defer proxy.Close()
	// Trust only the in-process TLS proxy without weakening production verification.
	pool := x509.NewCertPool()
	pool.AddCert(proxy.Certificate())
	t.Setenv("GODEBUG", os.Getenv("GODEBUG")+",x509usefallbackroots=1")
	x509.SetFallbackRoots(pool)
	for key, value := range map[string]string{"ENABLED": "true", "SITE": "new", "SOURCE_SITE": "old", "SOURCE_URL": proxy.URL, "KEY_ID": "test", "KEYS": `{"test":"test-only-migration-secret-32-bytes"}`} {
		t.Setenv("CANVAS_BALANCE_MIGRATION_"+key, value)
	}
	scenarios := []string{"reserve-timeout", "commit-disconnect", "cancel-release-timeout"}
	if gateway {
		scenarios = append(scenarios, "gateway-unavailable", "refund-held", "key-rotation")
	}
	for _, scenario := range scenarios {
		t.Run(scenario, func(t *testing.T) {
			userID := fmt.Sprintf("p5_%d", time.Now().UnixNano())
			sourceID := "source_" + userID
			for _, row := range []any{&model.User{ID: userID, Username: userID, Status: model.UserStatusActive, Role: model.UserRoleUser}, &model.AuthSession{ID: userID, UserID: userID, TokenHash: auth.HashToken("test-token"), ExpiresAt: time.Now().Add(time.Hour)}} {
				if err := db.Create(row).Error; err != nil {
					t.Fatal(err)
				}
			}
			initialQuota := "500001"
			if scenario == "refund-held" {
				initialQuota = "600001"
			}
			control("POST", "/__test/seed", map[string]any{"source_user_id": sourceID, "paid_quota": initialQuota}, nil)
			var refundTask struct {
				ID string `json:"task_id"`
			}
			if scenario == "refund-held" {
				control("POST", "/__test/refund-seed", map[string]string{"source_user_id": sourceID, "charged_quota": "100000"}, &refundTask)
				if refundTask.ID == "" {
					t.Fatal("missing synthetic charged task")
				}
			}
			if scenario == "commit-disconnect" {
				control("POST", "/__test/inflight", map[string]any{"source_user_id": sourceID, "active": true}, nil)
			}
			call := func(method, path string, body any) (int, []byte, error) {
				raw, err := json.Marshal(body)
				if err != nil {
					return 0, nil, err
				}
				req, err := http.NewRequest(method, destination.URL+path, bytes.NewReader(raw))
				if err != nil {
					return 0, nil, err
				}
				req.Header.Set("Content-Type", "application/json")
				req.AddCookie(&http.Cookie{Name: auth.SessionCookieName, Value: userID + ".test-token"})
				res, err := client.Do(req)
				if err != nil {
					return 0, nil, err
				}
				defer res.Body.Close()
				data, err := io.ReadAll(res.Body)
				return res.StatusCode, data, err
			}
			require := func(method, path string, body any, want int, out any) {
				t.Helper()
				status, data, err := call(method, path, body)
				if err != nil || status != want {
					t.Fatalf("%s: HTTP %d want %d: %s %v", path, status, want, data, err)
				}
				if out != nil {
					if err := json.Unmarshal(data, out); err != nil {
						t.Fatal(err)
					}
				}
			}
			var started struct {
				Data struct {
					Migration model.BalanceMigration
					State     string
				}
			}
			require("POST", "/api/wallet/migrations", map[string]any{}, 200, &started)
			id := started.Data.Migration.ID
			if id == "" {
				t.Fatal("missing migration ID")
			}
			var code struct {
				Code string `json:"code"`
			}
			control("POST", "/__test/authorize", map[string]any{"source_user_id": sourceID, "migration_id": id, "destination_site": "new", "destination_user_id": userID, "state": started.Data.State}, &code)
			if code.Code == "" {
				t.Fatal("missing real source authorization code")
			}
			path := "/internal/migrations/" + id
			mu.Lock()
			switch scenario {
			case "reserve-timeout":
				faults[path+"/reserve"] = "timeout"
			case "commit-disconnect":
				faults[path+"/commit"] = "disconnect"
			case "cancel-release-timeout":
				faults[path+"/reserve"] = "disconnect"
				faults[path+"/release"] = "timeout"
			case "gateway-unavailable":
				faults[path+"/reserve"] = "unavailable"
			case "key-rotation", "refund-held":
				faults[path+"/reserve"] = "disconnect"
			}
			mu.Unlock()
			begin := time.Now()
			require("POST", "/api/wallet/migrations/"+id+"/authorize", map[string]string{"state": started.Data.State, "code": code.Code}, 502, nil)
			if !gateway && scenario == "reserve-timeout" && time.Since(begin) < 29*time.Second {
				t.Fatal("did not exercise actual source timeout")
			}
			saved, err := repository.New(db).BalanceMigration(userID, id)
			if err != nil {
				t.Fatal(err)
			}
			wantIntermediate := "authorized"
			if scenario == "commit-disconnect" {
				wantIntermediate = "destination_credited"
			}
			if saved.Status != wantIntermediate {
				t.Fatal("wrong durable intermediate state", saved.Status)
			}
			if scenario == "refund-held" {
				for range 2 {
					var refunded struct {
						Count     int    `json:"refund_entries"`
						Available string `json:"available_paid_quota"`
						Held      string `json:"held_quota"`
					}
					control("POST", "/__test/refund", map[string]string{"task_id": refundTask.ID}, &refunded)
					if refunded.Count != 1 || refunded.Available != "100000" || refunded.Held != "500001" {
						t.Fatal("refund must remain outside original hold exactly once", refunded)
					}
				}
			}
			if scenario == "key-rotation" {
				const oldKey = "test-only-migration-secret-32-bytes"
				const newKey = "test-only-next-migration-secret-32-bytes"
				both := map[string]string{"test": oldKey, "test-next": newKey}
				raw, _ := json.Marshal(both)
				t.Setenv("CANVAS_BALANCE_MIGRATION_KEYS", string(raw))
				// An early sender switch must fail closed and preserve the held transfer.
				t.Setenv("CANVAS_BALANCE_MIGRATION_KEY_ID", "test-next")
				require("POST", "/api/wallet/migrations/"+id+"/resume", map[string]any{}, 502, nil)
				unchanged, e := repository.New(db).BalanceMigration(userID, id)
				var credited int64
				db.Model(&model.CreditLedgerEntry{}).Where("user_id = ? AND type = ?", userID, "balance_migration").Count(&credited)
				if e != nil || unchanged.Status != "authorized" || credited != 0 {
					t.Fatal("premature key switch changed accounting", e, credited)
				}
				control("POST", "/__test/keys", map[string]any{"keys": both}, nil)
				require("POST", "/api/wallet/migrations/"+id+"/resume", map[string]any{}, 200, nil)
				t.Setenv("CANVAS_BALANCE_MIGRATION_KEY_ID", "test")
				require("POST", "/api/wallet/migrations/"+id+"/resume", map[string]any{}, 200, nil)
				control("POST", "/__test/keys", map[string]any{"keys": map[string]string{"test-next": newKey}}, nil)
				require("POST", "/api/wallet/migrations/"+id+"/resume", map[string]any{}, 502, nil)
				t.Setenv("CANVAS_BALANCE_MIGRATION_KEY_ID", "test-next")
				t.Log("rotation: early new key rejected; overlap accepts both; retired old key rejected; original ID recovered with new key")
				defer control("POST", "/__test/keys", map[string]any{"keys": map[string]string{"test": oldKey}}, nil)
			}
			if scenario == "reserve-timeout" {
				control("POST", "/__test/adjust", map[string]string{"source_user_id": sourceID, "total_delta": "1000"}, nil)
			}
			// Closing admission never blocks recovery of an already-authorized migration.
			t.Setenv("CANVAS_BALANCE_MIGRATION_ENABLED", "false")
			require("POST", "/api/wallet/migrations", map[string]any{}, 403, nil)
			wantStatus, wantSource, wantAmount, wantEntries := "completed", "committed", int64(100000200), int64(1)
			if scenario == "cancel-release-timeout" {
				// Lower the substitute first, so release must actually restore upstream quota.
				var held struct {
					Upstream string `json:"upstream_quota"`
				}
				control("POST", "/__test/sync", map[string]string{"source_user_id": sourceID}, &held)
				if held.Upstream != "900" {
					t.Fatal("held quota was not removed upstream", held.Upstream)
				}
				begin = time.Now()
				require("POST", "/api/wallet/migrations/"+id+"/cancel", map[string]any{}, 502, nil)
				if !gateway && time.Since(begin) < 29*time.Second {
					t.Fatal("release did not exercise timeout")
				}
				saved, _ = repository.New(db).BalanceMigration(userID, id)
				if saved.Status != "cancelled" {
					t.Fatal("missing cancellation tombstone")
				}
				wantStatus, wantSource, wantAmount, wantEntries = "released", "released", 0, 0
			}
			// Concurrent requests race over real row locks and actual signed HTTP responses.
			var wg sync.WaitGroup
			for range 6 {
				wg.Add(1)
				go func() {
					defer wg.Done()
					status, body, err := call("POST", "/api/wallet/migrations/"+id+"/resume", map[string]any{})
					if err != nil || (status != 200 && status != 409) {
						t.Errorf("concurrent resume: %d %s %v", status, body, err)
					}
				}()
			}
			wg.Wait()
			if scenario == "commit-disconnect" {
				control("POST", "/__test/sync", map[string]string{"source_user_id": sourceID}, nil)
				require("POST", "/api/wallet/migrations/"+id+"/resume", map[string]any{}, 200, nil)
				saved, _ = repository.New(db).BalanceMigration(userID, id)
				if saved.SyncStatus != "deferred" {
					t.Fatal("inflight sync should defer", saved.SyncStatus)
				}
				control("POST", "/__test/inflight", map[string]any{"source_user_id": sourceID, "active": false}, nil)
				control("POST", "/__test/sync", map[string]string{"source_user_id": sourceID, "mode": "fail"}, nil)
				require("POST", "/api/wallet/migrations/"+id+"/resume", map[string]any{}, 200, nil)
				saved, _ = repository.New(db).BalanceMigration(userID, id)
				if saved.SyncStatus != "failed" {
					t.Fatal("failed upstream sync missing", saved.SyncStatus)
				}
			}
			control("POST", "/__test/sync", map[string]string{"source_user_id": sourceID}, nil)
			for range 2 {
				require("POST", "/api/wallet/migrations/"+id+"/resume", map[string]any{}, 200, nil)
			}
			saved, _ = repository.New(db).BalanceMigration(userID, id)
			account, err := repository.New(db).CreditAccount(userID)
			if err != nil {
				t.Fatal(err)
			}
			var entries int64
			db.Model(&model.CreditLedgerEntry{}).Where("user_id = ? AND type = ?", userID, "balance_migration").Count(&entries)
			if saved.Status != wantStatus || saved.SyncStatus != "succeeded" || account.AvailableMicrocredits != wantAmount || entries != wantEntries {
				t.Fatalf("destination mismatch: %+v balance=%d entries=%d", saved, account.AvailableMicrocredits, entries)
			}
			var inspection struct {
				Status         string `json:"status"`
				SyncStatus     string `json:"sync_status"`
				Quota          string `json:"paid_quota"`
				Available      string `json:"available_paid_quota"`
				Held           string `json:"held_quota"`
				Transferred    string `json:"transferred_quota"`
				HoldEntries    int    `json:"hold_entries"`
				ReleaseEntries int    `json:"release_entries"`
				Upstream       string `json:"upstream_quota"`
				Hash           string `json:"snapshot_hash"`
				User           struct {
					Bonus string `json:"bonusQuota"`
				} `json:"user"`
				Operations []struct {
					Op    string `json:"op"`
					Quota int64  `json:"quota"`
				} `json:"operations"`
			}
			control("GET", "/__test/inspect?source_user_id="+sourceID+"&migration_id="+id, nil, &inspection)
			wantAvailable, wantTransferred, wantRelease := "0", "500001", 0
			wantUpstream := "900"
			if scenario == "reserve-timeout" {
				wantAvailable, wantUpstream = "1000", "1900"
			}
			if scenario == "refund-held" {
				wantAvailable, wantUpstream = "100000", "100900"
			}
			if wantEntries == 0 {
				wantAvailable, wantTransferred, wantRelease = "500001", "0", 1
				wantUpstream = "500901"
			}
			if inspection.Status != wantSource || inspection.SyncStatus != "succeeded" || inspection.Quota != "500001" || inspection.Available != wantAvailable || inspection.Held != "0" || inspection.Transferred != wantTransferred || inspection.HoldEntries != 1 || inspection.ReleaseEntries != wantRelease || inspection.Upstream != wantUpstream || inspection.User.Bonus != "900" {
				t.Fatalf("source accounting mismatch: %+v", inspection)
			}
			if wantEntries == 1 && inspection.Hash != saved.SnapshotHash {
				t.Fatal("cross-site snapshot mismatch")
			}
			if scenario == "cancel-release-timeout" && (len(inspection.Operations) != 2 || inspection.Operations[0].Op != "subtract" || inspection.Operations[0].Quota != 500001 || inspection.Operations[1].Op != "add" || inspection.Operations[1].Quota != 500001) {
				t.Fatal("release duplicated or lost upstream adjustment", inspection.Operations)
			}
			mu.Lock()
			reserveCalls := counts[path+"/reserve"]
			pendingFaults := len(faults)
			mu.Unlock()
			// When the gateway failed before reserve, several recovery requests may
			// observe signed 404 and race to reserve. The source hold must still be unique.
			validReserveCalls := reserveCalls == 1
			if scenario == "gateway-unavailable" {
				validReserveCalls = reserveCalls >= 1 && reserveCalls <= 6
			}
			if !validReserveCalls || pendingFaults != 0 {
				t.Fatal("unexpected reserve retry or untested fault", reserveCalls, pendingFaults)
			}
			t.Logf("%s: destination=%s source=%s ledger=%d microcredits=%d sourceHold=0 upstream=%s sync=succeeded", scenario, saved.Status, inspection.Status, entries, account.AvailableMicrocredits, inspection.Upstream)
		})
	}
}
