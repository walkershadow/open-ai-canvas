package app

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"yingce/backend/internal/model"
)

func chatRequest(body string) ExternalChatRequest {
	return ExternalChatRequest{Fields: externalVideoTestRequest(body).Fields}
}

func TestExternalChatTaskDispatchPreservesLiteralMessages(t *testing.T) {
	t.Setenv("CANVAS_ALLOWED_PRIVATE_UPSTREAM_HOSTS", "127.0.0.1")
	t.Setenv("REDIS_URL", "")
	s, db, _, _ := creationTestService(t)
	// Dispatch uses channel coordination and analytics, unlike admission-only fixtures.
	s = New(s.repo, s.dataDir)
	t.Cleanup(func() { _ = s.Close() })
	if err := db.AutoMigrate(&model.ExternalAPIKey{}, &model.ExternalRequest{}, &model.DailyGrantPolicy{}, &model.CreditGrant{}, &model.BillingFundingAllocation{}); err != nil {
		t.Fatal(err)
	}
	const message = "Explain @[tool:style:999:x:X] literally"
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		var body struct {
			Messages []struct {
				Content string `json:"content"`
			} `json:"messages"`
			MaxTokens int `json:"max_completion_tokens"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.Messages) != 1 || body.Messages[0].Content != message || body.MaxTokens != 20 {
			t.Errorf("unexpected request %+v: %v", body, err)
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"choices":[{"index":0,"message":{"role":"assistant","content":"Literal token"},"finish_reason":"stop"}],"usage":{"prompt_tokens":4,"completion_tokens":2,"total_tokens":6}}`)
	}))
	defer server.Close()
	if err := db.Model(&model.ModelChannel{}).Where("id = ?", "channel").Updates(map[string]any{"base_url": server.URL + "/v1", "api_key": "mock-key"}).Error; err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	key, err := s.CreateExternalAPIKey(ctx, "user", CreateExternalAPIKeyRequest{Name: "dispatch", Scopes: []string{"tasks:write"}})
	if err != nil {
		t.Fatal(err)
	}
	p, err := s.AuthorizeExternalAPI(ctx, "Bearer "+key.Secret, "tasks:write")
	if err != nil {
		t.Fatal(err)
	}
	receipt, _, _, err := s.CreateExternalChat(ctx, p, nil, chatRequest(`{"model":"cm","messages":[{"role":"user","content":"`+message+`"}],"max_tokens":20}`))
	if err != nil {
		t.Fatal(err)
	}
	task, err := s.repo.TaskForUser("user", receipt.TaskID)
	if err != nil {
		t.Fatal(err)
	}
	result, _, err := s.processTask(ctx, *task)
	if err != nil {
		t.Fatal(err)
	}
	if calls != 1 || result["text"] != "Literal token" {
		t.Fatalf("calls=%d result=%+v", calls, result)
	}
}

