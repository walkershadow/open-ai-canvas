package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"mime/multipart"
	"strconv"
	"strings"

	"gorm.io/gorm"
	"yingce/backend/internal/assets"
	"yingce/backend/internal/externalapi"
	"yingce/backend/internal/model"
)

type ExternalVideoRequest struct {
	Fields map[string]json.RawMessage
	Files  []*multipart.FileHeader
}

type ExternalVideo struct {
	ID               string              `json:"id"`
	Object           string              `json:"object"`
	Model            string              `json:"model"`
	Status           string              `json:"status"`
	CreatedAt        int64               `json:"created_at"`
	Seconds          string              `json:"seconds"`
	Size             string              `json:"size"`
	CompletedAt      *int64              `json:"completed_at,omitempty"`
	ContentURL       string              `json:"content_url,omitempty"`
	SubmissionStatus string              `json:"submission_status,omitempty"`
	Error            *ExternalVideoError `json:"error,omitempty"`
	RequestID        string              `json:"-"`
}
type ExternalVideoError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}
type externalVideoSpec struct {
	Model   string `json:"model"`
	Seconds string `json:"seconds"`
	Size    string `json:"size"`
}

func (s *Service) CreateExternalVideo(ctx context.Context, p *ExternalAPIPrincipal, idem *string, req ExternalVideoRequest) (*ExternalVideo, error) {
	if err := externalapi.New(s.repo.WithContext(ctx)).RequireScope(p, "tasks:write"); err != nil {
		return nil, err
	}
	if err := externalapi.ValidateIdempotencyKey(idem, false); err != nil {
		return nil, err
	}
	normalized, err := s.normalizeExternalVideo(req)
	if err != nil {
		return nil, err
	}
	locked := false
	defer func() {
		if locked {
			s.storageMu.Unlock()
		}
	}()
	// Resource import has its own storage lock. Perform it only on first acceptance,
	// inside the public prepare callback, never on an idempotent replay.
	result, _, err := s.SubmitExternalTask(ctx, p, "video.create", idem, normalized.effective, "api", func() (*model.Task, *model.BillingOrder, int, error) {
		if err := ctx.Err(); err != nil {
			return nil, nil, 0, err
		}
		if err := s.RequireStorageWritable(p.UserID); err != nil {
			return nil, nil, 0, err
		}
		access, err := s.userGroupAccess(p.UserID)
		if err != nil {
			return nil, nil, 0, err
		}
		operation := stringValue(normalized.effective.Parameters["operation"])
		if _, err = s.resolveSystemChannelModelSelection(access, normalized.input, "canvas_video", operation); err != nil {
			return nil, nil, 0, err
		}
		input, err := s.externalVideoTaskInput(p.UserID, normalized)
		if err != nil {
			return nil, nil, 0, err
		}
		s.storageMu.Lock()
		locked = true
		prepared := &creationTaskPreparation{}
		task, err := s.CreateTask(p.UserID, CreateTaskRequest{Type: "canvas_video", Operation: operation, Prompt: normalized.effective.Prompt, Model: normalized.spec.Model, Input: input, creationPrepare: prepared, callerHoldsStorageMu: true})
		if err != nil {
			return nil, nil, 0, err
		}
		var resolved map[string]any
		if err = json.Unmarshal([]byte(task.InputJSON), &resolved); err != nil {
			return nil, nil, 0, err
		}
		if err = s.protectTaskSecrets(resolved); err != nil {
			return nil, nil, 0, err
		}
		encoded, err := json.Marshal(resolved)
		if err != nil {
			return nil, nil, 0, err
		}
		task.InputJSON = string(encoded)
		if prepared.Order != nil {
			task.BillingOrderID = prepared.Order.ID
		}
		policy, err := s.RuntimePolicy()
		if err != nil {
			return nil, nil, 0, err
		}
		usage, err := s.repo.UserStorageUsage(p.UserID)
		if err != nil {
			return nil, nil, 0, err
		}
		if err = validateTaskStorageQuotaWithPolicy(usage, int64(len(task.Prompt)+len(task.InputJSON)), policy.Resource); err != nil {
			return nil, nil, 0, err
		}
		return task, prepared.Order, policy.Task.ActiveTaskLimit, nil
	})
	if err != nil {
		return nil, err
	}
	// A write-only key can read the receipt of its own POST, but not arbitrary IDs.
	return s.externalVideo(p.UserID, result.TaskID)
}

func (s *Service) ExternalVideo(ctx context.Context, p *ExternalAPIPrincipal, id string) (*ExternalVideo, error) {
	if err := externalapi.New(s.repo.WithContext(ctx)).RequireScope(p, "tasks:read"); err != nil {
		return nil, err
	}
	return s.externalVideo(p.UserID, id)
}

