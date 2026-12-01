package app

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"gorm.io/gorm"
	"yingce/backend/internal/model"
)

func externalImageFixture(t *testing.T) (*Service, *gorm.DB, *ExternalAPIPrincipal) {
	t.Helper()
	s, db, _, _ := creationTestService(t)
	if err := db.AutoMigrate(&model.ExternalAPIKey{}, &model.ExternalRequest{}, &model.DailyGrantPolicy{}, &model.CreditGrant{}, &model.BillingFundingAllocation{}); err != nil {
		t.Fatal(err)
	}
	profile := DefaultModelCapabilityConfigForModel(string(model.ChannelInterfaceOpenAIImage), "gpt-image-1")
	profile.Image.Size = ImageSizeConfig{Parameter: "size", Values: []string{"1024x1024"}, Default: "1024x1024", Presets: []ImageSizePreset{{Tier: "1k", Ratio: "1:1", Size: "1024x1024", Width: 1024, Height: 1024}}}
	for _, row := range []any{
		&model.ChannelModel{ID: "image-cm", ChannelID: "channel", ModelKey: "gpt-image-1", Capability: "image", Protocol: model.ChannelInterfaceOpenAIImage, CapabilityConfigJSON: mustEncodeModelCapabilityConfig(t, profile), BillingMode: "fixed_request", PriceConfigured: true, Enabled: true},
		&model.ChannelModelPriceTier{ID: "image-tier", ChannelModelID: "image-cm", SelectorKey: "{}", SelectorJSON: "{}", BillingMode: "fixed_request", UnitPriceMicrocredits: 100, PriceConfigured: true, Enabled: true},
	} {
		if err := db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	key, err := s.CreateExternalAPIKey(context.Background(), "user", CreateExternalAPIKeyRequest{Name: "images", Scopes: []string{"tasks:write", "tasks:read"}})
	if err != nil {
		t.Fatal(err)
	}
	p, err := s.AuthorizeExternalAPI(context.Background(), "Bearer "+key.Secret, "tasks:write")
	if err != nil {
		t.Fatal(err)
	}
	return s, db, p
}

func imageRequest(body string) ExternalImageRequest {
	return ExternalImageRequest{Fields: externalVideoTestRequest(body).Fields}
}

func TestExternalImageAdmissionReplayAndStoredDelivery(t *testing.T) {
	s, db, p := externalImageFixture(t)
	ctx := context.Background()
	idem := "image-test"
	req := imageRequest(`{"model":"gpt-image-1","prompt":"A sunrise","n":1,"unknown":{"apiKey":"do-not-store"}}`)
	receipt, format, err := s.CreateExternalImage(ctx, p, &idem, req)
	if err != nil {
		t.Fatal(err)
	}
	if format != "url" || receipt.TaskID == "" {
		t.Fatalf("receipt: %+v %s", receipt, format)
	}
	task, err := s.repo.TaskForUser("user", receipt.TaskID)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(task.InputJSON, "do-not-store") {
		t.Fatal("unknown field persisted")
	}
	order, err := s.repo.BillingOrder(task.BillingOrderID)
	if err != nil {
		t.Fatal(err)
	}
	if order.AmountMicrocredits != 100 {
		t.Fatalf("quote: %+v", order)
	}
	before, err := s.repo.CreditAccount("user")
	if err != nil {
		t.Fatal(err)
	}
	short, cancel := context.WithTimeout(ctx, 10*time.Millisecond)
	defer cancel()
	if _, err = s.WaitExternalImages(short, p, task.ID, "url"); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("timeout %v", err)
	}
	after, err := s.repo.CreditAccount("user")
	if err != nil {
		t.Fatal(err)
	}
	if before.AvailableMicrocredits != after.AvailableMicrocredits || before.ReservedMicrocredits != after.ReservedMicrocredits {
		t.Fatal("wait changed reservation")
	}
	req.Fields["model"] = json.RawMessage(`"image-cm"`)
	req.Fields["response_format"] = json.RawMessage(`"b64_json"`)
	replay, format, err := s.CreateExternalImage(ctx, p, &idem, req)
	if err != nil || replay.TaskID != task.ID || format != "b64_json" {
		t.Fatalf("replay %+v %s %v", replay, format, err)
	}
	var tasks, orders int64
	db.Model(&model.Task{}).Where("type = ?", "canvas_image").Count(&tasks)
	db.Model(&model.BillingOrder{}).Where("task_id = ?", task.ID).Count(&orders)
	if tasks != 1 || orders != 1 {
		t.Fatalf("duplicate %d %d", tasks, orders)
	}
	req.Fields["prompt"] = json.RawMessage(`"different"`)
	if _, _, err = s.CreateExternalImage(ctx, p, &idem, req); err == nil {
		t.Fatal("conflicting prompt accepted")
	}
	png := mediaTestPNG(t)
	if err = os.MkdirAll(filepath.Join(s.dataDir, "resources"), 0700); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(s.dataDir, "resources", "image.png"), png, 0600); err != nil {
		t.Fatal(err)
	}
	resource := &model.Resource{ID: "stored-image", UserID: "user", Kind: "image", MimeType: "image/png", Provider: "local", ObjectKey: "image.png", Size: int64(len(png)), Status: model.ResourceStatusReady}
	if err = db.Create(resource).Error; err != nil {
		t.Fatal(err)
	}
	if err = db.Model(&model.Task{}).Where("id = ?", task.ID).Updates(map[string]any{"status": model.TaskStatusSucceeded, "result_json": `{"images":[{"resourceId":"stored-image","url":"https://supplier.invalid/secret"}]}`}).Error; err != nil {
		t.Fatal(err)
	}
	images, err := s.WaitExternalImages(ctx, p, task.ID, "b64_json")
	if err != nil {
		t.Fatal(err)
	}
	if len(images.Data) != 1 || images.Data[0].B64JSON != base64.StdEncoding.EncodeToString(png) || images.Data[0].URL != "" {
		t.Fatalf("base64: %+v", images)
	}
	images, err = s.WaitExternalImages(ctx, p, task.ID, "url")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(images.Data[0].URL, "/api/public/resources/") || strings.Contains(images.Data[0].URL, "supplier.invalid") {
		t.Fatalf("url: %+v", images)
	}
	if _, err = s.readExternalImage(ctx, resource, 1); err == nil {
		t.Fatal("size cap ignored")
	}
	if err = s.RevokeExternalAPIKey(ctx, "user", p.APIKeyID); err != nil {
		t.Fatal(err)
	}
	if _, err = s.WaitExternalImages(ctx, p, task.ID, "url"); err == nil {
		t.Fatal("revoked key received image")
	}
}

