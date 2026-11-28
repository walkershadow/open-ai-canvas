package app

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"gorm.io/gorm"
	"yingce/backend/internal/externalapi"
	"yingce/backend/internal/model"
)

type ExternalChatRequest struct{ Fields map[string]json.RawMessage }
type ExternalChatMessage struct {
	Role             string                 `json:"role"`
	Content          *string                `json:"content"`
	ToolCalls        []ExternalChatToolCall `json:"tool_calls,omitempty"`
	ReasoningContent string                 `json:"reasoning_content,omitempty"`
	Refusal          *string                `json:"refusal,omitempty"`
}
type ExternalChatToolCall struct {
	ID       string `json:"id"`
	Type     string `json:"type"`
	Function struct {
		Name      string `json:"name"`
		Arguments string `json:"arguments"`
	} `json:"function"`
}
type ExternalChatChoice struct {
	Index        int                 `json:"index"`
	Message      ExternalChatMessage `json:"message"`
	FinishReason string              `json:"finish_reason"`
}
type ExternalChatCompletion struct {
	ID      string               `json:"id"`
	Object  string               `json:"object"`
	Created int64                `json:"created"`
	Model   string               `json:"model"`
	Choices []ExternalChatChoice `json:"choices"`
	Usage   map[string]any       `json:"usage,omitempty"`
}
type ExternalChatState struct {
	ID         string
	Model      string
	Created    int64
	Text       string
	Completion *ExternalChatCompletion
}

func (s *Service) CreateExternalChat(ctx context.Context, p *ExternalAPIPrincipal, idem *string, req ExternalChatRequest) (*ExternalRequestStatus, bool, bool, error) {
	if err := externalapi.New(s.repo.WithContext(ctx)).RequireScope(p, "tasks:write"); err != nil {
		return nil, false, false, err
	}
	if err := externalapi.ValidateIdempotencyKey(idem, false); err != nil {
		return nil, false, false, err
	}
	var modelID string
	if json.Unmarshal(req.Fields["model"], &modelID) != nil || strings.TrimSpace(modelID) == "" {
		return nil, false, false, BadAuthRequest("model is required")
	}
	cm, err := s.repo.ChannelModel(modelID)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, false, false, BadAuthRequest("unknown model ID")
	}
	if err != nil {
		return nil, false, false, err
	}
	if cm.Capability != "text" || cm.Protocol != model.ChannelInterfaceChatCompletion {
		return nil, false, false, BadAuthRequest("this endpoint requires a Chat Completions text model")
	}
	profile, err := normalizedChannelModelCapability(cm, s.protocolRegistry())
	if err != nil {
		return nil, false, false, err
	}
	if profile == nil || profile.Text == nil {
		return nil, false, false, BadAuthRequest("text model capability is missing")
	}
	body, prompt, stream, includeUsage, err := normalizeExternalChat(req.Fields, profile.Text)
	if err != nil {
		return nil, false, false, err
	}
	limit := body["max_completion_tokens"]
	upstreamStream := profile.Text.Streaming == nil || *profile.Text.Streaming
	input := map[string]any{"mode": "text", "prompt": prompt, "config": map[string]any{"channelId": cm.ChannelID, "model": cm.ModelKey}, "externalChat": body, "externalChatModel": modelID, "maxOutputTokens": limit, "textOptions": map[string]any{"stream": upstreamStream, "maxOutputTokens": limit}}
	receipt, err := s.submitExternalGeneration(ctx, p, "text.create", idem, ExternalEffectiveInput{Model: modelID, Parameters: body}, func() (CreateTaskRequest, error) {
		if err := s.RequireStorageWritable(p.UserID); err != nil {
			return CreateTaskRequest{}, err
		}
		return CreateTaskRequest{Type: "canvas_text", Operation: "text_generate", Prompt: prompt, Model: modelID, Input: input, externalChatPrepared: true}, nil
	})
	return receipt, stream, includeUsage, err
}

// ReadExternalChat revalidates key ownership on every polling iteration. The
// worker and billing lifecycle never inherit the delivery connection context.
func (s *Service) ReadExternalChat(ctx context.Context, p *ExternalAPIPrincipal, id string, recovery bool) (*ExternalChatState, error) {
	scope := "tasks:write"
	if recovery {
		scope = "tasks:read"
	}
	if err := externalapi.New(s.repo.WithContext(ctx)).RequireScope(p, scope); err != nil {
		return nil, err
	}
	receipt, err := s.repo.WithContext(ctx).ExternalRequestForTask(p.UserID, id, "text.create")
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("chat request not found")
	}
	if err != nil {
		return nil, err
	}
	if receipt.APIKeyID != p.APIKeyID {
		return nil, NotFound("chat request not found")
	}
	if recovery {
		if err = s.repo.WithContext(ctx).AppendExternalRequestAudit(receipt, "recovered", ""); err != nil {
			return nil, err
		}
	}
	task, err := s.repo.WithContext(ctx).TaskForUser(p.UserID, id)
	if err != nil {
		return nil, err
	}
	var input struct {
		Model string `json:"externalChatModel"`
	}
	if err = json.Unmarshal([]byte(task.InputJSON), &input); err != nil {
		return nil, err
	}
	state := &ExternalChatState{ID: "chatcmpl-" + id, Model: input.Model, Created: task.CreatedAt.Unix(), Text: task.TextDraft}
	if task.Status == model.TaskStatusSucceeded {
		var result struct {
			Chat *ExternalChatCompletion `json:"externalChatCompletion"`
		}
		if err = json.Unmarshal([]byte(task.ResultJSON), &result); err != nil {
			return nil, err
		}
		if result.Chat == nil || len(result.Chat.Choices) != 1 {
			return nil, &AppError{Status: 502, Code: 502, Message: "Chat result unavailable"}
		}
		result.Chat.ID = state.ID
		result.Chat.Object = "chat.completion"
		result.Chat.Model = state.Model
		result.Chat.Created = state.Created
		state.Completion = result.Chat
		state.Text = ""
		if text := result.Chat.Choices[0].Message.Content; text != nil {
			state.Text = *text
		}
	} else if task.Status == model.TaskStatusFailed || task.Status == model.TaskStatusCancelled {
		if task.BillingOrderID != "" {
			order, e := s.repo.WithContext(ctx).BillingOrder(task.BillingOrderID)
			if e != nil {
				return nil, e
			}
			if order.Status == model.BillingStatusUncertain {
				return state, nil
			}
		}
		return nil, &AppError{Status: 502, Code: 502, Message: "Chat generation failed"}
	}
	return state, nil
}
