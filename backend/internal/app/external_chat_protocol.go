package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"yingce/backend/internal/model"
	"yingce/backend/internal/protocol"
)

func externalChatWire(id string) string {
	switch id {
	case string(model.ChannelInterfaceChatCompletion):
		return "chat-completion"
	case string(model.ChannelInterfaceOpenAIResponse):
		return "responses"
	case string(model.ChannelInterfaceClaudeAPI):
		return "claude-api"
	case officialGeminiAgentInterface:
		return "gemini"
	}
	return ""
}

func externalChatThinking(body map[string]any, profile *ModelCapabilityConfig, wire string) (canvasGenerationInput, error) {
	input := canvasGenerationInput{Config: providerConfig{CapabilityConfig: profile}, MaxOutputTokens: intValue(body["max_completion_tokens"])}
	if effort, ok := body["reasoning_effort"].(string); ok {
		level := effort
		if level == "none" {
			level = ThinkingLevelOff
		}
		if level == "xhigh" {
			level = ThinkingLevelMax
		}
		config := effectiveTextThinkingConfig(input, wire)
		if config == nil || config.Mode == ThinkingModeNone || !thinkingLevelsContain(config.Levels, level) {
			return input, BadAuthRequest("reasoning_effort is not supported by this model's thinking configuration")
		}
		if wire == "claude-api" && level != ThinkingLevelOff && config.Intensity.Kind == ThinkingIntensityBudget && thinkingBudgetFor(config, level, input.MaxOutputTokens) >= input.MaxOutputTokens {
			return input, BadAuthRequest("output token limit must exceed the configured thinking budget")
		}
		input.TextOptions.ThinkingLevel = level
	}
	return input, nil
}

func validateExternalChatWire(body map[string]any, id string, profile *ModelCapabilityConfig) error {
	wire := externalChatWire(id)
	if wire == "" {
		return BadAuthRequest("unsupported chat model protocol")
	}
	if _, err := externalChatThinking(body, profile, wire); err != nil {
		return err
	}
	if err := externalChatMedia(body, func(kind string, media map[string]any) error {
		if kind == "video" && wire != "chat-completion" && wire != "gemini" {
			return BadAuthRequest("video input requires a chat or Gemini video-capable model")
		}
		if detail := stringField(media, "detail"); (wire == "claude-api" || wire == "gemini") && detail != "" && detail != "auto" {
			return BadAuthRequest("image detail is unavailable for this protocol")
		}
		return nil
	}); err != nil {
		return err
	}
	unsupported := []string{}
	switch wire {
	case "responses":
		unsupported = []string{"stop", "seed", "presence_penalty", "frequency_penalty"}
	case "claude-api":
		unsupported = []string{"temperature", "top_p", "seed", "presence_penalty", "frequency_penalty"}
	case "gemini":
		if parallel, ok := body["parallel_tool_calls"].(bool); ok && !parallel {
			return BadAuthRequest("Gemini cannot enforce parallel_tool_calls=false")
		}
		for _, v := range interfaceSlice(body["tools"]) {
			fn, _ := v.(map[string]any)["function"].(map[string]any)
			if fn["strict"] == true {
				return BadAuthRequest("strict tools are unavailable for Gemini")
			}
		}
	}
	for _, name := range unsupported {
		if _, ok := body[name]; ok {
			return BadAuthRequest(name + " is unavailable for this protocol")
		}
	}
	return nil
}

