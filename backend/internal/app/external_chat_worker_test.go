package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"gorm.io/gorm"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

func externalChatWorkerFixture(t *testing.T) (*Service, *gorm.DB, *ExternalAPIPrincipal) {
	t.Helper()
	t.Setenv("CANVAS_ALLOWED_PRIVATE_UPSTREAM_HOSTS", "127.0.0.1")
	t.Setenv("REDIS_URL", "")
	base, db, _, _ := creationTestService(t)
	s := New(base.repo, base.dataDir)
	t.Cleanup(func() { _ = s.Close() })
	if err := db.AutoMigrate(&model.ExternalAPIKey{}, &model.ExternalRequest{}, &model.DailyGrantPolicy{}, &model.CreditGrant{}, &model.BillingFundingAllocation{}); err != nil {
		t.Fatal(err)
	}
	key, err := s.CreateExternalAPIKey(context.Background(), "user", CreateExternalAPIKeyRequest{Name: "worker", Scopes: []string{"tasks:read", "tasks:write"}})
	if err != nil {
		t.Fatal(err)
	}
	p, err := s.AuthorizeExternalAPI(context.Background(), "Bearer "+key.Secret, "tasks:write")
	if err != nil {
		t.Fatal(err)
	}
	for _, table := range []any{&model.ChannelModel{}, &model.ChannelModelPriceTier{}} {
		if err := db.Model(table).Where("1 = 1").Updates(map[string]any{"billing_mode": "token", "input_token_price_microcredits": 1000000, "output_token_price_microcredits": 2000000, "cached_token_price_microcredits": 500000}).Error; err != nil {
			t.Fatal(err)
		}
	}
	return s, db, p
}

