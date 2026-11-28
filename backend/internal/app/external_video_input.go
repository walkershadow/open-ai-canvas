package app

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"gorm.io/gorm"
	"io"
	"mime/multipart"
	"strconv"
	"strings"
	"yingce/backend/internal/model"
)

type externalVideoReference struct {
	kind, url, hash string
	file            *multipart.FileHeader
}
type normalizedExternalVideo struct {
	effective ExternalEffectiveInput
	spec      externalVideoSpec
	input     map[string]any
	refs      []externalVideoReference
}

func (s *Service) normalizeExternalVideo(req ExternalVideoRequest) (*normalizedExternalVideo, error) {
	modelID, _, err := externalScalar(req.Fields, "model")
	if err != nil {
		return nil, err
	}
	var prompt string
	if json.Unmarshal(req.Fields["prompt"], &prompt) != nil || strings.TrimSpace(prompt) == "" || modelID == "" {
		return nil, BadAuthRequest("model and prompt are required")
	}
	prompt = strings.TrimSpace(prompt)
	cm, err := s.repo.ChannelModel(modelID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, BadAuthRequest("unknown model ID")
		}
		return nil, err
	}
	if cm.Capability != "video" {
		return nil, BadAuthRequest("model must support video generation")
	}
	profile, err := normalizedChannelModelCapability(cm, s.protocolRegistry())
	if err != nil {
		return nil, err
	}
	if profile == nil || profile.Video == nil || profile.Video.Processing != nil {
		return nil, BadAuthRequest("model does not support video generation")
	}
	video := profile.Video
	seconds := strconv.Itoa(video.Duration.Default)
	if videoDurationSupported(video) {
		seconds, err = externalAlias(req.Fields, "seconds", "duration", seconds)
	}
	if err != nil {
		return nil, err
	}
	count, err := strconv.Atoi(seconds)
	if err != nil || count <= 0 {
		return nil, BadAuthRequest("seconds must be a positive integer")
	}
	seconds = strconv.Itoa(count)
	ratio := video.DefaultRatio
	resolution := video.DefaultResolution
	if size, present, e := externalScalar(req.Fields, "size"); present || e != nil {
		if e != nil {
			return nil, e
		}
		found := false
		candidates := append([]string{video.DefaultResolution}, video.Resolutions...)
		if len(candidates) == 0 {
			candidates = []string{resolution}
		}
	searchSize:
		for _, r := range video.Ratios {
			for _, quality := range candidates {
				if externalPixelSize(r, quality) == size {
					ratio, resolution, found = r, quality, true
					break searchSize
				}
			}
		}
		if !found {
			return nil, BadAuthRequest("unsupported size")
		}
	} else {
		ratio, err = externalAlias(req.Fields, "ratio", "aspect_ratio", ratio)
		if err != nil {
			return nil, err
		}
		if len(video.Resolutions) > 0 {
			resolution, err = externalAlias(req.Fields, "resolution", "", resolution)
			if err != nil {
				return nil, err
			}
			normalized := videoResolutionNameRequest(video, resolution)
			if normalized == "" {
				return nil, BadAuthRequest("unsupported resolution")
			}
			resolution = normalized
		}
	}
	if !containsCapabilityString(video.Ratios, ratio) {
		return nil, BadAuthRequest("unsupported aspect ratio")
	}
	config := map[string]any{"channelId": cm.ChannelID, "model": cm.ModelKey, "size": ratio, "videoSeconds": seconds, "vquality": resolution}
	for _, option := range []struct {
		field, key string
		setting    VideoBooleanConfig
	}{{"generate_audio", "videoGenerateAudio", video.GenerateAudio}, {"watermark", "videoWatermark", video.Watermark}} {
		value := option.setting.Default
		if raw, ok := req.Fields[option.field]; ok && option.setting.Supported {
			if string(raw) == "null" {
				return nil, BadAuthRequest(option.field + " must be boolean")
			}
			if json.Unmarshal(raw, &value) != nil {
				var text string
				if json.Unmarshal(raw, &text) != nil || (text != "true" && text != "false") {
					return nil, BadAuthRequest(option.field + " must be boolean")
				}
				value = text == "true"
			}
		}
		config[option.key] = strconv.FormatBool(value)
	}
	n := &normalizedExternalVideo{spec: externalVideoSpec{Model: modelID, Seconds: seconds, Size: externalPixelSize(ratio, resolution)}}
	n.input = map[string]any{"mode": "video", "prompt": prompt, "config": config, "externalVideo": n.spec}
	referenceKinds := []struct {
		field, kind string
		max         int
	}{{"images", "image", video.References.MaxImages}, {"videos", "video", video.References.MaxVideos}, {"audios", "audio", video.References.MaxAudios}}
	for _, entry := range referenceKinds {
		if entry.max == 0 {
			continue
		}
		var urls []string
		if entry.kind == "image" {
			if raw, ok := req.Fields["input_reference"]; ok {
				var value string
				if json.Unmarshal(raw, &value) != nil || strings.TrimSpace(value) == "" {
					return nil, BadAuthRequest("input_reference must be an image URL")
				}
				urls = append(urls, value)
			}
		}
		if raw, ok := req.Fields[entry.field]; ok {
			var extra []string
			if json.Unmarshal(raw, &extra) != nil {
				return nil, BadAuthRequest(entry.field + " must be an array of URLs")
			}
			urls = append(urls, extra...)
		}
		for _, value := range urls {
			if strings.TrimSpace(value) == "" {
				return nil, BadAuthRequest("empty reference URL")
			}
			n.refs = append(n.refs, externalVideoReference{kind: entry.kind, url: value})
		}
		if entry.kind == "image" {
			for _, file := range req.Files {
				if file.Size <= 0 || file.Size > 32<<20 {
					return nil, BadAuthRequest("reference image exceeds 32 MiB")
				}
				reader, e := file.Open()
				if e != nil {
					return nil, e
				}
				hash := sha256.New()
				_, e = io.Copy(hash, io.LimitReader(reader, (32<<20)+1))
				reader.Close()
				if e != nil {
					return nil, e
				}
				n.refs = append(n.refs, externalVideoReference{kind: "image", file: file, hash: hex.EncodeToString(hash.Sum(nil))})
			}
		}
	}
	// Reuse the exact model admission rules before downloading any reference.
	operation := video.DefaultOperation
	if len(n.refs) > 0 {
		operation = "image_to_video"
		if len(n.refs) > 1 || n.refs[0].kind != "image" {
			operation = "reference_to_video"
		}
	}
	n.input["metadata"] = map[string]any{"videoOperation": operation}
	for _, ref := range n.refs {
		key := "reference" + strings.ToUpper(ref.kind[:1]) + ref.kind[1:] + "s"
		list, _ := n.input[key].([]any)
		n.input[key] = append(list, map[string]any{"url": "https://reference.invalid/media"})
	}
	if err = s.ValidateTaskCapability(n.input); err != nil {
		return nil, err
	}
	// Ignore undeclared options; normalized defaults and ordered references alone
	// participate in the shared fingerprint, never client credentials or routes.
	n.spec.Size = externalPixelSize(stringValue(config["size"]), stringValue(config["vquality"]))
	n.input["externalVideo"] = n.spec
	n.effective = ExternalEffectiveInput{Model: modelID, Prompt: prompt, Parameters: map[string]any{"seconds": seconds, "ratio": config["size"], "resolution": config["vquality"], "operation": operation}}
	n.effective.Parameters["generate_audio"] = config["videoGenerateAudio"]
	n.effective.Parameters["watermark"] = config["videoWatermark"]
	kinds := []string{}
	for _, ref := range n.refs {
		kinds = append(kinds, ref.kind)
		n.effective.References = append(n.effective.References, ExternalInputReference{URL: ref.url, SHA256: ref.hash})
	}
	n.effective.Parameters["referenceKinds"] = kinds
	return n, nil
}

