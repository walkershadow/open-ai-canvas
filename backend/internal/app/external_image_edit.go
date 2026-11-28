package app

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"mime/multipart"

	_ "golang.org/x/image/webp"
	"yingce/backend/internal/model"
)

type externalImageReference struct {
	file          *multipart.FileHeader
	hash          string
	mask          bool
	width, height int
}

// Hash actual bytes before public idempotency lookup. Filenames and multipart
// boundaries are presentation details; reference order and mask bytes are not.
func normalizeExternalImageReferences(ctx context.Context, req ExternalImageRequest, profile *ImageCapabilityConfig) ([]externalImageReference, error) {
	if len(req.Images) < 1 || len(req.Images) > min(16, profile.References.MaxImages) {
		return nil, BadAuthRequest("image edits require source images within the model reference limit")
	}
	if req.Mask != nil && !profile.References.MaskSupported {
		return nil, BadAuthRequest("model does not support masks")
	}
	files := append([]*multipart.FileHeader(nil), req.Images...)
	if req.Mask != nil {
		files = append(files, req.Mask)
	}
	refs := make([]externalImageReference, 0, len(files))
	total := int64(0)
	for i, file := range files {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		limit := int64(32 << 20)
		if profile.References.MaxImageBytes > 0 {
			limit = min(limit, profile.References.MaxImageBytes)
		}
		mask := i == len(req.Images)
		if mask {
			limit = min(limit, 4<<20)
		}
		if file == nil || file.Size <= 0 || file.Size > limit {
			return nil, BadAuthRequest("reference file exceeds image size limit")
		}
		reader, err := file.Open()
		if err != nil {
			return nil, BadAuthRequest("cannot read reference file")
		}
		data, err := io.ReadAll(io.LimitReader(reader, limit+1))
		_ = reader.Close()
		if err != nil || len(data) == 0 || int64(len(data)) > limit {
			return nil, BadAuthRequest("cannot read reference within image size limit")
		}
		total += int64(len(data))
		if total > 32<<20 {
			return nil, BadAuthRequest("image references exceed 32 MiB")
		}
		config, format, err := image.DecodeConfig(bytes.NewReader(data))
		if err != nil || (format != "png" && format != "jpeg" && format != "webp") || config.Width <= 0 || config.Height <= 0 {
			return nil, BadAuthRequest("references must be PNG, JPEG or WebP images")
		}
		if mask && (format != "png" || config.Width != refs[0].width || config.Height != refs[0].height) {
			return nil, BadAuthRequest("mask must be PNG with the same dimensions as the first image")
		}
		sum := sha256.Sum256(data)
		refs = append(refs, externalImageReference{file: file, hash: hex.EncodeToString(sum[:]), mask: mask, width: config.Width, height: config.Height})
	}
	return refs, nil
}

func (s *Service) importExternalImageReferences(ctx context.Context, userID string, input map[string]any, refs []externalImageReference) error {
	images := make([]any, 0, len(refs))
	for _, ref := range refs {
		if err := ctx.Err(); err != nil {
			return err
		}
		resource, err := s.UploadResource(userID, ref.file, "image", 0, 0, 0, "external-image:"+ref.hash)
		if err != nil {
			return BadAuthRequest("reference could not be saved")
		}
		if resource.UserID != userID || resource.Status != model.ResourceStatusReady || resource.Kind != "image" {
			return BadAuthRequest("reference is not an owned ready image")
		}
		media := map[string]any{"storageKey": "resource:" + resource.ID, "mimeType": resource.MimeType, "width": resource.Width, "height": resource.Height, "bytes": resource.Size, "name": fmt.Sprintf("reference-%d", len(images)+1)}
		if ref.mask {
			input["mask"] = media
		} else {
			images = append(images, media)
		}
	}
	input["referenceImages"] = images
	return nil
}