func TestExternalChatWorkerSettlementRecoveryAndRefund(t *testing.T) {
	for _, tc := range []struct {
		name, body string
		status     int
		bill       model.BillingStatus
		task       model.TaskStatus
		actual     int64
	}{
		{"json", `{"choices":[{"index":0,"message":{"role":"assistant","content":"done"},"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":4,"total_tokens":7}}`, 200, model.BillingStatusSettled, model.TaskStatusSucceeded, 11},
		{"supplement", `{"choices":[{"index":0,"message":{"role":"assistant","content":"done"},"finish_reason":"stop"}],"usage":{"prompt_tokens":1000,"completion_tokens":4,"total_tokens":1004}}`, 200, model.BillingStatusSettled, model.TaskStatusSucceeded, 1008},
		{"cached", `{"choices":[{"index":0,"message":{"role":"assistant","content":"done"},"finish_reason":"stop"}],"usage":{"prompt_tokens":6,"completion_tokens":2,"total_tokens":8,"prompt_tokens_details":{"cached_tokens":2}}}`, 200, model.BillingStatusSettled, model.TaskStatusSucceeded, 9},
		{"stream", `data: {"choices":[{"index":0,"delta":{"content":"done"},"finish_reason":"stop"}]}

data: {"choices":[],"usage":{"prompt_tokens":3,"completion_tokens":4,"total_tokens":7}}

data: [DONE]

`, 200, model.BillingStatusSettled, model.TaskStatusSucceeded, 11},
		{"missing_usage", `{"choices":[{"index":0,"message":{"role":"assistant","content":"done"},"finish_reason":"stop"}]}`, 200, model.BillingStatusUncertain, model.TaskStatusSucceeded, 0},
		{"rejected", `{"error":{"message":"invalid input"}}`, 400, model.BillingStatusRefunded, model.TaskStatusFailed, 0},
		{"truncated", `data: {"choices":[{"index":0,"delta":{"content":"partial"}}]}

`, 200, model.BillingStatusUncertain, model.TaskStatusFailed, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s, db, p := externalChatWorkerFixture(t)
			calls := 0
			taskID := ""
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls++
				if strings.HasPrefix(tc.body, "data:") {
					w.Header().Set("Content-Type", "text/event-stream")
				} else {
					w.Header().Set("Content-Type", "application/json")
				}
				w.WriteHeader(tc.status)
				if tc.name == "stream" {
					frames := strings.SplitN(tc.body, "\n\n", 2)
					fmt.Fprint(w, frames[0]+"\n\n")
					w.(http.Flusher).Flush()
					deadline := time.Now().Add(10 * time.Second)
					for {
						state, e := s.ReadExternalChat(context.Background(), p, taskID, false)
						if e == nil && state.Text == "done" && state.Completion == nil {
							break
						}
						if time.Now().After(deadline) {
							t.Errorf("running delta not visible: %+v %v", state, e)
							break
						}
						time.Sleep(20 * time.Millisecond)
					}
					fmt.Fprint(w, frames[1])
					return
				}
				fmt.Fprint(w, tc.body)
			}))
			defer server.Close()
			if err := db.Model(&model.ModelChannel{}).Where("id = ?", "channel").Updates(map[string]any{"base_url": server.URL + "/v1", "api_key": "mock"}).Error; err != nil {
				t.Fatal(err)
			}
			idem := "worker-test"
			req := chatRequest(`{"model":"cm","messages":[{"role":"user","content":"hello"}],"max_tokens":20}`)
			receipt, _, _, err := s.CreateExternalChat(context.Background(), p, &idem, req)
			if err != nil {
				t.Fatal(err)
			}
			taskID = receipt.TaskID
			if err = s.taskWorker().processNextTask(); err != nil && tc.task != model.TaskStatusFailed && !(tc.name == "missing_usage" && errors.Is(err, repository.ErrBillingUsageUnavailable)) {
				t.Fatal(err)
			}
			if tc.task == model.TaskStatusFailed && err == nil {
				t.Fatal("worker failure not surfaced")
			}
			task, err := s.repo.Task(receipt.TaskID)
			if err != nil {
				t.Fatal(err)
			}
			order, err := s.repo.BillingOrder(task.BillingOrderID)
			if err != nil {
				t.Fatal(err)
			}
			if task.Status != tc.task || order.Status != tc.bill || order.ActualAmountMicrocredits != tc.actual {
				t.Fatalf("task=%s order=%+v", task.Status, order)
			}
			var account model.CreditAccount
			if err = db.Where("user_id = ?", "user").First(&account).Error; err != nil {
				t.Fatal(err)
			}
			reserved := int64(0)
			if tc.bill == model.BillingStatusUncertain {
				reserved = order.AmountMicrocredits
			}
			if account.AvailableMicrocredits != 10000-tc.actual-reserved || account.ReservedMicrocredits != reserved {
				t.Fatalf("balance %+v order %+v", account, order)
			}
			if tc.name == "stream" {
				deltas, e := s.repo.TaskTextDeltas("user", task.ID, 0, 1000)
				if e != nil || len(deltas) != 1 || deltas[0].Content != "done" {
					t.Fatalf("missing persisted delta: %+v %v", deltas, e)
				}
			}
			if tc.task == model.TaskStatusSucceeded {
				state, e := s.ReadExternalChat(context.Background(), p, task.ID, true)
				if e != nil || state.Completion == nil || state.Text != "done" {
					t.Fatalf("recovery %+v %v", state, e)
				}
			}
			var before int64
			db.Model(&model.CreditLedgerEntry{}).Where("billing_order_id = ?", order.ID).Count(&before)
			replay, _, _, err := s.CreateExternalChat(context.Background(), p, &idem, req)
			if err != nil || replay.TaskID != task.ID {
				t.Fatalf("replay %+v %v", replay, err)
			}
			if err = s.taskWorker().processNextTask(); err != nil {
				t.Fatal(err)
			}
			if tc.bill == model.BillingStatusSettled {
				if err = s.SettleBilling(order.ID, ""); err != nil {
					t.Fatal(err)
				}
			}
			var after int64
			db.Model(&model.CreditLedgerEntry{}).Where("billing_order_id = ?", order.ID).Count(&after)
			if calls != 1 || before != after {
				t.Fatalf("duplicate execution/ledger calls=%d ledger=%d/%d", calls, before, after)
			}
			if tc.name == "missing_usage" {
				if err = db.Model(&model.ApiCallLog{}).Where("billing_order_id = ?", order.ID).Updates(map[string]any{"usage_available": true, "input_tokens": 3, "output_tokens": 4}).Error; err != nil {
					t.Fatal(err)
				}
				if err = s.SettleBilling(order.ID, ""); err != nil {
					t.Fatal(err)
				}
				settled, _ := s.repo.BillingOrder(order.ID)
				if settled.Status != model.BillingStatusSettled || settled.ActualAmountMicrocredits != 11 {
					t.Fatalf("reconciliation %+v", settled)
				}
			}
		})
	}
}