// Reuse canonical conversation builders, but never the Agent loop or its retries.
func externalChatProtocolBody(body map[string]any, wire string) (map[string]any, error) {
	source := canonicalAgentRequest{ToolChoice: "auto", PassReasoning: true}
	for _, v := range interfaceSlice(body["messages"]) {
		message := cloneStringAnyMap(v.(map[string]any))
		if wire == "claude-api" && message["reasoning_blocks"] != nil {
			message["reasoning_wire"] = "claude-api"
		}
		if message["role"] == "developer" && wire != "responses" {
			message["role"] = "system"
		}
		if wire == "gemini" {
			for _, v := range interfaceSlice(message["content"]) {
				part := v.(map[string]any)
				if part["type"] == "video_url" {
					part["type"] = "file_url"
					part["file_url"] = part["video_url"]
					delete(part, "video_url")
				}
			}
		}
		source.Messages = append(source.Messages, message)
	}
	for _, v := range interfaceSlice(body["tools"]) {
		source.Tools = append(source.Tools, v.(map[string]any))
	}
	if choice, ok := body["tool_choice"]; ok {
		source.ToolChoice = choice
		if named, ok := choice.(map[string]any); ok {
			source.ToolChoice = map[string]any{"type": "function", "name": named["function"].(map[string]any)["name"]}
		}
	}
	var out map[string]any
	switch wire {
	case "responses":
		var err error
		out, err = canonicalAgentResponsesBody(&source)
		if err != nil {
			return nil, err
		}
		out["max_output_tokens"] = body["max_completion_tokens"]
		out["store"] = false
		details := []string{}
		_ = externalChatMedia(body, func(kind string, media map[string]any) error {
			if kind == "image" {
				details = append(details, stringField(media, "detail"))
			}
			return nil
		})
		imageIndex := 0
		for _, v := range interfaceSlice(out["input"]) {
			item, _ := v.(map[string]any)
			for _, v := range interfaceSlice(item["content"]) {
				part, _ := v.(map[string]any)
				if part["type"] == "input_image" {
					if imageIndex < len(details) && details[imageIndex] != "" {
						part["detail"] = details[imageIndex]
					}
					imageIndex++
				}
			}
		}
		for _, key := range []string{"temperature", "top_p", "parallel_tool_calls"} {
			if value, ok := body[key]; ok {
				out[key] = value
			}
		}
		if _, ok := body["parallel_tool_calls"]; !ok {
			delete(out, "parallel_tool_calls")
		}
	case "claude-api":
		out = claudeAgentBody(canonicalAgentChatBody(&source, true))
		index := 0
		for _, message := range source.Messages {
			if message["role"] == "system" {
				continue
			}
			if message["role"] == "assistant" && len(canonicalAgentToolCalls(message["tool_calls"])) > 0 {
				if text := canonicalAgentText(message["content"]); text != "" {
					converted := interfaceSlice(out["messages"])[index].(map[string]any)
					converted["content"] = append(interfaceSlice(converted["content"]), map[string]any{"type": "text", "text": text})
				}
			} else if message["role"] == "assistant" && len(interfaceSlice(message["reasoning_blocks"])) > 0 {
				converted := interfaceSlice(out["messages"])[index].(map[string]any)
				blocks := append([]any(nil), interfaceSlice(message["reasoning_blocks"])...)
				if text := canonicalAgentText(message["content"]); text != "" {
					blocks = append(blocks, map[string]any{"type": "text", "text": text})
				}
				converted["content"] = blocks
			}
			index++
		}
		out["max_tokens"] = body["max_completion_tokens"]
		if stop, ok := body["stop"]; ok {
			out["stop_sequences"] = stop
		}
		if len(source.Tools) == 0 {
			delete(out, "tool_choice")
		}
		if parallel, ok := body["parallel_tool_calls"]; ok && len(source.Tools) > 0 {
			out["tool_choice"].(map[string]any)["disable_parallel_tool_use"] = !parallel.(bool)
		}
		// The canonical converter predates strict tools; retain the declared value.
		for i, v := range interfaceSlice(out["tools"]) {
			if strict, ok := source.Tools[i]["function"].(map[string]any)["strict"]; ok {
				v.(map[string]any)["strict"] = strict
			}
		}
	case "gemini":
		out = canonicalAgentGeminiBody(&source)
		generation := map[string]any{"maxOutputTokens": body["max_completion_tokens"]}
		for from, to := range map[string]string{"temperature": "temperature", "top_p": "topP", "stop": "stopSequences", "seed": "seed", "presence_penalty": "presencePenalty", "frequency_penalty": "frequencyPenalty"} {
			if value, ok := body[from]; ok {
				generation[to] = value
			}
		}
		out["generationConfig"] = generation
		if source.ToolChoice == "none" && len(source.Tools) > 0 {
			out["toolConfig"] = map[string]any{"functionCallingConfig": map[string]any{"mode": "NONE"}}
		}
	default:
		return nil, errors.New("unsupported external chat wire")
	}
	if format, ok := body["response_format"].(map[string]any); ok && format["type"] != "text" {
		kind := stringField(format, "type")
		schema, _ := format["json_schema"].(map[string]any)
		switch wire {
		case "responses":
			f := cloneStringAnyMap(schema)
			f["type"] = kind
			out["text"] = map[string]any{"format": f}
		case "claude-api":
			definition := any(map[string]any{"type": "object"})
			if kind == "json_schema" {
				definition = schema["schema"]
			}
			out["output_config"] = map[string]any{"format": map[string]any{"type": "json_schema", "schema": definition}}
		case "gemini":
			generation := out["generationConfig"].(map[string]any)
			generation["responseMimeType"] = "application/json"
			if kind == "json_schema" {
				generation["responseJsonSchema"] = schema["schema"]
			}
		}
	}
	return out, nil
}