func TestExternalImageValidationAndResultIsolation(t *testing.T) {
	s, db, p := externalImageFixture(t)
	ctx := context.Background()
	for _, body := range []string{`{}`, `{"model":"cm","prompt":"x"}`, `{"model":"image-cm","prompt":"x","n":null}`, `{"model":"image-cm","prompt":"x","n":0}`, `{"model":"image-cm","prompt":"x","n":1.5}`, `{"model":"image-cm","prompt":"x","n":11}`, `{"model":"image-cm","prompt":"x","size":"wrong"}`, `{"model":"image-cm","prompt":"x","response_format":"raw"}`} {
		if _, _, err := s.CreateExternalImage(ctx, p, nil, imageRequest(body)); err == nil {
			t.Fatalf("accepted %s", body)
		}
	}
	receipt, _, err := s.CreateExternalImage(ctx, p, nil, imageRequest(`{"model":"image-cm","prompt":"x"}`))
	if err != nil {
		t.Fatal(err)
	}
	task, err := s.repo.TaskForUser("user", receipt.TaskID)
	if err != nil {
		t.Fatal(err)
	}
	if err = db.Create(&model.Resource{ID: "foreign-image", UserID: "other", Kind: "image", MimeType: "image/png", Status: model.ResourceStatusReady}).Error; err != nil {
		t.Fatal(err)
	}
	for _, result := range []string{`{"images":[{"url":"https://supplier.invalid/raw"}]}`, `{"images":[{"resourceId":"foreign-image"}]}`, `{"images":[{"resourceId":"missing"}]}`} {
		task.ResultJSON = result
		images, e := s.externalImageResources(ctx, "user", task)
		if e != nil || len(images) != 0 {
			t.Fatalf("unowned/raw delivered: %+v %v", images, e)
		}
	}
	if err = db.Model(&model.Task{}).Where("id = ?", task.ID).Update("status", model.TaskStatusFailed).Error; err != nil {
		t.Fatal(err)
	}
	if _, err = s.WaitExternalImages(ctx, p, task.ID, "url"); err == nil {
		t.Fatal("failure not reported")
	}
	if err = db.Model(&model.BillingOrder{}).Where("id = ?", task.BillingOrderID).Update("status", model.BillingStatusUncertain).Error; err != nil {
		t.Fatal(err)
	}
	short, cancel := context.WithTimeout(ctx, 10*time.Millisecond)
	defer cancel()
	if _, err = s.WaitExternalImages(short, p, task.ID, "url"); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("uncertain should remain recoverable: %v", err)
	}
}

func TestExternalImageUsesExistingSettlementAndRefund(t *testing.T) {
	s, _, p := externalImageFixture(t)
	ctx := context.Background()
	for _, settle := range []bool{true, false} {
		before, err := s.repo.CreditAccount("user")
		if err != nil {
			t.Fatal(err)
		}
		receipt, _, err := s.CreateExternalImage(ctx, p, nil, imageRequest(`{"model":"image-cm","prompt":"two images","n":2}`))
		if err != nil {
			t.Fatal(err)
		}
		task, err := s.repo.TaskForUser("user", receipt.TaskID)
		if err != nil {
			t.Fatal(err)
		}
		order, err := s.repo.BillingOrder(task.BillingOrderID)
		if err != nil {
			t.Fatal(err)
		}
		// This fixture charges per request, not per image; preserve that policy.
		if order.AmountMicrocredits != 100 || !strings.Contains(task.InputJSON, `"count":"2"`) {
			t.Fatalf("count quote %d", order.AmountMicrocredits)
		}
		for i := 0; i < 2; i++ {
			if settle {
				err = s.SettleBilling(order.ID, "mock-provider-request")
			} else {
				err = s.RefundBilling(order.ID, "mock failure")
			}
			if err != nil {
				t.Fatal(err)
			}
		}
		after, err := s.repo.CreditAccount("user")
		if err != nil {
			t.Fatal(err)
		}
		want := before.AvailableMicrocredits
		if settle {
			want -= 100
		}
		if after.AvailableMicrocredits != want || after.ReservedMicrocredits != before.ReservedMicrocredits {
			t.Fatalf("settle=%v before=%+v after=%+v", settle, before, after)
		}
	}
}