func TestExternalChatOtherProtocolsThroughWorker(t *testing.T) {
	for _, tc := range []struct{ id, path, body string }{
		{"openai-response", "/v1/responses", `{"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"done"}]}],"usage":{"input_tokens":3,"output_tokens":4,"total_tokens":7}}`},
		{"claude-api", "/v1/messages", `{"type":"message","content":[{"type":"text","text":"done"}],"stop_reason":"end_turn","usage":{"input_tokens":3,"output_tokens":4}}`},
		{"gemini-generate-content", "/v1beta/models/text-test:generateContent", `{"candidates":[{"content":{"parts":[{"text":"done"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":3,"candidatesTokenCount":4,"totalTokenCount":7}}`},
	} {
		t.Run(tc.id, func(t *testing.T) {
			s, db, p := externalChatWorkerFixture(t)
			profile := DefaultModelCapabilityConfigForModel(tc.id, "text-test")
			raw, _ := json.Marshal(profile)
			if err := db.Model(&model.ChannelModel{}).Where("id = ?", "cm").Updates(map[string]any{"protocol": tc.id, "capability_config_json": string(raw)}).Error; err != nil {
				t.Fatal(err)
			}
			calls := 0
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls++
				if r.URL.Path != tc.path {
					t.Errorf("path %s", r.URL.Path)
				}
				var body map[string]any
				if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
					t.Error(err)
				}
				limit := intValue(body["max_output_tokens"])
				if tc.id == "claude-api" {
					limit = intValue(body["max_tokens"])
				}
				if tc.id == officialGeminiAgentInterface {
					generation, _ := body["generationConfig"].(map[string]any)
					limit = intValue(generation["maxOutputTokens"])
					if body["model"] != nil {
						t.Error("Gemini model must remain in URL path")
					}
				}
				if limit != 20 {
					t.Errorf("output limit %d body %+v", limit, body)
				}
				w.Header().Set("Content-Type", "application/json")
				fmt.Fprint(w, tc.body)
			}))
			defer server.Close()
			base := server.URL + "/v1"
			if tc.id == officialGeminiAgentInterface {
				base = server.URL
			}
			if err := db.Model(&model.ModelChannel{}).Where("id = ?", "channel").Updates(map[string]any{"base_url": base, "api_key": "mock"}).Error; err != nil {
				t.Fatal(err)
			}
			receipt, _, _, err := s.CreateExternalChat(context.Background(), p, nil, chatRequest(`{"model":"cm","messages":[{"role":"user","content":"hello"}],"max_tokens":20}`))
			if err != nil {
				t.Fatal(err)
			}
			if err = s.taskWorker().processNextTask(); err != nil {
				t.Fatal(err)
			}
			task, _ := s.repo.Task(receipt.TaskID)
			order, _ := s.repo.BillingOrder(task.BillingOrderID)
			if task.Status != model.TaskStatusSucceeded || order.Status != model.BillingStatusSettled || order.ActualAmountMicrocredits != 11 || calls != 1 {
				t.Fatalf("task=%+v order=%+v calls=%d", task, order, calls)
			}
			state, err := s.ReadExternalChat(context.Background(), p, task.ID, true)
			if err != nil || state.Text != "done" || state.Completion.Usage["total_tokens"] != float64(7) {
				t.Fatalf("state %+v %v", state, err)
			}
		})
	}
}
