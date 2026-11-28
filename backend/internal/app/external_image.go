package app

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"mime/multipart"
	"strconv"
	"strings"
	"time"

	"gorm.io/gorm"
	"yingce/backend/internal/assets"
	"yingce/backend/internal/externalapi"
	"yingce/backend/internal/model"
	"yingce/backend/internal/storage"
)

type ExternalImageRequest struct {
	Fields map[string]json.RawMessage
	Edit   bool
	Images []*multipart.FileHeader
	Mask   *multipart.FileHeader
}
type ExternalImageData struct {
	URL     string `json:"url,omitempty"`
	B64JSON string `json:"b64_json,omitempty"`
}
type ExternalImages struct {
	Created int64               `json:"created"`
	Data    []ExternalImageData `json:"data"`
}

func (s *Service) CreateExternalImage(ctx context.Context, p *ExternalAPIPrincipal, idem *string, req ExternalImageRequest) (*ExternalRequestStatus, string, error) {
	if err := externalapi.New(s.repo.WithContext(ctx)).RequireScope(p, "tasks:write"); err != nil {
		return nil, "", err
	}
	if err := externalapi.ValidateIdempotencyKey(idem, false); err != nil {
		return nil, "", err
	}
	format, err := externalAlias(req.Fields, "response_format", "", "url")
	if err != nil {
		return nil, "", err
	}
	if format != "url" && format != "b64_json" {
		return nil, "", BadAuthRequest("response_format must be url or b64_json")
	}
	var modelID, prompt string
	if json.Unmarshal(req.Fields["model"], &modelID) != nil || json.Unmarshal(req.Fields["prompt"], &prompt) != nil || strings.TrimSpace(modelID) == "" || strings.TrimSpace(prompt) == "" {
		return nil, "", BadAuthRequest("model and prompt are required")
	}
	cm, err := s.repo.ChannelModel(modelID)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, "", BadAuthRequest("unknown model ID")
	}
	if err != nil {
		return nil, "", err
	}
	profile, err := normalizedChannelModelCapability(cm, s.protocolRegistry())
	if err != nil {
		return nil, "", err
	}
	if cm.Capability != "image" || profile == nil || profile.Image == nil {
		return nil, "", BadAuthRequest("model must support image generation")
	}
	operation, taskOperation := "image.create", "text_to_image"
	var references []externalImageReference
	if req.Edit {
		operation, taskOperation = "image.edit", "image_to_image"
		references, err = normalizeExternalImageReferences(ctx, req, profile.Image)
		if err != nil {
			return nil, "", err
		}
	} else if len(req.Images) > 0 || req.Mask != nil {
		return nil, "", BadAuthRequest("references require the image edits endpoint")
	}
	count := 1
	if raw, ok := req.Fields["n"]; ok {
		if string(raw) == "null" || json.Unmarshal(raw, &count) != nil || count < 1 || count > 10 {
			return nil, "", BadAuthRequest("n must be an integer from 1 to 10")
		}
	}
	if count > max(1, profile.Image.MaxOutputs) {
		return nil, "", BadAuthRequest("n exceeds model output limit")
	}
	values := map[string]any{}
	// Only declared image parameters cross the boundary; credentials, channels,
	// callback URLs and arbitrary client fields never enter the task input.
	for _, parameter := range profile.Image.Parameters {
		if !parameter.IsEnabled() {
			continue
		}
		name := parameter.Name
		wire := name
		switch name {
		case "count":
			values[name] = count
			continue
		case "transparentBackground":
			wire = "background"
		case "imageResolution":
			wire = "resolution"
		case "outputFormat":
			wire = "output_format"
		case "outputCompression":
			wire = "output_compression"
		}
		raw, ok := req.Fields[wire]
		if !ok {
			continue
		}
		var value any
		if json.Unmarshal(raw, &value) != nil {
			return nil, "", BadAuthRequest("invalid image parameter")
		}
		if name == "transparentBackground" {
			switch value {
			case "transparent":
				value = true
			case "opaque", "auto":
				value = false
			default:
				return nil, "", BadAuthRequest("invalid background")
			}
		}
		values[name] = value
	}
	values, err = resolveImageParameterValues(profile.Image.Parameters, values)
	if err != nil {
		return nil, "", err
	}
	input := map[string]any{"mode": "image", "prompt": strings.TrimSpace(prompt), "config": map[string]any{"channelId": cm.ChannelID, "model": cm.ModelKey, "count": strconv.Itoa(count), "imageParameters": values}, "externalImageCount": count}
	effective := ExternalEffectiveInput{Model: modelID, Prompt: strings.TrimSpace(prompt), Parameters: map[string]any{"operation": taskOperation, "n": count, "imageParameters": values}}
	if req.Edit {
		effective.Parameters["mask"] = req.Mask != nil
		for _, ref := range references {
			effective.References = append(effective.References, ExternalInputReference{SHA256: ref.hash})
		}
	}
	receipt, err := s.submitExternalGeneration(ctx, p, operation, idem, effective, func() (CreateTaskRequest, error) {
		if err := s.RequireStorageWritable(p.UserID); err != nil {
			return CreateTaskRequest{}, err
		}
		if req.Edit {
			// Admit the actual reference counts before importing files. Resource
			// identities are filled by the existing upload path before CreateTask.
			imageInputs := []any{}
			for _, ref := range references {
				metadata := map[string]any{"width": ref.width, "height": ref.height, "bytes": ref.file.Size}
				if ref.mask {
					input["mask"] = metadata
				} else {
					imageInputs = append(imageInputs, metadata)
				}
			}
			input["referenceImages"] = imageInputs
			access, err := s.userGroupAccess(p.UserID)
			if err != nil {
				return CreateTaskRequest{}, err
			}
			if _, err = s.resolveSystemChannelModelSelection(access, input, "canvas_image", taskOperation); err != nil {
				return CreateTaskRequest{}, err
			}
			if err = s.importExternalImageReferences(ctx, p.UserID, input, references); err != nil {
				return CreateTaskRequest{}, err
			}
		}
		return CreateTaskRequest{Type: "canvas_image", Operation: taskOperation, Prompt: effective.Prompt, Model: modelID, Input: input}, nil
	})
	return receipt, format, err
}