func TestExternalChatAdmissionReplayRecoveryAndIsolation(t *testing.T) {
	s, db, _, _ := creationTestService(t)
	if err := db.AutoMigrate(&model.ExternalAPIKey{}, &model.ExternalRequest{}, &model.DailyGrantPolicy{}, &model.CreditGrant{}, &model.BillingFundingAllocation{}); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	key, err := s.CreateExternalAPIKey(ctx, "user", CreateExternalAPIKeyRequest{Name: "chat", Scopes: []string{"tasks:read", "tasks:write"}})
	if err != nil {
		t.Fatal(err)
	}
	p, err := s.AuthorizeExternalAPI(ctx, "Bearer "+key.Secret, "tasks:write")
	if err != nil {
		t.Fatal(err)
	}
	req := chatRequest(`{"model":"text-test","messages":[{"role":"system","content":"Be concise"},{"role":"user","content":"Hello","ignored":"secret-marker"}],"max_tokens":20,"unknown":{"apiKey":"secret-marker"}}`)
	idem := "chat-test"
	receipt, stream, usage, err := s.CreateExternalChat(ctx, p, &idem, req)
	if err != nil {
		t.Fatal(err)
	}
	if stream || usage {
		t.Fatal("incorrect delivery defaults")
	}
	task, err := s.repo.TaskForUser("user", receipt.TaskID)
	if err != nil {
		t.Fatal(err)
	}
	if task.Type != "canvas_text" || task.BillingOrderID == "" || strings.Contains(task.InputJSON, "secret-marker") {
		t.Fatalf("task %+v", task)
	}
	req.Fields["model"] = json.RawMessage(`"cm"`)
	req.Fields["stream"] = json.RawMessage(`true`)
	req.Fields["stream_options"] = json.RawMessage(`{"include_usage":true}`)
	delete(req.Fields, "max_tokens")
	req.Fields["max_completion_tokens"] = json.RawMessage(`20`)
	replay, stream, usage, err := s.CreateExternalChat(ctx, p, &idem, req)
	if err != nil || replay.TaskID != task.ID || !stream || !usage {
		t.Fatalf("replay %+v %v", replay, err)
	}
	var tasks, orders int64
	db.Model(&model.Task{}).Where("type = ?", "canvas_text").Count(&tasks)
	db.Model(&model.BillingOrder{}).Where("task_id = ?", task.ID).Count(&orders)
	if tasks != 1 || orders != 1 {
		t.Fatalf("duplicate task/orders %d/%d", tasks, orders)
	}
	state, err := s.ReadExternalChat(ctx, p, task.ID, false)
	if err != nil || state.Completion != nil {
		t.Fatalf("pending %+v %v", state, err)
	}
	req.Fields["messages"] = json.RawMessage(`[{"role":"user","content":"Different"}]`)
	if _, _, _, err = s.CreateExternalChat(ctx, p, &idem, req); err == nil {
		t.Fatal("conflict accepted")
	}
	content := "Hello"
	complete := ExternalChatCompletion{Choices: []ExternalChatChoice{{Message: ExternalChatMessage{Role: "assistant", Content: &content}, FinishReason: "stop"}}, Usage: map[string]any{"prompt_tokens": float64(3), "completion_tokens": float64(1), "total_tokens": float64(4)}}
	result, _ := json.Marshal(map[string]any{"text": content, "externalChatCompletion": complete})
	if err = db.Model(&model.Task{}).Where("id = ?", task.ID).Updates(map[string]any{"status": model.TaskStatusSucceeded, "result_json": string(result)}).Error; err != nil {
		t.Fatal(err)
	}
	state, err = s.ReadExternalChat(ctx, p, task.ID, true)
	if err != nil || state.Completion == nil || state.Completion.Model != "cm" || state.Completion.ID != "chatcmpl-"+task.ID || state.Text != "Hello" {
		t.Fatalf("result %+v %v", state, err)
	}
	other, err := s.CreateExternalAPIKey(ctx, "user", CreateExternalAPIKeyRequest{Name: "other", Scopes: []string{"tasks:read"}})
	if err != nil {
		t.Fatal(err)
	}
	otherP, err := s.AuthorizeExternalAPI(ctx, "Bearer "+other.Secret, "tasks:read")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.ReadExternalChat(ctx, otherP, task.ID, true); err == nil {
		t.Fatal("different key received completion")
	}
	if _, err = s.CreateTask("user", CreateTaskRequest{Type: "canvas_text", Input: map[string]any{"externalChat": map[string]any{}}}); err == nil {
		t.Fatal("ordinary task bypass accepted")
	}
	if err = s.RevokeExternalAPIKey(ctx, "user", p.APIKeyID); err != nil {
		t.Fatal(err)
	}
	if _, err = s.ReadExternalChat(ctx, p, task.ID, false); err == nil {
		t.Fatal("revoked key received completion")
	}
}

func TestExternalChatMessageAndToolValidation(t *testing.T) {
	profile := DefaultModelCapabilityConfigForModel("chat-completion", "test").Text
	valid := `{"model":"cm","messages":[{"role":"user","content":[{"type":"text","text":"Find weather"}]},{"role":"assistant","content":null,"tool_calls":[{"id":"call-1","type":"function","function":{"name":"weather","arguments":"{\"city\":\"Paris\"}"}}]},{"role":"tool","tool_call_id":"call-1","content":"sunny"}],"tools":[{"type":"function","function":{"name":"weather","parameters":{"type":"object"},"strict":true}}],"tool_choice":{"type":"function","function":{"name":"weather"}},"response_format":{"type":"json_object"}}`
	body, _, _, _, err := normalizeExternalChat(chatRequest(valid).Fields, profile)
	if err != nil || body["tools"] == nil || body["response_format"] == nil {
		t.Fatalf("valid tool history %v", err)
	}
	for _, body := range []string{
		`{"messages":[{"role":"user","content":"x"}],"seed":9007199254740992}`,
		`{}`, `{"messages":[]}`, `{"messages":[{"role":"tool","content":"x","tool_call_id":"missing"}]}`,
		`{"messages":[{"role":"user","content":[{"type":"input_audio","input_audio":{"data":"bad","format":"wav"}}]}]}`,
		`{"messages":[{"role":"user","content":"x"}],"n":2}`, `{"messages":[{"role":"user","content":"x"}],"max_tokens":2,"max_completion_tokens":3}`,
		`{"messages":[{"role":"user","content":"x"}],"temperature":null}`, `{"messages":[{"role":"user","content":"x"}],"tool_choice":"required"}`,
		`{"messages":[{"role":"user","content":"x"}],"stream":"true"}`, `{"messages":[{"role":"user","content":"x"}],"tools":[{"type":"function","function":{"name":"bad.name"}}]}`,
	} {
		if _, _, _, _, err := normalizeExternalChat(chatRequest(body).Fields, profile); err == nil {
			t.Fatalf("accepted %s", body)
		}
	}
}