func runExternalChatProtocol(ctx context.Context, input canvasGenerationInput, body map[string]any) (ExternalChatCompletion, error) {
	wire := externalChatWire(input.Config.InterfaceType)
	out, err := externalChatProtocolBody(body, wire)
	if err != nil {
		return ExternalChatCompletion{}, err
	}
	thinking, err := externalChatThinking(body, input.Config.CapabilityConfig, wire)
	if err != nil {
		return ExternalChatCompletion{}, err
	}
	if wire != "gemini" {
		out["model"] = input.Config.Model
	}
	if _, explicit := body["reasoning_effort"]; explicit {
		applyTextThinking(out, thinking, wire)
	}
	var raw []byte
	if adapter, ok := agentProtocolAdapterForContext(ctx, input.Config.InterfaceType); ok {
		key := map[string]string{"responses": "responses", "claude-api": "claude", "gemini": "gemini"}[wire]
		spec, e := adapter.BuildAgent(ctx, protocol.AgentRequestContext{BaseURL: input.Config.BaseURL, Model: firstNonEmpty(stringField(out, "model"), input.Config.Model), Request: map[string]any{key: out}})
		if e != nil {
			return ExternalChatCompletion{}, e
		}
		raw, err = executeProtocolRequest(ctx, input.Config, spec)
	} else {
		path := map[string]string{"responses": "/responses", "claude-api": "/messages"}[wire]
		if path == "" {
			return ExternalChatCompletion{}, errors.New("text protocol adapter unavailable")
		}
		var value json.RawMessage
		err = postJSON(ctx, input.Config, path, out, &value)
		raw = value
	}
	if err != nil {
		return ExternalChatCompletion{}, err
	}
	return decodeExternalChatProtocol(raw, wire)
}

