package app

import (
	"context"
	"encoding/json"
	"strings"

	"yingce/backend/internal/model"
)

// Only media fields are visited: a literal URL or resource token in text/tool
// arguments is never fetched or replaced.
func externalChatMedia(body map[string]any, visit func(string, map[string]any) error) error {
	for _, value := range interfaceSlice(body["messages"]) {
		message, _ := value.(map[string]any)
		for _, value := range interfaceSlice(message["content"]) {
			part, _ := value.(map[string]any)
			kind := stringField(part, "type")
			if kind != "image_url" && kind != "video_url" {
				continue
			}
			media, _ := part[kind].(map[string]any)
			if err := visit(strings.TrimSuffix(kind, "_url"), media); err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *Service) importExternalChatMedia(ctx context.Context, userID string, input map[string]any, body map[string]any, profile *TextCapabilityConfig) error {
	return externalChatMedia(body, func(kind string, media map[string]any) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		url := stringField(media, "url")
		limit := profile.References.MaxImageBytes
		key := "referenceImages"
		if kind == "video" {
			limit = profile.References.MaxVideoBytes
			key = "referenceVideos"
		}
		var resource *model.Resource
		var err error
		if strings.HasPrefix(url, "resource:") {
			resource, err = s.repo.ResourceForUser(userID, strings.TrimPrefix(url, "resource:"))
		} else if strings.HasPrefix(url, "data:image/") {
			var data []byte
			_, data, err = s.decodeDataURL(url)
			if err == nil && limit > 0 && int64(len(data)) > limit {
				return BadAuthRequest("media exceeds model size limit")
			}
			if err == nil {
				resource, err = s.storeFetchedResource(userID, nil, nil, "chat-reference", data, 0, 0, 0)
			}
		} else {
			policy, e := s.RuntimePolicy()
			if e != nil {
				return e
			}
			maxBytes := megabytes(policy.Resource.ResourceUploadMB)
			if limit > 0 {
				maxBytes = min(maxBytes, limit)
			}
			payload, e := downloadRemoteResourceContext(ctx, url, maxBytes)
			if e != nil {
				return BadAuthRequest("media could not be downloaded within the request budget")
			}
			resource, err = s.storeFetchedResource(userID, nil, nil, payload.fileName, payload.data, 0, 0, 0)
		}
		if err != nil {
			return BadAuthRequest("media could not be imported or accessed")
		}
		if resource.UserID != userID || resource.Status != model.ResourceStatusReady || resource.Kind != kind || (limit > 0 && resource.Size > limit) {
			return BadAuthRequest("media ownership, type or size does not match model capability")
		}
		media["url"] = "resource:" + resource.ID
		if kind == "video" {
			media["mimeType"] = resource.MimeType
			media["name"] = "video-reference"
		}
		input[key] = append(interfaceSlice(input[key]), map[string]any{"storageKey": media["url"], "mimeType": resource.MimeType, "bytes": resource.Size, "width": resource.Width, "height": resource.Height, "durationMs": resource.DurationMs})
		return nil
	})
}

func hydrateExternalChatMedia(input canvasGenerationInput) (map[string]any, error) {
	encoded, err := json.Marshal(input.ExternalChat)
	if err != nil {
		return nil, err
	}
	var body map[string]any
	if err = json.Unmarshal(encoded, &body); err != nil {
		return nil, err
	}
	references := map[string]string{}
	for _, media := range input.ReferenceImages {
		references[media.StorageKey] = firstNonEmpty(media.DataURL, media.URL)
	}
	for _, media := range input.ReferenceVideos {
		references[media.StorageKey] = firstNonEmpty(media.DataURL, media.URL)
	}
	err = externalChatMedia(body, func(_ string, media map[string]any) error {
		value := references[stringField(media, "url")]
		if value == "" {
			return BadAuthRequest("chat media is not an authorized hydrated resource")
		}
		media["url"] = value
		return nil
	})
	return body, err
}
