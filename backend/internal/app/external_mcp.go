package app

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"gorm.io/gorm"
	"yingce/backend/internal/assets"
	"yingce/backend/internal/externalapi"
	"yingce/backend/internal/model"
)

type externalMCPSourceKey struct{}

func (s *Service) AuthenticateExternalAPI(ctx context.Context, header string) (*ExternalAPIPrincipal, error) {
	return externalapi.New(s.repo.WithContext(ctx)).Authenticate(header)
}

type ExternalMCPTask struct {
	ExternalRequestStatus
	Operation string `json:"operation"`
}

type ExternalMCPVideoResult struct {
	*ExternalVideo
	DownloadURL       string     `json:"download_url,omitempty"`
	DownloadExpiresAt *time.Time `json:"download_expires_at,omitempty"`
}

func (s *Service) externalMCPVideoResult(ctx context.Context, p *ExternalAPIPrincipal, id string) (*ExternalMCPVideoResult, error) {
	video, err := s.ExternalVideo(ctx, p, id)
	if err != nil {
		return nil, err
	}
	result := &ExternalMCPVideoResult{ExternalVideo: video}
	if video.Status != "completed" {
		return result, nil
	}
	task, err := s.repo.WithContext(ctx).TaskForUser(p.UserID, id)
	if err != nil {
		return nil, err
	}
	resource, err := s.externalVideoResource(p.UserID, task)
	if err != nil {
		return nil, err
	}
	// Reuse the existing expiring resource capability; never expose an upstream
	// URL or turn private storage into a permanently public object.
	expires := time.Now().UTC().Add(15 * time.Minute).Truncate(time.Second)
	result.DownloadURL, err = s.signedResourceAccessURL(resource, assets.VariantOriginal, expires, true)
	if err != nil {
		return nil, err
	}
	// The signed URL already has a query; use the existing download disposition
	// and private/no-store response policy rather than the inline media cache.
	result.DownloadURL += "&download=1"
	result.DownloadExpiresAt = &expires
	return result, nil
}

func (s *Service) externalMCPTask(ctx context.Context, p *ExternalAPIPrincipal, id string) (*ExternalMCPTask, error) {
	if err := externalapi.New(s.repo.WithContext(ctx)).RequireScope(p, "tasks:read"); err != nil {
		return nil, err
	}
	receipt, err := s.repo.WithContext(ctx).ExternalRequestForTask(p.UserID, id, "video.create", "image.create", "image.edit", "text.create")
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("task not found")
	}
	if err != nil {
		return nil, err
	}
	if receipt.APIKeyID != p.APIKeyID {
		return nil, NotFound("task not found")
	}
	task, err := s.repo.WithContext(ctx).TaskForUser(p.UserID, id)
	if err != nil {
		return nil, err
	}
	if err = s.repo.WithContext(ctx).AppendExternalRequestAudit(receipt, "recovered", ""); err != nil {
		return nil, err
	}
	code := ""
	if task.Status == model.TaskStatusFailed {
		code = "generation_failed"
	}
	if task.Status == model.TaskStatusCancelled {
		code = "generation_cancelled"
	}
	return &ExternalMCPTask{ExternalRequestStatus: ExternalRequestStatus{RequestID: receipt.ID, TaskID: task.ID, Status: task.Status, ErrorCode: code}, Operation: receipt.Operation}, nil
}

// MCP is a transport adapter over public services, not a second task or billing engine.
func (s *Service) CallExternalMCP(ctx context.Context, p *ExternalAPIPrincipal, name string, raw json.RawMessage) (any, error) {
	if externalMCPCommerceScope(name) != "" {
		return s.callExternalMCPCommerce(ctx, p, name, raw)
	}
	var args struct {
		Request        map[string]json.RawMessage `json:"request"`
		IdempotencyKey string                     `json:"idempotency_key"`
		TaskID         string                     `json:"task_id"`
		Operation      string                     `json:"operation"`
	}
	if len(raw) == 0 {
		raw = json.RawMessage(`{}`)
	}
	if json.Unmarshal(raw, &args) != nil || strings.TrimSpace(string(raw)) == "null" {
		return nil, BadAuthRequest("arguments must be an object")
	}
	ctx = context.WithValue(ctx, externalMCPSourceKey{}, true)
	switch name {
	case "generate_video", "generate_image", "generate_text":
		if err := externalapi.New(s.repo.WithContext(ctx)).RequireScope(p, "tasks:write"); err != nil {
			return nil, err
		}
		if err := externalapi.ValidateIdempotencyKey(&args.IdempotencyKey, true); err != nil {
			return nil, err
		}
		if args.Request == nil {
			return nil, BadAuthRequest("request is required")
		}
		allowed, err := s.AllowRequest(ctx, "external-mcp-generate:"+p.UserID, 60, time.Minute)
		if err != nil {
			return nil, err
		}
		if !allowed {
			return nil, RateLimited("generation rate limit reached")
		}
		switch name {
		case "generate_video":
			video, err := s.CreateExternalVideo(ctx, p, &args.IdempotencyKey, ExternalVideoRequest{Fields: args.Request})
			if err != nil {
				return nil, err
			}
			return map[string]any{"task_id": video.ID, "request_id": video.RequestID, "status": video.Status}, nil
		case "generate_image":
			receipt, _, err := s.CreateExternalImage(ctx, p, &args.IdempotencyKey, ExternalImageRequest{Fields: args.Request})
			return receipt, err
		default:
			receipt, _, _, err := s.CreateExternalChat(ctx, p, &args.IdempotencyKey, ExternalChatRequest{Fields: args.Request})
			return receipt, err
		}
	case "get_balance":
		return s.ExternalBalance(ctx, p)
	case "recover_request":
		if args.IdempotencyKey == "" {
			return nil, BadAuthRequest("idempotency_key is required")
		}
		return s.RecoverExternalRequest(ctx, p, args.Operation, args.IdempotencyKey)
	case "get_task", "get_result":
		if strings.TrimSpace(args.TaskID) == "" {
			return nil, BadAuthRequest("task_id is required")
		}
		task, err := s.externalMCPTask(ctx, p, args.TaskID)
		if err != nil {
			return nil, err
		}
		if name == "get_task" || task.Status != model.TaskStatusSucceeded {
			return task, nil
		}
		switch task.Operation {
		case "image.create", "image.edit":
			return s.ExternalImageResult(ctx, p, args.TaskID, "url")
		case "video.create":
			return s.externalMCPVideoResult(ctx, p, args.TaskID)
		case "text.create":
			state, err := s.ReadExternalChat(ctx, p, args.TaskID, true)
			if err != nil {
				return nil, err
			}
			return state.Completion, nil
		}
	}
	return nil, BadAuthRequest("unknown MCP tool")
}