func (s *Service) externalVideo(userID, id string) (*ExternalVideo, error) {
	receipt, err := s.repo.ExternalVideoRequestForTask(userID, id)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("video not found")
	}
	if err != nil {
		return nil, err
	}
	task, err := s.repo.TaskForUser(userID, id)
	if err != nil {
		return nil, err
	}
	var stored struct {
		Spec externalVideoSpec `json:"externalVideo"`
	}
	if err = json.Unmarshal([]byte(task.InputJSON), &stored); err != nil {
		return nil, err
	}
	out := &ExternalVideo{ID: id, Object: "video", Model: stored.Spec.Model, Seconds: stored.Spec.Seconds, Size: stored.Spec.Size, CreatedAt: task.CreatedAt.Unix(), Status: "queued", RequestID: receipt.ID}
	switch task.Status {
	case model.TaskStatusRunning:
		out.Status = "in_progress"
	case model.TaskStatusSucceeded:
		// Completion is public only once an owned video artifact exists.
		if _, err = s.externalVideoResource(userID, task); err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				out.Status = "in_progress"
				break
			}
			return nil, err
		}
		out.Status = "completed"
		if task.CompletedAt != nil {
			stamp := task.CompletedAt.Unix()
			out.CompletedAt = &stamp
		}
		out.ContentURL = "/v1/videos/" + id + "/content"
	case model.TaskStatusFailed, model.TaskStatusCancelled:
		out.Status = "failed"
		out.Error = &ExternalVideoError{Code: "generation_failed", Message: "Video generation failed"}
		if task.Status == model.TaskStatusCancelled {
			out.Error = &ExternalVideoError{Code: "generation_cancelled", Message: "Video generation cancelled"}
		}
	}
	if task.BillingOrderID != "" {
		order, err := s.repo.BillingOrder(task.BillingOrderID)
		if err != nil {
			return nil, err
		}
		if order.Status == model.BillingStatusUncertain && out.Status != "completed" {
			out.Status = "in_progress"
			out.SubmissionStatus = "uncertain"
			out.Error = nil
		}
	}
	return out, nil
}

func (s *Service) externalVideoResource(userID string, task *model.Task) (*model.Resource, error) {
	var result any
	if err := json.Unmarshal([]byte(task.ResultJSON), &result); err != nil {
		return nil, gorm.ErrRecordNotFound
	}
	for _, id := range externalResultResourceIDs(result) {
		resource, err := s.repo.ResourceForUser(userID, id)
		if errors.Is(err, gorm.ErrRecordNotFound) {
			continue
		}
		if err != nil {
			return nil, err
		}
		if resource.Status == model.ResourceStatusReady && resource.Kind == "video" {
			return resource, nil
		}
	}
	return nil, gorm.ErrRecordNotFound
}

func (s *Service) ExternalVideoContent(ctx context.Context, p *ExternalAPIPrincipal, id, rangeHeader string) (*ResourceDelivery, error) {
	video, err := s.ExternalVideo(ctx, p, id)
	if err != nil {
		return nil, err
	}
	if video.Status != "completed" {
		return nil, &AppError{Status: 409, Code: 409, Reason: "video_not_ready", Message: "video content is not ready"}
	}
	task, err := s.repo.TaskForUser(p.UserID, id)
	if err != nil {
		return nil, err
	}
	resource, err := s.externalVideoResource(p.UserID, task)
	if err != nil {
		return nil, err
	}
	return s.PrepareResourceDelivery(p.UserID, resource.ID, ResourceAccessOptions{Purpose: assets.PurposeDownload, Variant: assets.VariantOriginal}, rangeHeader)
}

func externalScalar(fields map[string]json.RawMessage, key string) (string, bool, error) {
	raw, ok := fields[key]
	if !ok {
		return "", false, nil
	}
	var value string
	if json.Unmarshal(raw, &value) == nil {
		if value == "" || strings.TrimSpace(value) != value {
			return "", true, BadAuthRequest(key + " is invalid")
		}
		return value, true, nil
	}
	var number json.Number
	if json.Unmarshal(raw, &number) == nil && string(raw) != "null" {
		return number.String(), true, nil
	}
	return "", true, BadAuthRequest(key + " is invalid")
}

func externalAlias(fields map[string]json.RawMessage, primary, alias, fallback string) (string, error) {
	value, ok, err := externalScalar(fields, primary)
	if ok || err != nil {
		return value, err
	}
	if alias != "" {
		value, ok, err = externalScalar(fields, alias)
		if ok || err != nil {
			return value, err
		}
	}
	return fallback, nil
}

func externalPixelSize(ratio, resolution string) string {
	if strings.Contains(ratio, "x") {
		return ratio
	}
	if resolution == "" {
		return ratio
	}
	short, _ := strconv.Atoi(strings.TrimSuffix(normalizeVideoResolution(resolution), "p"))
	var w, h int
	count, err := fmt.Sscanf(ratio, "%d:%d", &w, &h)
	if short <= 0 || short > 8192 || count != 2 || err != nil || w <= 0 || h <= 0 || w > 100 || h > 100 {
		return ratio
	}
	if w >= h {
		return fmt.Sprintf("%dx%d", short*w/h/2*2, short)
	}
	return fmt.Sprintf("%dx%d", short, short*h/w/2*2)
}
