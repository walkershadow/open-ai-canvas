package app

import (
	"encoding/json"
	"regexp"
	"strings"
	"unicode/utf8"
)

var externalFunctionName = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)

func normalizeExternalChat(fields map[string]json.RawMessage, profile *TextCapabilityConfig) (map[string]any, string, bool, bool, error) {
	bad := func(message string) (map[string]any, string, bool, bool, error) {
		return nil, "", false, false, BadAuthRequest(message)
	}
	var messages []map[string]any
	if json.Unmarshal(fields["messages"], &messages) != nil || len(messages) == 0 || len(messages) > 256 {
		return bad("messages must contain 1 to 256 messages")
	}
	normalized := make([]any, 0, len(messages))
	var prompt strings.Builder
	pending := map[string]bool{}
	imageCount, videoCount := 0, 0
	for _, message := range messages {
		role, _ := message["role"].(string)
		switch role {
		case "system", "developer", "user", "assistant", "tool":
		default:
			return bad("unsupported message role")
		}
		clean := map[string]any{"role": role}
		if len(pending) > 0 && role != "tool" {
			return bad("tool results must immediately follow assistant tool calls")
		}
		content := message["content"]
		if parts, ok := content.([]any); ok {
			var text strings.Builder
			cleanParts := []any{}
			hasMedia := false
			for _, part := range parts {
				item, ok := part.(map[string]any)
				if !ok {
					return bad("invalid content part")
				}
				if item["type"] == "image_url" || item["type"] == "video_url" {
					if role != "user" {
						return bad("media requires user role")
					}
					kind := item["type"].(string)
					media, ok := item[kind].(map[string]any)
					url, valid := media["url"].(string)
					if !ok || !valid || strings.TrimSpace(url) == "" {
						return bad("media URL is required")
					}
					clean := map[string]any{"url": url}
					if kind == "image_url" {
						imageCount++
						if detail, exists := media["detail"]; exists {
							if detail != "auto" && detail != "low" && detail != "high" {
								return bad("invalid image detail")
							}
							clean["detail"] = detail
						}
					} else {
						videoCount++
					}
					cleanParts = append(cleanParts, map[string]any{"type": kind, kind: clean})
					hasMedia = true
					continue
				}
				if item["type"] != "text" {
					return bad("unsupported content part")
				}
				value, ok := item["text"].(string)
				if !ok {
					return bad("invalid text content part")
				}
				text.WriteString(value)
				cleanParts = append(cleanParts, map[string]any{"type": "text", "text": value})
			}
			content = text.String()
			if hasMedia {
				content = cleanParts
				prompt.WriteString(text.String())
			}
		}
		if content != nil {
			value, ok := content.(string)
			if _, parts := content.([]any); !ok && !parts {
				return bad("content must be text")
			}
			clean["content"] = content
			prompt.WriteString(value)
			prompt.WriteByte('\n')
		} else if role != "assistant" {
			return bad("message content is required")
		} else {
			clean["content"] = nil
		}
		if name, ok := message["name"]; ok {
			str, ok := name.(string)
			if !ok || !externalFunctionName.MatchString(str) {
				return bad("invalid message name")
			}
			clean["name"] = str
		}
		if role == "assistant" {
			if raw, ok := message["reasoning_blocks"]; ok {
				blocks, ok := raw.([]any)
				if !ok || len(blocks) > 128 {
					return bad("invalid reasoning_blocks")
				}
				cleanBlocks := []any{}
				for _, raw := range blocks {
					block, ok := raw.(map[string]any)
					if !ok {
						return bad("invalid reasoning block")
					}
					next := map[string]any{"type": block["type"]}
					keys := []string{"thinking", "signature"}
					if block["type"] == "redacted_thinking" {
						keys = []string{"data"}
					} else if block["type"] != "thinking" {
						return bad("invalid reasoning block type")
					}
					for _, key := range keys {
						value, ok := block[key].(string)
						if !ok {
							return bad("invalid reasoning block field")
						}
						next[key] = value
					}
					cleanBlocks = append(cleanBlocks, next)
				}
				clean["reasoning_blocks"] = cleanBlocks
			}
			if reasoning, ok := message["reasoning_content"]; ok {
				value, ok := reasoning.(string)
				if !ok {
					return bad("invalid reasoning_content")
				}
				clean["reasoning_content"] = value
				prompt.WriteString(value)
			}
			if calls, exists := message["tool_calls"]; exists {
				raw, _ := json.Marshal(calls)
				var items []ExternalChatToolCall
				if json.Unmarshal(raw, &items) != nil || len(items) == 0 || len(items) > 128 {
					return bad("invalid tool_calls")
				}
				for _, call := range items {
					if call.ID == "" || call.Type != "function" || !externalFunctionName.MatchString(call.Function.Name) || !json.Valid([]byte(call.Function.Arguments)) || pending[call.ID] {
						return bad("invalid function tool call")
					}
					pending[call.ID] = true
				}
				clean["tool_calls"] = items
			}
			if content == nil && clean["tool_calls"] == nil {
				return bad("assistant requires content or tool_calls")
			}
		} else if message["tool_calls"] != nil {
			return bad("tool_calls require assistant role")
		}
		if role == "tool" {
			id, ok := message["tool_call_id"].(string)
			if !ok || !pending[id] {
				return bad("tool result must match a preceding tool call")
			}
			delete(pending, id)
			clean["tool_call_id"] = id
		}
		normalized = append(normalized, clean)
	}
	if len(pending) > 0 {
		return bad("tool call results are required before continuing the conversation")
	}
	if imageCount > min(16, profile.References.MaxImages) || videoCount > min(4, profile.References.MaxVideos) {
		return bad("media count exceeds model capability")
	}
	if profile.References.PromptMaxChars > 0 && utf8.RuneCountInString(prompt.String()) > profile.References.PromptMaxChars {
		return bad("messages exceed model prompt limit")
	}
	body := map[string]any{"messages": normalized}
	limit := min(4096, profile.MaxOutputTokens)
	if limit <= 0 {
		limit = 4096
	}
	explicit := 0
	for _, name := range []string{"max_completion_tokens", "max_tokens"} {
		if raw, ok := fields[name]; ok {
			var n int
			if json.Unmarshal(raw, &n) != nil || n <= 0 || n > 131072 || (profile.MaxOutputTokens > 0 && n > profile.MaxOutputTokens) {
				return bad("invalid output token limit")
			}
			if explicit != 0 && explicit != n {
				return bad("conflicting output token limits")
			}
			explicit = n
			limit = n
		}
	}
	body["max_completion_tokens"] = limit
	for _, name := range []string{"temperature", "top_p", "presence_penalty", "frequency_penalty"} {
		if raw, ok := fields[name]; ok {
			var v *float64
			if json.Unmarshal(raw, &v) != nil || v == nil {
				return bad("invalid " + name)
			}
			lo, hi := 0.0, 2.0
			if name == "top_p" {
				hi = 1
			}
			if strings.HasSuffix(name, "penalty") {
				lo, hi = -2, 2
			}
			if *v < lo || *v > hi {
				return bad(name + " out of range")
			}
			body[name] = *v
		}
	}
	if raw, ok := fields["seed"]; ok {
		var v *int64
		if json.Unmarshal(raw, &v) != nil || v == nil {
			return bad("invalid seed")
		}
		if *v < -9007199254740991 || *v > 9007199254740991 {
			return bad("seed exceeds the exact integer range")
		}
		body["seed"] = *v
	}
	if raw, ok := fields["n"]; ok {
		var n int
		if json.Unmarshal(raw, &n) != nil || n != 1 {
			return bad("only n=1 is supported")
		}
	}
	if raw, ok := fields["stop"]; ok && string(raw) != "null" {
		var value any
		if json.Unmarshal(raw, &value) != nil {
			return bad("invalid stop")
		}
		if str, ok := value.(string); ok {
			value = []any{str}
		}
		items, ok := value.([]any)
		if !ok || len(items) > 4 {
			return bad("stop must be text or up to four strings")
		}
		for _, item := range items {
			if _, ok := item.(string); !ok {
				return bad("invalid stop string")
			}
		}
		body["stop"] = items
	}
	if raw, ok := fields["tools"]; ok {
		var tools []map[string]any
		if json.Unmarshal(raw, &tools) != nil || len(tools) > 128 {
			return bad("invalid tools")
		}
		out := []any{}
		names := map[string]bool{}
		for _, tool := range tools {
			fn, ok := tool["function"].(map[string]any)
			name, _ := fn["name"].(string)
			if !ok || tool["type"] != "function" || !externalFunctionName.MatchString(name) || names[name] {
				return bad("invalid function tool definition")
			}
			names[name] = true
			clean := map[string]any{"name": name}
			for _, key := range []string{"description", "parameters", "strict"} {
				if value, ok := fn[key]; ok {
					switch key {
					case "description":
						if _, ok := value.(string); !ok {
							return bad("invalid tool description")
						}
					case "parameters":
						if _, ok := value.(map[string]any); !ok {
							return bad("invalid tool schema")
						}
					case "strict":
						if _, ok := value.(bool); !ok {
							return bad("invalid tool strict")
						}
					}
					clean[key] = value
				}
			}
			out = append(out, map[string]any{"type": "function", "function": clean})
		}
		body["tools"] = out
	}
	if raw, ok := fields["tool_choice"]; ok {
		var choice any
		if json.Unmarshal(raw, &choice) != nil {
			return bad("invalid tool_choice")
		}
		if str, ok := choice.(string); ok {
			if str != "auto" && str != "none" && str != "required" {
				return bad("invalid tool_choice")
			}
		} else {
			obj, ok := choice.(map[string]any)
			if !ok || obj["type"] != "function" {
				return bad("invalid tool_choice")
			}
			fn, ok := obj["function"].(map[string]any)
			name, _ := fn["name"].(string)
			if !ok || !externalFunctionName.MatchString(name) {
				return bad("invalid named tool choice")
			}
			choice = map[string]any{"type": "function", "function": map[string]any{"name": name}}
		}
		body["tool_choice"] = choice
	}
	if raw, ok := fields["parallel_tool_calls"]; ok {
		var value *bool
		if json.Unmarshal(raw, &value) != nil || value == nil {
			return bad("invalid parallel_tool_calls")
		}
		body["parallel_tool_calls"] = *value
	}
	if choice, ok := body["tool_choice"]; ok && choice != "none" {
		tools, _ := body["tools"].([]any)
		if len(tools) == 0 {
			return bad("tool_choice requires tools")
		}
		if obj, ok := choice.(map[string]any); ok {
			name := obj["function"].(map[string]any)["name"]
			found := false
			for _, tool := range tools {
				found = found || tool.(map[string]any)["function"].(map[string]any)["name"] == name
			}
			if !found {
				return bad("tool_choice names an undeclared tool")
			}
		}
	}
	// These fields change the meaning of a request; reject until explicitly
	// adapted instead of treating them as ignorable vendor extensions.
	if raw, ok := fields["response_format"]; ok {
		var format map[string]any
		if json.Unmarshal(raw, &format) != nil {
			return bad("invalid response_format")
		}
		kind, _ := format["type"].(string)
		clean := map[string]any{"type": kind}
		switch kind {
		case "text", "json_object":
		case "json_schema":
			schema, ok := format["json_schema"].(map[string]any)
			name, _ := schema["name"].(string)
			if !ok || !externalFunctionName.MatchString(name) {
				return bad("invalid JSON schema name")
			}
			definition, ok := schema["schema"].(map[string]any)
			if !ok {
				return bad("JSON schema is required")
			}
			next := map[string]any{"name": name, "schema": definition}
			if strict, ok := schema["strict"]; ok {
				if _, ok := strict.(bool); !ok {
					return bad("invalid JSON schema strict")
				}
				next["strict"] = strict
			}
			if description, ok := schema["description"]; ok {
				if _, ok := description.(string); !ok {
					return bad("invalid JSON schema description")
				}
				next["description"] = description
			}
			clean["json_schema"] = next
		default:
			return bad("unsupported response_format")
		}
		body["response_format"] = clean
	}
	if raw, ok := fields["reasoning_effort"]; ok && string(raw) != "null" {
		var effort string
		if json.Unmarshal(raw, &effort) != nil {
			return bad("invalid reasoning_effort")
		}
		switch effort {
		case "none", "minimal", "low", "medium", "high", "xhigh":
		default:
			return bad("invalid reasoning_effort")
		}
		body["reasoning_effort"] = effort
	}
	for _, name := range []string{"functions", "function_call", "modalities", "audio", "prediction"} {
		if raw, ok := fields[name]; ok && string(raw) != "null" {
			return bad(name + " is not supported by this endpoint")
		}
	}
	stream, includeUsage := false, false
	if raw, ok := fields["stream"]; ok {
		var value *bool
		if json.Unmarshal(raw, &value) != nil || value == nil {
			return bad("stream must be boolean")
		}
		stream = *value
	}
	if raw, ok := fields["stream_options"]; ok && string(raw) != "null" {
		var options map[string]json.RawMessage
		if json.Unmarshal(raw, &options) != nil {
			return bad("invalid stream_options")
		}
		if value, ok := options["include_usage"]; ok {
			var flag *bool
			if json.Unmarshal(value, &flag) != nil || flag == nil {
				return bad("include_usage must be boolean")
			}
			includeUsage = *flag
		}
	}
	// Only the trusted provider body is persisted and fingerprinted. Transport
	// flags do not cause another generation when a client changes delivery mode.
	preview := strings.TrimSpace(prompt.String())
	encoded, _ := json.Marshal(body)
	var estimate map[string]any
	_ = json.Unmarshal(encoded, &estimate)
	_ = externalChatMedia(estimate, func(_ string, media map[string]any) error { media["url"] = "media-reference"; return nil })
	encoded, _ = json.Marshal(estimate)
	if profile.ContextWindowTokens > 0 && estimatedTokens(encoded)+int64(limit) > int64(profile.ContextWindowTokens) {
		return bad("conversation and output limit exceed model context window")
	}
	if preview == "" {
		preview = "Chat completion"
	}
	return body, preview, stream, includeUsage, nil
}
