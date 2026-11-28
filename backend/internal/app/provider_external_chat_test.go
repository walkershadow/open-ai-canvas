package app

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestExternalChatProviderPreservesToolsUsageAndDoesNotRetry(t *testing.T) {
	t.Setenv("CANVAS_ALLOWED_PRIVATE_UPSTREAM_HOSTS", "127.0.0.1")
	for _, stream := range []bool{false, true} {
		t.Run(fmt.Sprint(stream), func(t *testing.T) {
			calls := 0
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls++
				if r.URL.Path != "/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer mock-key" {
					t.Errorf("unexpected transport %s", r.URL.Path)
				}
				var body map[string]any
				if json.NewDecoder(r.Body).Decode(&body) != nil || body["model"] != "provider-model" || body["max_completion_tokens"] != float64(32) {
					t.Errorf("request %#v", body)
				}
				if stream {
					w.Header().Set("Content-Type", "text/event-stream")
					for _, payload := range []string{
						`{"choices":[{"index":0,"delta":{"content":"Hello","tool_calls":[{"index":0,"id":"call-1","type":"function","function":{"name":"weather","arguments":"{\"city\":"}}]}}]}`,
						`{"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\"Paris\"}"}}]},"finish_reason":"tool_calls"}]}`,
						`{"choices":[],"usage":{"prompt_tokens":3,"completion_tokens":4,"total_tokens":7}}`,
					} {
						fmt.Fprintf(w, "data: %s\n\n", payload)
					}
					fmt.Fprint(w, "data: [DONE]\n\n")
				} else {
					w.Header().Set("Content-Type", "application/json")
					fmt.Fprint(w, `{"id":"secret-upstream-id","model":"private-model","choices":[{"index":0,"message":{"role":"assistant","content":"Hello","tool_calls":[{"id":"call-1","type":"function","function":{"name":"weather","arguments":"{\"city\":\"Paris\"}"}}]},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":3,"completion_tokens":4,"total_tokens":7,"secret":"hidden"}}`)
				}
			}))
			defer server.Close()
			deltas := ""
			input := canvasGenerationInput{Mode: "text", Config: providerConfig{InterfaceType: "chat-completion", Model: "provider-model", BaseURL: server.URL + "/v1", APIKey: "mock-key"}, ExternalChat: map[string]any{"messages": []any{map[string]any{"role": "user", "content": "hi"}}, "max_completion_tokens": 32}, StreamText: stream, OnTextDelta: func(v string) { deltas += v }}
			result, err := runExternalChatTask(context.Background(), input)
			if err != nil {
				t.Fatal(err)
			}
			encoded, _ := json.Marshal(result)
			if calls != 1 || strings.Contains(string(encoded), "secret") || strings.Contains(string(encoded), "private-model") {
				t.Fatalf("result %s calls=%d", encoded, calls)
			}
			chat := result["externalChatCompletion"].(ExternalChatCompletion)
			if chat.Choices[0].FinishReason != "tool_calls" || len(chat.Choices[0].Message.ToolCalls) != 1 || chat.Usage["total_tokens"] != float64(7) {
				t.Fatalf("completion %+v", chat)
			}
			if stream && deltas != "Hello" {
				t.Fatalf("deltas %q", deltas)
			}
		})
	}
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		http.Error(w, `{"error":{"message":"tool_choice unsupported"}}`, 400)
	}))
	defer server.Close()
	_, err := runExternalChatTask(context.Background(), canvasGenerationInput{Config: providerConfig{InterfaceType: "chat-completion", BaseURL: server.URL + "/v1"}, ExternalChat: map[string]any{"tool_choice": "required"}})
	if err == nil || calls != 1 {
		t.Fatalf("failed request retried %d %v", calls, err)
	}
}

func TestExternalChatProviderRejectsTruncationAndPreservesRefusal(t *testing.T) {
	t.Setenv("CANVAS_ALLOWED_PRIVATE_UPSTREAM_HOSTS", "127.0.0.1")
	for _, tc := range []struct {
		name, frames string
		failure      bool
	}{
		{"truncated", `data: {"choices":[{"index":0,"delta":{"content":"partial"}}]}` + "\n\n", true},
		{"multiple", `data: {"choices":[{"index":1,"delta":{"content":"wrong choice"},"finish_reason":"stop"}]}` + "\n\ndata: [DONE]\n\n", true},
		{"refusal", `data: {"choices":[{"index":0,"delta":{"refusal":"Cannot help"},"finish_reason":"content_filter"}]}` + "\n\ndata: [DONE]\n\n", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "text/event-stream")
				fmt.Fprint(w, tc.frames)
			}))
			defer server.Close()
			result, err := runExternalChatTask(context.Background(), canvasGenerationInput{Config: providerConfig{InterfaceType: "chat-completion", BaseURL: server.URL + "/v1"}, ExternalChat: map[string]any{}, StreamText: true})
			if tc.failure {
				if err == nil {
					t.Fatal("invalid stream accepted")
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			chat := result["externalChatCompletion"].(ExternalChatCompletion)
			if chat.Choices[0].Message.Refusal == nil || *chat.Choices[0].Message.Refusal != "Cannot help" {
				t.Fatalf("refusal %+v", chat)
			}
		})
	}
}