// A synchronous response waits on durable work, never on a second upstream call.
// Its cancellation affects only delivery; the worker owns settlement/refunds.
func (s *Service) WaitExternalImages(ctx context.Context, p *ExternalAPIPrincipal, taskID, format string) (*ExternalImages, error) {
	return s.externalImages(ctx, p, taskID, format, "tasks:write", true)
}

// ExternalImageResult is a nonblocking recovery read of the same key's task.
func (s *Service) ExternalImageResult(ctx context.Context, p *ExternalAPIPrincipal, taskID, format string) (*ExternalImages, error) {
	return s.externalImages(ctx, p, taskID, format, "tasks:read", false)
}

func (s *Service) externalImages(ctx context.Context, p *ExternalAPIPrincipal, taskID, format, scope string, wait bool) (*ExternalImages, error) {
	if format != "url" && format != "b64_json" {
		return nil, BadAuthRequest("invalid response_format")
	}
	ticker := time.NewTicker(500 * time.Millisecond)
	defer ticker.Stop()
	for {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if err := externalapi.New(s.repo.WithContext(ctx)).RequireScope(p, scope); err != nil {
			return nil, err
		}
		receipt, err := s.repo.WithContext(ctx).ExternalRequestForTask(p.UserID, taskID, "image.create", "image.edit")
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, NotFound("image request not found")
		}
		if err != nil {
			return nil, err
		}
		if receipt.APIKeyID != p.APIKeyID {
			return nil, NotFound("image request not found")
		}
		if !wait {
			if err := s.repo.WithContext(ctx).AppendExternalRequestAudit(receipt, "recovered", ""); err != nil {
				return nil, err
			}
		}
		task, err := s.repo.WithContext(ctx).TaskForUser(p.UserID, taskID)
		if err != nil {
			return nil, err
		}
		uncertain := false
		if task.BillingOrderID != "" {
			order, e := s.repo.WithContext(ctx).BillingOrder(task.BillingOrderID)
			if e != nil {
				return nil, e
			}
			uncertain = order.Status == model.BillingStatusUncertain
		}
		if !uncertain && (task.Status == model.TaskStatusFailed || task.Status == model.TaskStatusCancelled) {
			return nil, &AppError{Status: 502, Code: 502, Reason: "image_generation_failed", Message: "Image generation failed"}
		}
		if task.Status == model.TaskStatusSucceeded {
			images, e := s.externalImageResources(ctx, p.UserID, task)
			if e != nil {
				return nil, e
			}
			if len(images) > 0 {
				return s.deliverExternalImages(ctx, task, images, format)
			}
		}
		if !wait {
			return nil, &AppError{Status: 409, Code: 409, Reason: "image_not_ready", Message: "Image result is not ready; retry later"}
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-ticker.C:
		}
	}
}

