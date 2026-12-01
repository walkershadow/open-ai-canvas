package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"yingce/backend/internal/database"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
	"yingce/backend/internal/service"
)

type externalMCPTestTransport struct{ token string }

func (t externalMCPTestTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	r = r.Clone(r.Context())
	r.Header.Set("Authorization", "Bearer "+t.token)
	return http.DefaultTransport.RoundTrip(r)
}

func TestExternalMCPStreamableSDKAndHTTPBoundaries(t *testing.T) {
	t.Setenv("REDIS_URL", "")
	t.Setenv("CANVAS_CORS_ORIGINS", "https://allowed.example")
	gin.SetMode(gin.TestMode)
	dir := t.TempDir()
	db, err := gorm.Open(sqlite.Open(filepath.Join(dir, "mcp.db")), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	if err = database.MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	profile, _ := json.Marshal(service.DefaultModelCapabilityConfigForModel("chat-completion", "text-test"))
	for _, row := range []any{
		&model.UserGroup{ID: "group", Code: model.DefaultUserGroupCode, Name: "default", RatioBasisPoints: 10000, PointsPerUSD: 100000000, PointsPerCNY: 100000000, AllChannels: true},
		&model.User{ID: "user", Username: "user", Status: model.UserStatusActive, Role: model.UserRoleUser},
		&model.CreditAccount{UserID: "user", AvailableMicrocredits: 1000},
		&model.ModelChannel{ID: "channel", Scope: model.ChannelScopeSystem, Enabled: true},
		&model.ChannelModel{ID: "cm", ChannelID: "channel", ModelKey: "text-test", Capability: "text", Protocol: model.ChannelInterfaceChatCompletion, CapabilityConfigJSON: string(profile), Enabled: true, PriceConfigured: true, BillingMode: "fixed_request"},
		&model.ChannelModelPriceTier{ID: "tier", ChannelModelID: "cm", SelectorJSON: "{}", SelectorKey: "{}", Enabled: true, PriceConfigured: true, BillingMode: "fixed_request", UnitPriceMicrocredits: 100},
	} {
		if err = db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	svc := service.New(repository.New(db), dir)
	t.Cleanup(func() { _ = svc.Close(); sqlDB, _ := db.DB(); _ = sqlDB.Close() })
	ctx := context.Background()
	key, err := svc.CreateExternalAPIKey(ctx, "user", service.CreateExternalAPIKeyRequest{Name: "sdk", Scopes: []string{"tasks:write", "tasks:read", "balance:read"}})
	if err != nil {
		t.Fatal(err)
	}
	router := gin.New()
	RegisterExternalMCPRoutes(router, svc)
	server := httptest.NewServer(router)
	defer server.Close()
	client := mcp.NewClient(&mcp.Implementation{Name: "external-test", Version: "1"}, nil)
	session, err := client.Connect(ctx, &mcp.StreamableClientTransport{Endpoint: server.URL + "/mcp", HTTPClient: &http.Client{Transport: externalMCPTestTransport{key.Secret}}, DisableStandaloneSSE: true, MaxRetries: -1}, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer session.Close()
	list, err := session.ListTools(ctx, nil)
	if err != nil || len(list.Tools) != 12 {
		t.Fatalf("tools %+v %v", list, err)
	}
	call := func(name string, args any) *mcp.CallToolResult {
		t.Helper()
		out, e := session.CallTool(ctx, &mcp.CallToolParams{Name: name, Arguments: args})
		if e != nil {
			t.Fatal(e)
		}
		return out
	}
	if out := call("get_balance", map[string]any{}); out.IsError {
		t.Fatalf("balance %+v", out)
	}
	args := map[string]any{"idempotency_key": "sdk-text", "request": map[string]any{"model": "text-test", "messages": []any{map[string]any{"role": "user", "content": "hello"}}, "extra": "ignored"}}
	out := call("generate_text", args)
	if out.IsError {
		t.Fatalf("generate %+v", out)
	}
	data, ok := out.StructuredContent.(map[string]any)
	if !ok {
		t.Fatalf("structured %+v", out)
	}
	id, _ := data["task_id"].(string)
	if id == "" {
		t.Fatalf("missing task ID %+v", data)
	}
	for _, name := range []string{"get_task", "get_result"} {
		if out := call(name, map[string]any{"task_id": id}); out.IsError {
			t.Fatalf("query %+v", out)
		}
	}
	if out := call("generate_text", args); out.IsError {
		t.Fatalf("replay %+v", out)
	}
	if out := call("generate_text", map[string]any{"idempotency_key": "sdk-text", "request": map[string]any{"model": "cm", "messages": []any{map[string]any{"role": "user", "content": "changed"}}}}); !out.IsError {
		t.Fatal("conflict accepted")
	}
	// Only synthesize delivery state here; worker settlement is covered by the public API tests.
	if err := db.Model(&model.Task{}).Where("id = ?", id).Updates(map[string]any{"status": model.TaskStatusSucceeded, "result_json": `{"externalChatCompletion":{"choices":[{"index":0,"message":{"role":"assistant","content":"saved answer"},"finish_reason":"stop"}]}}`}).Error; err != nil {
		t.Fatal(err)
	}
	result := call("get_result", map[string]any{"task_id": id})
	complete, ok := result.StructuredContent.(map[string]any)
	if result.IsError || !ok || complete["object"] != "chat.completion" || !strings.Contains(result.Content[0].(*mcp.TextContent).Text, "saved answer") {
		t.Fatalf("saved completion %+v", result)
	}
	for _, tc := range []struct {
		method, token, origin string
		status                int
	}{
		{"POST", "", "", 401}, {"POST", key.Secret, "https://evil.example", 403}, {"GET", key.Secret, "", 405}, {"DELETE", key.Secret, "", 405},
	} {
		req := httptest.NewRequest(tc.method, "/mcp", strings.NewReader(`{}`))
		if tc.token != "" {
			req.Header.Set("Authorization", "Bearer "+tc.token)
		}
		if tc.origin != "" {
			req.Header.Set("Origin", tc.origin)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != tc.status {
			t.Fatalf("%s %s: %d %s", tc.method, tc.origin, rec.Code, rec.Body.String())
		}
	}
	var orders int64
	for _, size := range []int{50 << 20, (50 << 20) + 1} {
		payload := `{"jsonrpc":"2.0","id":99,"method":"tools/list"}`
		req := httptest.NewRequest("POST", "/mcp", strings.NewReader(strings.Repeat(" ", size-len(payload))+payload))
		req.Header.Set("Authorization", "Bearer "+key.Secret)
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json, text/event-stream")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		want := http.StatusOK
		if size > 50<<20 {
			want = http.StatusRequestEntityTooLarge
		}
		if rec.Code != want {
			t.Fatalf("MCP body size=%d: status=%d want=%d", size, rec.Code, want)
		}
	}
	db.Model(&model.BillingOrder{}).Where("task_id = ?", id).Count(&orders)
	if orders != 1 {
		t.Fatalf("orders %d", orders)
	}
	if err = svc.RevokeExternalAPIKey(ctx, "user", key.Key.ID); err != nil {
		t.Fatal(err)
	}
	if out, e := session.CallTool(ctx, &mcp.CallToolParams{Name: "get_balance", Arguments: map[string]any{}}); e == nil && !out.IsError {
		t.Fatal("session retained revoked authority")
	}
}
