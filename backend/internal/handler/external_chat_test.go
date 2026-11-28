package handler

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"yingce/backend/internal/database"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
	"yingce/backend/internal/service"
)

func TestExternalChatHTTPJSONStreamRecoveryAndTimeout(t *testing.T) {
	t.Setenv("REDIS_URL", "")
	gin.SetMode(gin.TestMode)
	dir := t.TempDir()
	db, err := gorm.Open(sqlite.Open(filepath.Join(dir, "chat.db")), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	if err = database.MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	profile := service.DefaultModelCapabilityConfigForModel("chat-completion", "text-test")
	encoded, _ := json.Marshal(profile)
	for _, row := range []any{
		&model.UserGroup{ID: "default-group", Code: model.DefaultUserGroupCode, Name: "default", RatioBasisPoints: 10000, PointsPerUSD: 100000000, PointsPerCNY: 100000000, AllChannels: true},
		&model.User{ID: "user", Username: "user", Role: model.UserRoleUser, Status: model.UserStatusActive},
		&model.ModelChannel{ID: "channel", Scope: model.ChannelScopeSystem, Enabled: true, Name: "test"},
		&model.ChannelModel{ID: "cm", ChannelID: "channel", ModelKey: "text-test", Capability: "text", Protocol: model.ChannelInterfaceChatCompletion, CapabilityConfigJSON: string(encoded), Enabled: true, PriceConfigured: true, BillingMode: "fixed_request"},
		&model.ChannelModelPriceTier{ID: "tier", ChannelModelID: "cm", SelectorJSON: "{}", SelectorKey: "{}", BillingMode: "fixed_request", UnitPriceMicrocredits: 100, Enabled: true, PriceConfigured: true},
		&model.CreditAccount{UserID: "user", AvailableMicrocredits: 1000},
	} {
		if err = db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	svc := service.New(repository.New(db), dir) // No worker; never calls a generation provider.
	t.Cleanup(func() { svc.Close(); sqlDB, _ := db.DB(); _ = sqlDB.Close() })
	key, err := svc.CreateExternalAPIKey(context.Background(), "user", service.CreateExternalAPIKeyRequest{Name: "chat", Scopes: []string{"tasks:write", "tasks:read"}})
	if err != nil {
		t.Fatal(err)
	}
	p, err := svc.AuthorizeExternalAPI(context.Background(), "Bearer "+key.Secret, "tasks:write")
	if err != nil {
		t.Fatal(err)
	}
	body := `{"model":"cm","messages":[{"role":"user","content":"Hello"}]}`
	var fields map[string]json.RawMessage
	_ = json.Unmarshal([]byte(body), &fields)
	idem := "chat-http"
	receipt, _, _, err := svc.CreateExternalChat(context.Background(), p, &idem, service.ExternalChatRequest{Fields: fields})
	if err != nil {
		t.Fatal(err)
	}
	router := gin.New()
	router.POST("/v1/chat/completions", RequireExternalAPI(svc, "tasks:write"), externalChatSubmission(svc, 2*time.Second, 10*time.Second))
	RegisterExternalChatRoutes(router.Group("/api/v1"), svc)
	RegisterExternalChatRoutes(router.Group("/api/openai/v1"), svc)
	send := func(method, path, body, token string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Idempotency-Key", idem)
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		out := httptest.NewRecorder()
		router.ServeHTTP(out, req)
		return out
	}
	if out := send("POST", "/v1/chat/completions", body, ""); out.Code != 401 {
		t.Fatalf("anonymous %d", out.Code)
	}
	if out := send("POST", "/v1/chat/completions", `{} {}`, key.Secret); out.Code != 400 {
		t.Fatalf("invalid JSON %d", out.Code)
	}
	out := send("POST", "/v1/chat/completions", body, key.Secret)
	if out.Code != 504 || !strings.Contains(out.Body.String(), "chat_wait_timeout") || out.Header().Get("X-Task-ID") != receipt.TaskID {
		t.Fatalf("timeout %d %s", out.Code, out.Body.String())
	}
	task, err := repository.New(db).TaskForUser("user", receipt.TaskID)
	if err != nil || task.Status != model.TaskStatusQueued {
		t.Fatalf("timeout cancelled task %+v %v", task, err)
	}
	if out := send("GET", "/api/v1/chat/requests/"+task.ID, "", key.Secret); out.Code != 409 {
		t.Fatalf("pending query %d", out.Code)
	}
	if err = db.Model(&model.Task{}).Where("id = ?", task.ID).Updates(map[string]any{"status": model.TaskStatusRunning, "text_draft": "Hel"}).Error; err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() {
		time.Sleep(750 * time.Millisecond)
		done <- db.Model(&model.Task{}).Where("id = ?", task.ID).Updates(map[string]any{"status": model.TaskStatusSucceeded, "result_json": `{"text":"Hello","externalChatCompletion":{"choices":[{"index":0,"message":{"role":"assistant","content":"Hello","tool_calls":[{"id":"call-1","type":"function","function":{"name":"weather","arguments":"{}"}}]},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":3,"completion_tokens":2,"total_tokens":5}}}`}).Error
	}()
	streamBody := `{"model":"cm","messages":[{"role":"user","content":"Hello"}],"stream":true,"stream_options":{"include_usage":true}}`
	out = send("POST", "/v1/chat/completions", streamBody, key.Secret)
	if err = <-done; err != nil {
		t.Fatal(err)
	}
	stream := out.Body.String()
	for _, want := range []string{`"object":"chat.completion.chunk"`, `"content":"Hel"`, `"content":"lo"`, `"finish_reason":"tool_calls"`, `"tool_calls"`, `"total_tokens":5`, `"choices":[]`, `data: [DONE]`} {
		if !strings.Contains(stream, want) {
			t.Fatalf("missing %s in %s", want, stream)
		}
	}
	if out.Code != 200 || out.Header().Get("X-Accel-Buffering") != "no" {
		t.Fatalf("stream headers %d %v", out.Code, out.Header())
	}
	for _, path := range []string{"/v1/chat/completions", "/api/v1/chat/completions", "/api/openai/v1/chat/completions"} {
		out = send("POST", path, body, key.Secret)
		if out.Code != 200 || !strings.Contains(out.Body.String(), `"object":"chat.completion"`) || !strings.Contains(out.Body.String(), `"model":"cm"`) {
			t.Fatalf("JSON replay %s %d %s", path, out.Code, out.Body.String())
		}
	}
	if out = send("GET", "/api/v1/chat/requests/"+task.ID, "", key.Secret); out.Code != 200 {
		t.Fatalf("recovery %d", out.Code)
	}
	if out = send("POST", "/v1/chat/completions", `{"model":"cm","messages":[{"role":"user","content":"Changed"}]}`, key.Secret); out.Code != 409 {
		t.Fatalf("conflict %d", out.Code)
	}
	var count int64
	db.Model(&model.Task{}).Where("type = ?", "canvas_text").Count(&count)
	if count != 1 {
		t.Fatalf("duplicate task %d", count)
	}
	for _, path := range []string{"/api/v1/chat/completions", "/api/openai/v1/chat/completions"} {
		if !storageReadOnlyExempt("POST", path) {
			t.Fatalf("cookie guard %s", path)
		}
	}
}