func (s *Service) externalImageResources(ctx context.Context, userID string, task *model.Task) ([]*model.Resource, error) {
	var spec struct {
		Count int `json:"externalImageCount"`
	}
	if err := json.Unmarshal([]byte(task.InputJSON), &spec); err != nil {
		return nil, err
	}
	var result any
	if json.Unmarshal([]byte(task.ResultJSON), &result) != nil {
		return nil, nil
	}
	seen := map[string]bool{}
	images := []*model.Resource{}
	for _, id := range externalResultResourceIDs(result) {
		if seen[id] {
			continue
		}
		seen[id] = true
		resource, err := s.repo.WithContext(ctx).ResourceForUser(userID, id)
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		if resource.Status != model.ResourceStatusReady || resource.Kind != "image" || !strings.HasPrefix(resource.MimeType, "image/") {
			return nil, nil
		}
		images = append(images, resource)
	}
	if spec.Count < 1 || len(images) != spec.Count {
		return nil, nil
	}
	return images, nil
}

func (s *Service) deliverExternalImages(ctx context.Context, task *model.Task, images []*model.Resource, format string) (*ExternalImages, error) {
	out := &ExternalImages{Created: task.CreatedAt.Unix(), Data: make([]ExternalImageData, 0, len(images))}
	remaining := int64(32 << 20)
	for _, resource := range images {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		item := ExternalImageData{}
		if format == "url" {
			access, err := s.resolveResourceAccess(resource, ResourceAccessOptions{Purpose: assets.PurposeCopy, Variant: assets.VariantOriginal})
			if err != nil {
				return nil, err
			}
			item.URL = access.URL
		} else {
			data, err := s.readExternalImage(ctx, resource, remaining)
			if err != nil {
				return nil, err
			}
			remaining -= int64(len(data))
			item.B64JSON = base64.StdEncoding.EncodeToString(data)
		}
		out.Data = append(out.Data, item)
	}
	return out, nil
}

func (s *Service) readExternalImage(ctx context.Context, resource *model.Resource, limit int64) ([]byte, error) {
	if resource.Size > limit {
		return nil, BadAuthRequest("b64_json response exceeds 32 MiB; retry with url")
	}
	var body io.ReadCloser
	if resource.Provider == "local" {
		stream, err := s.openResourceRange(resource.UserID, resource, "")
		if err != nil {
			return nil, err
		}
		body = stream.Body
	} else {
		setting, err := s.ossSettingForResource(resource.UserID, resource)
		if err != nil {
			return nil, err
		}
		if setting.AccessKeyID == "" || setting.AccessKeySecret == "" {
			return nil, errors.New("storage credentials unavailable")
		}
		setting.Provider = firstNonEmpty(resource.Provider, setting.Provider)
		setting.Endpoint = firstNonEmpty(resource.Endpoint, setting.Endpoint)
		setting.Bucket = firstNonEmpty(resource.Bucket, setting.Bucket)
		stream, err := storage.GetOriginObjectRangeContext(ctx, s.storageSettingWithRuntimePolicy(setting), resource.ObjectKey, "")
		if err != nil {
			return nil, err
		}
		body = stream.Body
	}
	defer body.Close()
	stop := context.AfterFunc(ctx, func() { _ = body.Close() })
	defer stop()
	data, err := io.ReadAll(io.LimitReader(body, limit+1))
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, BadAuthRequest("b64_json response exceeds 32 MiB; retry with url")
	}
	if len(data) == 0 {
		return nil, errors.New("empty stored image")
	}
	return data, nil
}