func (s *Service) externalVideoTaskInput(userID string, n *normalizedExternalVideo) (map[string]any, error) {
	for _, key := range []string{"referenceImages", "referenceVideos", "referenceAudios"} {
		delete(n.input, key)
	}
	for _, ref := range n.refs {
		var resource *model.Resource
		var err error
		switch {
		case strings.HasPrefix(ref.url, "resource:"):
			resource, err = s.repo.ResourceForUser(userID, strings.TrimPrefix(ref.url, "resource:"))
		case ref.file != nil:
			resource, err = s.UploadResource(userID, ref.file, "image", 0, 0, 0, "external-image:"+ref.hash)
		default:
			resource, err = s.ImportResourceURL(userID, ref.url, ref.kind, 0, 0, 0)
		}
		if err != nil {
			return nil, BadAuthRequest("reference could not be imported or accessed")
		}
		if resource.Status != model.ResourceStatusReady || resource.Kind != ref.kind {
			return nil, BadAuthRequest("reference media type does not match")
		}
		key := "reference" + strings.ToUpper(ref.kind[:1]) + ref.kind[1:] + "s"
		list, _ := n.input[key].([]any)
		n.input[key] = append(list, map[string]any{"storageKey": "resource:" + resource.ID, "mimeType": resource.MimeType, "width": resource.Width, "height": resource.Height, "bytes": resource.Size, "durationMs": resource.DurationMs, "name": fmt.Sprintf("reference-%d", len(list)+1)})
	}
	return n.input, nil
}
