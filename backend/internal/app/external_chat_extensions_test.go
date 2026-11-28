package app

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"yingce/backend/internal/model"
)

func TestExternalChatImagePersistenceOwnershipAndReplay(t *testing.T) {
	s, db, p := externalChatWorkerFixture(t)
	profile := DefaultModelCapabilityConfigForModel("chat-completion", "text-test")
	profile.Text.References.MaxImages = 2
	profile.Text.References.MaxImageBytes = 1 << 20
	raw, _ := json.Marshal(profile)
	if err := db.Model(&model.ChannelModel{}).Where("id = ?", "cm").Update("capability_config_json", string(raw)).Error; err != nil {
		t.Fatal(err)
	}
	var imageBytes bytes.Buffer
	if err := png.Encode(&imageBytes, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	url := "data:image/png;base64," + base64.StdEncoding.EncodeToString(imageBytes.Bytes())
	if err := db.Create(&model.User{ID: "other", Username: "other", Status: model.UserStatusActive, Role: model.UserRoleUser}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.Resource{ID: "foreign", UserID: "other", Kind: "image", Status: model.ResourceStatusReady, MimeType: "image/png", Size: 100}).Error; err != nil {
		t.Fatal(err)
	}
	request := func(url string) ExternalChatRequest {
		body, _ := json.Marshal(map[string]any{"model": "cm", "messages": []any{map[string]any{"role": "user", "content": []any{map[string]any{"type": "text", "text": "describe"}, map[string]any{"type": "image_url", "image_url": map[string]any{"url": url, "detail": "low"}}}}}, "max_tokens": 20})
		return chatRequest(string(body))
	}
	if _, _, _, err := s.CreateExternalChat(context.Background(), p, nil, request("resource:foreign")); err == nil {
		t.Fatal("foreign resource accepted")
	}
	if _, _, _, err := s.CreateExternalChat(context.Background(), p, nil, request("http://169.254.169.254/latest")); err == nil {
		t.Fatal("link-local resource accepted")
	}
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		err := externalChatMedia(body, func(kind string, media map[string]any) error {
			if kind != "image" || !strings.HasPrefix(stringField(media, "url"), "data:image/") || media["detail"] != "low" {
				t.Errorf("media %+v", media)
			}
			return nil
		})
		if err != nil {
			t.Error(err)
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"choices":[{"index":0,"message":{"role":"assistant","content":"pixels"},"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":4,"total_tokens":7}}`)
	}))
	defer server.Close()
	if err := db.Model(&model.ModelChannel{}).Where("id = ?", "channel").Updates(map[string]any{"base_url": server.URL + "/v1", "api_key": "mock"}).Error; err != nil {
		t.Fatal(err)
	}
	idem := "image-history"
	receipt, _, _, err := s.CreateExternalChat(context.Background(), p, &idem, request(url))
	if err != nil {
		t.Fatal(err)
	}
	task, _ := s.repo.Task(receipt.TaskID)
	if strings.Contains(task.InputJSON, "data:image") || !strings.Contains(task.InputJSON, "resource:") {
		t.Fatalf("unsafe persistence %s", task.InputJSON)
	}
	var before int64
	db.Model(&model.Resource{}).Count(&before)
	replay, _, _, err := s.CreateExternalChat(context.Background(), p, &idem, request(url))
	if err != nil || replay.TaskID != task.ID {
		t.Fatalf("replay %v", err)
	}
	var after int64
	db.Model(&model.Resource{}).Count(&after)
	if before != after {
		t.Fatal("replay imported resource twice")
	}
	if err = s.taskWorker().processNextTask(); err != nil {
		t.Fatal(err)
	}
	task, _ = s.repo.Task(task.ID)
	if task.Status != model.TaskStatusSucceeded || calls != 1 {
		t.Fatalf("task %+v calls %d", task, calls)
	}
}

func TestExternalChatThinkingAndWireConversion(t *testing.T) {
	for _, tc := range []struct{ wire, preset, field string }{
		{"chat-completion", "openai-gpt5", "reasoning_effort"},
		{"responses", "openai-gpt5", "reasoning"},
		{"claude-api", "claude-adaptive", "output_config"},
	} {
		profile := &ModelCapabilityConfig{Text: &TextCapabilityConfig{Thinking: mustThinkingPreset(t, tc.preset, tc.wire)}}
		input, err := externalChatThinking(map[string]any{"reasoning_effort": "high", "max_completion_tokens": 8192}, profile, tc.wire)
		if err != nil {
			t.Fatal(err)
		}
		body := map[string]any{}
		applyTextThinking(body, input, tc.wire)
		if body[tc.field] == nil {
			t.Fatalf("thinking %s %+v", tc.wire, body)
		}
	}
	if _, err := externalChatThinking(map[string]any{"reasoning_effort": "high"}, &ModelCapabilityConfig{Text: &TextCapabilityConfig{Thinking: &TextThinkingConfig{Mode: ThinkingModeNone}}}, "chat-completion"); err == nil {
		t.Fatal("unsupported thinking accepted")
	}
	profile := DefaultModelCapabilityConfigForModel("chat-completion", "test").Text
	req := chatRequest(`{"messages":[{"role":"developer","content":"Rules"},{"role":"user","content":"go"},{"role":"assistant","content":"Checking","tool_calls":[{"id":"c1","type":"function","function":{"name":"weather","arguments":"{}"},"thoughtSignature":"signature"}],"reasoning_blocks":[{"type":"thinking","thinking":"plan","signature":"signed"}]},{"role":"tool","tool_call_id":"c1","content":"sunny"}],"tools":[{"type":"function","function":{"name":"weather","parameters":{"type":"object"}}}],"tool_choice":{"type":"function","function":{"name":"weather"}},"response_format":{"type":"json_schema","json_schema":{"name":"answer","schema":{"type":"object"},"strict":true}}}`)
	body, _, _, _, err := normalizeExternalChat(req.Fields, profile)
	if err != nil {
		t.Fatal(err)
	}
	for _, wire := range []string{"responses", "claude-api", "gemini"} {
		out, err := externalChatProtocolBody(body, wire)
		if err != nil {
			t.Fatal(err)
		}
		raw, _ := json.Marshal(out)
		for _, want := range []string{"Rules", "weather", "sunny"} {
			if !strings.Contains(string(raw), want) {
				t.Fatalf("%s missing %s: %s", wire, want, raw)
			}
		}
		if wire == "claude-api" && (!strings.Contains(string(raw), "Checking") || !strings.Contains(string(raw), "signed")) {
			t.Fatalf("lost assistant blocks %s", raw)
		}
		if wire == "gemini" && !strings.Contains(string(raw), "signature") {
			t.Fatalf("lost thought signature %s", raw)
		}
	}
	for _, wire := range []string{"responses", "claude-api", "gemini"} {
		if _, err := decodeExternalChatProtocol([]byte(`{}`), wire); err == nil {
			t.Fatalf("accepted empty %s response", wire)
		}
	}
}

func TestExternalChatMediaAndThinkingBoundaries(t *testing.T) {
	images := map[string]any{"messages": []any{map[string]any{"role": "user", "content": []any{map[string]any{"type": "image_url", "image_url": map[string]any{"url": "resource:same", "detail": "low"}}, map[string]any{"type": "image_url", "image_url": map[string]any{"url": "resource:same", "detail": "high"}}}}}, "max_completion_tokens": 20}
	converted, e := externalChatProtocolBody(images, "responses")
	if e != nil {
		t.Fatal(e)
	}
	parts := interfaceSlice(interfaceSlice(converted["input"])[0].(map[string]any)["content"])
	if parts[0].(map[string]any)["detail"] != "low" || parts[1].(map[string]any)["detail"] != "high" {
		t.Fatalf("image detail order lost: %+v", parts)
	}
	profile := DefaultModelCapabilityConfigForModel("chat-completion", "test")
	profile.Text.References.MaxImages = 1
	profile.Text.References.MaxVideos = 1
	request := chatRequest(`{"messages":[{"role":"user","content":[{"type":"image_url","image_url":{"url":"resource:image","detail":"high"}},{"type":"video_url","video_url":{"url":"resource:video"}}]}]}`)
	body, _, _, _, err := normalizeExternalChat(request.Fields, profile.Text)
	if err != nil {
		t.Fatal(err)
	}
	if err = validateExternalChatWire(body, "openai-response", profile); err == nil {
		t.Fatal("Responses video silently converted")
	}
	_ = externalChatMedia(body, func(kind string, media map[string]any) error {
		if kind == "image" {
			delete(media, "detail")
		}
		return nil
	})
	if err = validateExternalChatWire(body, officialGeminiAgentInterface, profile); err != nil {
		t.Fatal(err)
	}
	_ = externalChatMedia(body, func(kind string, media map[string]any) error {
		if kind == "video" {
			media["mimeType"] = "video/mp4"
			media["name"] = "clip"
		}
		return nil
	})
	out, err := externalChatProtocolBody(body, "gemini")
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(out)
	if !strings.Contains(string(raw), "video/mp4") {
		t.Fatalf("missing video type: %s", raw)
	}
	profile.Text.Thinking = &TextThinkingConfig{Mode: ThinkingModeLevels, Levels: []string{ThinkingLevelHigh}, Switch: ThinkingSwitchConfig{Kind: ThinkingSwitchThinkingType}, Intensity: ThinkingIntensityConfig{Kind: ThinkingIntensityBudget, Budgets: map[string]int{ThinkingLevelHigh: 1024}}}
	if _, err = externalChatThinking(map[string]any{"reasoning_effort": "high", "max_completion_tokens": 20}, profile, "claude-api"); err == nil {
		t.Fatal("thinking enlarged requested output limit")
	}
	for _, tc := range []struct{ wire, raw string }{
		{"responses", `{"status":"completed","output":[{"type":"message","content":[{"type":"refusal","refusal":"no"}]}]}`},
		{"claude-api", `{"type":"message","content":[],"stop_reason":"refusal"}`},
		{"gemini", `{"promptFeedback":{"blockReason":"SAFETY"}}`},
	} {
		if _, err := decodeExternalChatProtocol([]byte(tc.raw), tc.wire); err != nil {
			t.Fatalf("refusal %s: %v", tc.wire, err)
		}
	}
	if _, err := decodeExternalChatProtocol([]byte(`{"candidates":[42]}`), "gemini"); err == nil {
		t.Fatal("invalid candidate accepted")
	}
}

func TestExternalChatMediaDownloadCancellation(t *testing.T) {
	t.Setenv("CANVAS_ALLOWED_PRIVATE_UPSTREAM_HOSTS", "127.0.0.1")
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { <-r.Context().Done() }))
	defer server.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancel()
	started := time.Now()
	if _, err := downloadRemoteResourceContext(ctx, server.URL, 1024); err == nil {
		t.Fatal("cancelled download succeeded")
	}
	if time.Since(started) > 3*time.Second {
		t.Fatal("download ignored context budget")
	}
}
