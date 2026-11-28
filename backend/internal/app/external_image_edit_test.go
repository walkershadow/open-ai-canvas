package app

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"mime/multipart"
	"strings"
	"testing"
	"time"

	"yingce/backend/internal/model"
)

func editPNG(t *testing.T, size int, shade uint8) []byte {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, size, size))
	img.SetNRGBA(0, 0, color.NRGBA{R: shade, A: 255})
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestExternalImageEditReferencesReplayAndRecovery(t *testing.T) {
	s, db, p := externalImageFixture(t)
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	first := contentUploadHeader(t, editPNG(t, 2, 50))
	second := contentUploadHeader(t, editPNG(t, 2, 80))
	mask := contentUploadHeader(t, editPNG(t, 2, 0))
	req := imageRequest(`{"model":"image-cm","prompt":"Merge these images","n":1}`)
	req.Edit = true
	req.Images = []*multipart.FileHeader{first, second}
	req.Mask = mask
	key := "edit-test"
	receipt, format, err := s.CreateExternalImage(ctx, p, &key, req)
	if err != nil {
		t.Fatal(err)
	}
	if format != "url" {
		t.Fatal(format)
	}
	task, err := s.repo.TaskForUser(p.UserID, receipt.TaskID)
	if err != nil {
		t.Fatal(err)
	}
	if task.Operation != "image_to_image" {
		t.Fatalf("operation %s", task.Operation)
	}
	var input struct {
		Images []struct {
			StorageKey string `json:"storageKey"`
		} `json:"referenceImages"`
		Mask struct {
			StorageKey string `json:"storageKey"`
		} `json:"mask"`
	}
	if err = json.Unmarshal([]byte(task.InputJSON), &input); err != nil {
		t.Fatal(err)
	}
	if len(input.Images) != 2 || input.Mask.StorageKey == "" || input.Images[0].StorageKey == input.Images[1].StorageKey {
		t.Fatalf("reference input %s", task.InputJSON)
	}
	for _, ref := range append([]string{input.Mask.StorageKey}, input.Images[0].StorageKey, input.Images[1].StorageKey) {
		resource, err := s.repo.ResourceForUser("user", strings.TrimPrefix(ref, "resource:"))
		if err != nil || resource.Status != model.ResourceStatusReady {
			t.Fatalf("resource %+v %v", resource, err)
		}
	}
	renamed := contentUploadHeader(t, editPNG(t, 2, 50))
	renamed.Filename = "different-name.png"
	req.Images[0] = renamed
	req.Fields["response_format"] = json.RawMessage(`"b64_json"`)
	req.Fields["unused"] = json.RawMessage(`{"secret":"ignored"}`)
	replay, _, err := s.CreateExternalImage(ctx, p, &key, req)
	if err != nil || replay.TaskID != receipt.TaskID {
		t.Fatalf("replay %+v %v", replay, err)
	}
	var resources, orders int64
	db.Model(&model.Resource{}).Where("user_id = ?", "user").Count(&resources)
	db.Model(&model.BillingOrder{}).Where("task_id = ?", task.ID).Count(&orders)
	if resources != 3 || orders != 1 {
		t.Fatalf("duplicate imports/orders %d/%d", resources, orders)
	}
	req.Images[0], req.Images[1] = req.Images[1], req.Images[0]
	if _, _, err = s.CreateExternalImage(ctx, p, &key, req); err == nil {
		t.Fatal("reference order conflict accepted")
	}
	req.Images[0], req.Images[1] = req.Images[1], req.Images[0]
	req.Mask = contentUploadHeader(t, editPNG(t, 2, 99))
	if _, _, err = s.CreateExternalImage(ctx, p, &key, req); err == nil {
		t.Fatal("changed mask conflict accepted")
	}
	// Generation and editing intentionally have separate idempotency namespaces.
	generated, _, err := s.CreateExternalImage(ctx, p, &key, imageRequest(`{"model":"image-cm","prompt":"Merge these images"}`))
	if err != nil || generated.TaskID == task.ID {
		t.Fatalf("operation isolation %+v %v", generated, err)
	}
	outputID := strings.TrimPrefix(input.Images[0].StorageKey, "resource:")
	result, _ := json.Marshal(map[string]any{"images": []any{map[string]any{"resourceId": outputID}}})
	if err = db.Model(&model.Task{}).Where("id = ?", task.ID).Updates(map[string]any{"status": model.TaskStatusSucceeded, "result_json": string(result)}).Error; err != nil {
		t.Fatal(err)
	}
	images, err := s.ExternalImageResult(ctx, p, task.ID, "b64_json")
	if err != nil || len(images.Data) != 1 || images.Data[0].B64JSON == "" {
		t.Fatalf("edit recovery %+v %v", images, err)
	}
	recovered, err := s.RecoverExternalRequest(ctx, p, "image.edit", key)
	if err != nil || recovered.TaskID != task.ID {
		t.Fatalf("public recovery %+v %v", recovered, err)
	}
}

func TestExternalImageEditRejectsInvalidReferencesBeforeReservation(t *testing.T) {
	s, db, p := externalImageFixture(t)
	ctx := context.Background()
	source := contentUploadHeader(t, editPNG(t, 2, 50))
	for _, tc := range []struct {
		name   string
		images []*multipart.FileHeader
		mask   *multipart.FileHeader
	}{
		{name: "missing"},
		{name: "invalid image", images: []*multipart.FileHeader{contentUploadHeader(t, []byte("not an image"))}},
		{name: "mask dimensions", images: []*multipart.FileHeader{source}, mask: contentUploadHeader(t, editPNG(t, 3, 0))},
		{name: "mask content", images: []*multipart.FileHeader{source}, mask: contentUploadHeader(t, []byte("not PNG"))},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := imageRequest(`{"model":"image-cm","prompt":"edit"}`)
			req.Edit = true
			req.Images = tc.images
			req.Mask = tc.mask
			if _, _, err := s.CreateExternalImage(ctx, p, nil, req); err == nil {
				t.Fatal("invalid edit accepted")
			}
		})
	}
	cm, err := s.repo.ChannelModel("image-cm")
	if err != nil {
		t.Fatal(err)
	}
	profile, err := DecodeModelCapabilityConfig(cm.CapabilityConfigJSON)
	if err != nil {
		t.Fatal(err)
	}
	profile.Image.References.MaskSupported = false
	if err = db.Model(&model.ChannelModel{}).Where("id = ?", cm.ID).Update("capability_config_json", mustEncodeModelCapabilityConfig(t, profile)).Error; err != nil {
		t.Fatal(err)
	}
	req := imageRequest(`{"model":"image-cm","prompt":"edit"}`)
	req.Edit = true
	req.Images = []*multipart.FileHeader{source}
	req.Mask = source
	if _, _, err = s.CreateExternalImage(ctx, p, nil, req); err == nil {
		t.Fatal("unsupported mask accepted")
	}
	var tasks, resources int64
	db.Model(&model.Task{}).Where("type = ?", "canvas_image").Count(&tasks)
	db.Model(&model.Resource{}).Count(&resources)
	if tasks != 0 || resources != 0 {
		t.Fatalf("invalid references caused writes %d/%d", tasks, resources)
	}
	account, err := s.repo.CreditAccount("user")
	if err != nil || account.ReservedMicrocredits != 0 {
		t.Fatalf("invalid reservation %+v %v", account, err)
	}
}