func decodeExternalChatProtocol(raw []byte, wire string) (ExternalChatCompletion, error) {
	var payload map[string]any
	if err := json.Unmarshal(raw, &payload); err != nil {
		return ExternalChatCompletion{}, err
	}
	if err := validateTextPayload(payload); err != nil {
		return ExternalChatCompletion{}, err
	}
	message := ExternalChatMessage{Role: "assistant"}
	text, finish := "", ""
	usage := map[string]any{}
	copyUsage := func(source map[string]any, from, to string) {
		if v, ok := source[from]; ok {
			usage[to] = v
		}
	}
	if wire == "gemini" {
		candidates := interfaceSlice(payload["candidates"])
		if feedback, ok := payload["promptFeedback"].(map[string]any); ok && len(candidates) == 0 && stringField(feedback, "blockReason") != "" {
			candidates = []any{map[string]any{"finishReason": "SAFETY"}}
		}
		if len(candidates) != 1 {
			return ExternalChatCompletion{}, errors.New("Gemini response requires one candidate")
		}
		candidate, ok := candidates[0].(map[string]any)
		if !ok {
			return ExternalChatCompletion{}, errors.New("invalid Gemini candidate")
		}
		switch stringField(candidate, "finishReason") {
		case "STOP":
			finish = "stop"
		case "MAX_TOKENS":
			finish = "length"
		case "SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT":
			finish = "content_filter"
		}
		content, _ := candidate["content"].(map[string]any)
		for i, v := range interfaceSlice(content["parts"]) {
			part, _ := v.(map[string]any)
			if part["thought"] == true {
				message.ReasoningContent += stringField(part, "text")
			} else {
				text += stringField(part, "text")
			}
			if fn, ok := part["functionCall"].(map[string]any); ok {
				args, _ := json.Marshal(fn["args"])
				call := ExternalChatToolCall{ID: firstNonEmpty(stringField(fn, "id"), fmt.Sprintf("call_%d", i)), Type: "function", ThoughtSignature: stringField(part, "thoughtSignature")}
				call.Function.Name = stringField(fn, "name")
				call.Function.Arguments = string(args)
				message.ToolCalls = append(message.ToolCalls, call)
			}
		}
		u, _ := payload["usageMetadata"].(map[string]any)
		copyUsage(u, "promptTokenCount", "prompt_tokens")
		copyUsage(u, "candidatesTokenCount", "completion_tokens")
		copyUsage(u, "totalTokenCount", "total_tokens")
		if thoughts, ok := u["thoughtsTokenCount"].(float64); ok {
			completion, _ := usage["completion_tokens"].(float64)
			usage["completion_tokens"] = completion + thoughts
			usage["completion_tokens_details"] = map[string]any{"reasoning_tokens": thoughts}
		}
	} else {
		parsed, err := parseAgentToolPayload(payload, wire)
		if wire == "claude-api" && payload["stop_reason"] == "refusal" && len(interfaceSlice(payload["content"])) == 0 {
			parsed = map[string]any{"text": "", "toolCalls": []any{}}
			err = nil
		}
		if err != nil {
			return ExternalChatCompletion{}, err
		}
		text = stringField(parsed, "text")
		message.ReasoningContent = stringField(parsed, "reasoning")
		calls, _ := json.Marshal(parsed["toolCalls"])
		if err = json.Unmarshal(calls, &message.ToolCalls); err != nil {
			return ExternalChatCompletion{}, err
		}
		u, _ := payload["usage"].(map[string]any)
		copyUsage(u, "input_tokens", "prompt_tokens")
		copyUsage(u, "output_tokens", "completion_tokens")
		copyUsage(u, "total_tokens", "total_tokens")
		if wire == "responses" {
			for _, v := range interfaceSlice(payload["output"]) {
				item, _ := v.(map[string]any)
				for _, v := range interfaceSlice(item["content"]) {
					part, _ := v.(map[string]any)
					if part["type"] == "refusal" {
						refusal := stringField(part, "refusal")
						message.Refusal = &refusal
					}
				}
			}
			switch stringField(payload, "status") {
			case "completed":
				finish = "stop"
			case "incomplete":
				details, _ := payload["incomplete_details"].(map[string]any)
				if details["reason"] == "max_output_tokens" {
					finish = "length"
				} else if details["reason"] == "content_filter" {
					finish = "content_filter"
				}
			}
			copyUsage(u, "input_tokens_details", "prompt_tokens_details")
			copyUsage(u, "output_tokens_details", "completion_tokens_details")
		} else {
			switch stringField(payload, "stop_reason") {
			case "end_turn", "stop_sequence":
				finish = "stop"
			case "max_tokens":
				finish = "length"
			case "tool_use":
				finish = "tool_calls"
			case "refusal":
				finish = "content_filter"
			}
			for _, v := range interfaceSlice(parsed["reasoningBlocks"]) {
				message.ReasoningBlocks = append(message.ReasoningBlocks, v.(map[string]any))
			}
			if input, ok := usage["prompt_tokens"].(float64); ok {
				cached, _ := u["cache_read_input_tokens"].(float64)
				created, _ := u["cache_creation_input_tokens"].(float64)
				usage["prompt_tokens"] = input + cached + created
				usage["prompt_tokens_details"] = map[string]any{"cached_tokens": cached}
			}
			if in, ok := usage["prompt_tokens"].(float64); ok {
				if out, ok := usage["completion_tokens"].(float64); ok {
					usage["total_tokens"] = in + out
				}
			}
		}
	}
	if finish == "" {
		return ExternalChatCompletion{}, errors.New("text response missing terminal reason")
	}
	if len(message.ToolCalls) > 0 && finish == "stop" {
		finish = "tool_calls"
	}
	if text != "" {
		message.Content = &text
	}
	return ExternalChatCompletion{Choices: []ExternalChatChoice{{Index: 0, Message: message, FinishReason: finish}}, Usage: usage}, nil
}
