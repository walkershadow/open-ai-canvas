package app

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"strings"
)

// External conversations use the configured Chat Completions transport once,
// without the internal Agent loop's tool-choice fallback or tool execution.
func runExternalChatTask(ctx context.Context, input canvasGenerationInput) (map[string]any, error) {
	body, err := hydrateExternalChatMedia(input)
	if err != nil {
		return nil, err
	}
	wire := externalChatWire(input.Config.InterfaceType)
	if wire == "" {
		return nil, errors.New("external chat protocol changed")
	}
	body["model"] = input.Config.Model
	var result ExternalChatCompletion
	if wire != "chat-completion" {
		result, err = runExternalChatProtocol(ctx, input, body)
		if err != nil {
			return nil, err
		}
	} else {
		if _, explicit := body["reasoning_effort"]; explicit {
			thinking, err := externalChatThinking(body, input.Config.CapabilityConfig, wire)
			if err != nil {
				return nil, err
			}
			delete(body, "reasoning_effort")
			applyTextThinking(body, thinking, wire)
		}
		if input.StreamText {
			body["stream"] = true
			if err := ensureChatCompletionStreamUsage(body); err != nil {
				return nil, err
			}
			parser := newStreamingAgentParser("chat-completion", input.OnTextDelta)
			raw, mime, err := postStreamingBinary(ctx, input.Config, "/chat/completions", body, parser.consume)
			if err != nil {
				return nil, err
			}
			if strings.Contains(strings.ToLower(mime), "event-stream") {
				parser.flush()
				if parser.err != nil {
					return nil, parser.err
				}
				if !parser.terminal || parser.finishReason == "" {
					return nil, errors.New("chat stream ended without a completion reason")
				}
				if parser.chatMultipleChoices {
					return nil, errors.New("chat stream returned multiple choices")
				}
				text := parser.text.String()
				message := ExternalChatMessage{Role: "assistant", Content: &text, ReasoningContent: parser.reasoning.String()}
				if parser.refusal.Len() > 0 {
					refusal := parser.refusal.String()
					message.Refusal = &refusal
				}
				indices := make([]int, 0, len(parser.toolCalls))
				for i := range parser.toolCalls {
					indices = append(indices, i)
				}
				sort.Ints(indices)
				for _, i := range indices {
					call := parser.toolCalls[i]
					item := ExternalChatToolCall{ID: call.id, Type: "function"}
					item.Function.Name = call.name
					item.Function.Arguments = call.arguments
					message.ToolCalls = append(message.ToolCalls, item)
				}
				if text == "" {
					message.Content = nil
				}
				result.Choices = []ExternalChatChoice{{Index: 0, Message: message, FinishReason: parser.finishReason}}
				result.Usage = parser.usage
			} else if err = decodeExternalChatResponse(raw, &result); err != nil {
				return nil, err
			}
		} else {
			var raw json.RawMessage
			if err := postJSON(ctx, input.Config, "/chat/completions", body, &raw); err != nil {
				return nil, err
			}
			if err := decodeExternalChatResponse(raw, &result); err != nil {
				return nil, err
			}
		}
	}
	if len(result.Choices) != 1 || result.Choices[0].Index != 0 {
		return nil, errors.New("chat response requires exactly one choice")
	}
	choice := &result.Choices[0]
	switch choice.FinishReason {
	case "stop", "length", "tool_calls", "content_filter":
	default:
		return nil, errors.New("chat response missing supported finish_reason")
	}
	choice.Message.Role = "assistant"
	for _, call := range choice.Message.ToolCalls {
		if call.ID == "" || call.Type != "function" || !externalFunctionName.MatchString(call.Function.Name) {
			return nil, errors.New("invalid provider tool call")
		}
	}
	if choice.FinishReason == "tool_calls" && len(choice.Message.ToolCalls) == 0 {
		return nil, errors.New("tool completion missing calls")
	}
	result.Usage = externalChatUsage(result.Usage)
	// Never persist upstream identifiers or routing metadata in the public DTO.
	result.ID = ""
	result.Object = "chat.completion"
	result.Model = ""
	result.Created = 0
	text := ""
	if choice.Message.Content != nil {
		text = *choice.Message.Content
	}
	return map[string]any{"mode": "text", "text": text, "externalChatCompletion": result}, nil
}

func decodeExternalChatResponse(raw []byte, result *ExternalChatCompletion) error {
	var payload map[string]any
	if err := json.Unmarshal(raw, &payload); err != nil {
		return err
	}
	if err := validateTextPayload(payload); err != nil {
		return err
	}
	return json.Unmarshal(raw, result)
}

func externalChatUsage(source map[string]any) map[string]any {
	if source == nil {
		return nil
	}
	result := map[string]any{}
	for _, name := range []string{"prompt_tokens", "completion_tokens", "total_tokens"} {
		if value, ok := source[name].(float64); ok && value >= 0 && value == float64(int64(value)) {
			result[name] = value
		}
	}
	for _, name := range []string{"prompt_tokens_details", "completion_tokens_details"} {
		if detail, ok := source[name].(map[string]any); ok {
			out := map[string]any{}
			for _, key := range []string{"cached_tokens", "audio_tokens", "reasoning_tokens", "accepted_prediction_tokens", "rejected_prediction_tokens"} {
				if value, ok := detail[key].(float64); ok && value >= 0 && value == float64(int64(value)) {
					out[key] = value
				}
			}
			if len(out) > 0 {
				result[name] = out
			}
		}
	}
	if len(result) == 0 {
		return nil
	}
	return result
}
