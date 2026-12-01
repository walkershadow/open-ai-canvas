package app

import (
	"context"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
	"yingce/backend/internal/assets"
	"yingce/backend/internal/externalapi"
	"yingce/backend/internal/model"
)

func externalVideoTestRequest(body string) ExternalVideoRequest {
	var fields map[string]json.RawMessage
	if err := json.Unmarshal([]byte(body), &fields); err != nil {
		panic(err)
	}
	return ExternalVideoRequest{Fields: fields}
}

func TestExternalVideoSubmitReplayAndOwnedResults(t *testing.T) {
	s, db, _ := agentMediaFixture(t)
	if err := db.AutoMigrate(&model.ExternalAPIKey{}, &model.ExternalRequest{}, &model.DailyGrantPolicy{}, &model.CreditGrant{}, &model.BillingFundingAllocation{}); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	if err := db.Model(&model.ChannelModel{}).Where("id = ?", "video-cm").Update("provider_model_key", "upstream-model").Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&model.ChannelModelPriceTier{}).Where("channel_model_id = ?", "video-cm").Update("provider_model_key", "upstream-tier").Error; err != nil {
		t.Fatal(err)
	}
	key, err := s.CreateExternalAPIKey(ctx, "user", CreateExternalAPIKeyRequest{Name: "video", Scopes: []string{"tasks:write", "tasks:read"}})
	if err != nil {
		t.Fatal(err)
	}
	p, err := s.AuthorizeExternalAPI(ctx, "Bearer "+key.Secret, "tasks:write")
	if err != nil {
		t.Fatal(err)
	}
	req := externalVideoTestRequest(`{"model":"seedance-test","prompt":"A sunrise","seconds":"6","ignored":{"apiKey":"must-not-persist"}}`)
	idem := "video-test"
	first, err := s.CreateExternalVideo(ctx, p, &idem, req)
	if err != nil {
		t.Fatal(err)
	}
	if first.Object != "video" || first.Status != "queued" || first.Seconds != "6" || first.CreatedAt <= 0 {
		t.Fatalf("receipt: %+v", first)
	}
	req = externalVideoTestRequest(`{"model":"video-cm","prompt":"A sunrise","duration":6,"seconds":6,"extra":true}`)
	second, err := s.CreateExternalVideo(ctx, p, &idem, req)
	if err != nil || first.ID != second.ID {
		t.Fatalf("replay %+v %v", second, err)
	}
	req.Fields["prompt"] = json.RawMessage(`"Another sunrise"`)
	if _, err = s.CreateExternalVideo(ctx, p, &idem, req); err == nil {
		t.Fatal("conflict accepted")
	}
	var tasks, orders int64
	db.Model(&model.Task{}).Where("type = ?", "canvas_video").Count(&tasks)
	db.Model(&model.BillingOrder{}).Where("task_id = ?", first.ID).Count(&orders)
	if tasks != 1 || orders != 1 {
		t.Fatalf("tasks/orders %d/%d", tasks, orders)
	}
	task, err := s.repo.TaskForUser("user", first.ID)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(task.InputJSON, "must-not-persist") || strings.Contains(task.InputJSON, "ignored") {
		t.Fatal("unknown parameters persisted")
	}
	var persisted struct {
		Config map[string]any `json:"config"`
	}
	if err := json.Unmarshal([]byte(task.InputJSON), &persisted); err != nil {
		t.Fatal(err)
	}
	if persisted.Config["model"] != "seedance-test" || persisted.Config["providerModelKey"] != "upstream-tier" {
		t.Fatalf("product and upstream parameters mixed: %+v", persisted.Config)
	}
	order, err := s.repo.BillingOrder(task.BillingOrderID)
	if err != nil {
		t.Fatal(err)
	}
	if order.AmountMicrocredits != 6 {
		t.Fatalf("duration was not billed: %+v", order)
	}
	if _, err = s.ExternalVideoContent(ctx, p, first.ID, ""); err == nil {
		t.Fatal("pending content delivered")
	}
	if err = db.Model(&model.BillingOrder{}).Where("id = ?", order.ID).Update("status", model.BillingStatusUncertain).Error; err != nil {
		t.Fatal(err)
	}
	status, err := s.ExternalVideo(ctx, p, first.ID)
	if err != nil || status.SubmissionStatus != "uncertain" || status.Status != "in_progress" {
		t.Fatalf("uncertain %+v %v", status, err)
	}
	now := time.Now().UTC()
	if err = db.Model(&model.Task{}).Where("id = ?", first.ID).Updates(map[string]any{"status": model.TaskStatusSucceeded, "result_json": `{"video":{"url":"https://provider.invalid/private"}}`, "completed_at": now}).Error; err != nil {
		t.Fatal(err)
	}
	status, err = s.ExternalVideo(ctx, p, first.ID)
	if err != nil || status.Status == "completed" || status.ContentURL != "" {
		t.Fatalf("upstream result exposed %+v %v", status, err)
	}
	for _, resource := range []model.Resource{{ID: "owned-video", UserID: "user", Kind: "video", Status: model.ResourceStatusReady, Provider: "local"}, {ID: "other-video", UserID: "other", Kind: "video", Status: model.ResourceStatusReady, Provider: "local"}} {
		if err = db.Create(&resource).Error; err != nil {
			t.Fatal(err)
		}
	}
	db.Model(&model.Task{}).Where("id = ?", first.ID).Update("result_json", `{"video":{"resourceId":"other-video"}}`)
	status, err = s.ExternalVideo(ctx, p, first.ID)
	if err != nil || status.Status == "completed" {
		t.Fatalf("other artifact exposed: %+v %v", status, err)
	}
	db.Model(&model.Task{}).Where("id = ?", first.ID).Update("result_json", `{"video":{"resourceId":"owned-video"}}`)
	status, err = s.ExternalVideo(ctx, p, first.ID)
	if err != nil || status.Status != "completed" || status.ContentURL != "/v1/videos/"+first.ID+"/content" || status.CompletedAt == nil {
		t.Fatalf("complete %+v %v", status, err)
	}
	t.Setenv("CANVAS_PUBLIC_BASE_URL", "https://frameisle.example")
	mcpResult, err := s.CallExternalMCP(ctx, p, "get_result", json.RawMessage(`{"task_id":"`+first.ID+`"}`))
	if err != nil {
		t.Fatal(err)
	}
	download := mcpResult.(*ExternalMCPVideoResult)
	u, err := url.Parse(download.DownloadURL)
	if err != nil || u.Host != "frameisle.example" || !strings.Contains(u.Path, "owned-video") || download.DownloadExpiresAt == nil {
		t.Fatalf("invalid download: %+v %v", download, err)
	}
	q := u.Query()
	if q.Get("download") != "1" {
		t.Fatal("missing download disposition")
	}
	if err := s.verifyPublicResourceSignature("owned-video\noriginal", q.Get("expires"), q.Get("signature")); err != nil {
		t.Fatal(err)
	}
	localDir := filepath.Join(s.dataDir, "resources", "users", "user", "video")
	if err := os.MkdirAll(localDir, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(localDir, "fixture.mp4"), []byte("synthetic-video"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&model.Resource{}).Where("id = ?", "owned-video").Updates(map[string]any{"object_key": "users/user/video/fixture.mp4", "mime_type": "video/mp4"}).Error; err != nil {
		t.Fatal(err)
	}
	delivery, err := s.PreparePublicResourceDelivery("owned-video", q.Get("expires"), q.Get("signature"), ResourceAccessOptions{Purpose: assets.PurposeDownload, Variant: assets.VariantOriginal}, "")
	if err != nil {
		t.Fatal(err)
	}
	bytes, err := io.ReadAll(delivery.Stream.Body)
	_ = delivery.Stream.Body.Close()
	if err != nil || string(bytes) != "synthetic-video" {
		t.Fatalf("anonymous download failed: %v", err)
	}
	if ttl := time.Until(*download.DownloadExpiresAt); ttl <= 14*time.Minute || ttl > 15*time.Minute {
		t.Fatalf("ttl %v", ttl)
	}
	if err := s.verifyPublicResourceSignature("other-video\noriginal", q.Get("expires"), q.Get("signature")); err == nil {
		t.Fatal("cross-resource signature accepted")
	}
	past := strconv.FormatInt(time.Now().Add(-time.Minute).Unix(), 10)
	expired, err := s.signPublicResource("owned-video\noriginal", past)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.verifyPublicResourceSignature("owned-video\noriginal", past, expired); err == nil {
		t.Fatal("expired signature accepted")
	}
	// Same-account keys may query videos; recovery by idempotency remains same-key.
	readKey, err := s.CreateExternalAPIKey(ctx, "user", CreateExternalAPIKeyRequest{Name: "reader", Scopes: []string{"tasks:read"}})
	if err != nil {
		t.Fatal(err)
	}
	reader, _ := s.AuthorizeExternalAPI(ctx, "Bearer "+readKey.Secret, "tasks:read")
	if _, err := s.CallExternalMCP(ctx, reader, "get_result", json.RawMessage(`{"task_id":"`+first.ID+`"}`)); err == nil {
		t.Fatal("other key obtained MCP download")
	}
	if _, err = s.ExternalVideo(ctx, reader, first.ID); err != nil {
		t.Fatal(err)
	}
	if _, err = s.CreateExternalVideo(ctx, reader, nil, req); err == nil {
		t.Fatal("read key submitted")
	}
	db.Model(&model.Task{}).Where("id = ?", first.ID).Updates(map[string]any{"status": model.TaskStatusFailed, "error": "secret upstream key"})
	status, err = s.ExternalVideo(ctx, p, first.ID)
	if err != nil || status.Status != "in_progress" || status.SubmissionStatus != "uncertain" || status.Error != nil {
		t.Fatalf("uncertain task became retryable failure: %+v %v", status, err)
	}
	db.Model(&model.BillingOrder{}).Where("id = ?", order.ID).Update("status", model.BillingStatusRefunded)
	status, err = s.ExternalVideo(ctx, p, first.ID)
	if err != nil || status.Status != "failed" || status.Error == nil || strings.Contains(status.Error.Message, "secret") {
		t.Fatalf("failed %+v %v", status, err)
	}
	if _, err = s.ExternalVideo(ctx, p, "missing"); err == nil {
		t.Fatal("unknown task exposed")
	}
	concurrentKey := "concurrent-first-submit"
	var wg sync.WaitGroup
	ids := make(chan string, 6)
	failures := make(chan error, 6)
	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			video, e := s.CreateExternalVideo(ctx, p, &concurrentKey, req)
			if e != nil {
				failures <- e
				return
			}
			ids <- video.ID
		}()
	}
	wg.Wait()
	close(ids)
	close(failures)
	for e := range failures {
		t.Fatal(e)
	}
	unique := map[string]bool{}
	for id := range ids {
		unique[id] = true
	}
	if len(unique) != 1 {
		t.Fatalf("concurrent task IDs: %v", unique)
	}
	db.Model(&model.Task{}).Where("type = ?", "canvas_video").Count(&tasks)
	if tasks != 2 {
		t.Fatalf("concurrent submission created %d tasks", tasks)
	}
	if err = db.Model(&model.CreditAccount{}).Where("user_id = ?", "user").Update("available_microcredits", 0).Error; err != nil {
		t.Fatal(err)
	}
	insufficientKey := "insufficient"
	if _, err = s.CreateExternalVideo(ctx, p, &insufficientKey, req); err == nil {
		t.Fatal("insufficient balance accepted")
	}
	var receipts int64
	db.Model(&model.ExternalRequest{}).Where("idempotency_key = ?", insufficientKey).Count(&receipts)
	if receipts != 0 {
		t.Fatal("failed reservation left a receipt")
	}
}

func TestExternalVideoNormalizationAndReferenceAdmission(t *testing.T) {
	s, db, _ := agentMediaFixture(t)
	if err := db.AutoMigrate(&model.ExternalAPIKey{}, &model.ExternalRequest{}, &model.DailyGrantPolicy{}, &model.CreditGrant{}, &model.BillingFundingAllocation{}); err != nil {
		t.Fatal(err)
	}
	base := `{"model":"video-cm","prompt":"test","seconds":6}`
	soraProfile := DefaultModelCapabilityConfigForModel(string(model.ChannelInterfaceNewAPIVideo), "sora-2")
	soraProfile.Video.Ratios = []string{"1280x720", "720x1280"}
	soraProfile.Video.DefaultRatio = "1280x720"
	soraProfile.Video.Duration = VideoDurationConfig{Selection: "enum", Values: []int{4, 8, 12}, Default: 8}
	soraProfile.Video.Resolutions = []string{}
	soraProfile.Video.DefaultResolution = ""
	if err := db.Create(&model.ChannelModel{ID: "sora-cm", ChannelID: "channel", ModelKey: "sora-2", Capability: "video", Protocol: model.ChannelInterfaceNewAPIVideo, CapabilityConfigJSON: mustEncodeModelCapabilityConfig(t, soraProfile), Enabled: true}).Error; err != nil {
		t.Fatal(err)
	}
	sora, err := s.normalizeExternalVideo(context.Background(), "user", externalVideoTestRequest(`{"model":"sora-cm","prompt":"test","size":"720x1280","seconds":"8"}`))
	if err != nil {
		t.Fatal(err)
	}
	if sora.spec.Size != "720x1280" || sora.input["config"].(map[string]any)["size"] != "720x1280" {
		t.Fatalf("Sora pixel size changed: %+v", sora)
	}
	normalized, err := s.normalizeExternalVideo(context.Background(), "user", externalVideoTestRequest(base))
	if err != nil {
		t.Fatal(err)
	}
	hash, _ := externalapi.Fingerprint(normalized.effective)
	withSize := externalVideoTestRequest(base)
	withSize.Fields["size"], _ = json.Marshal(normalized.spec.Size)
	withSize.Fields["ratio"] = json.RawMessage(`false`)
	other, err := s.normalizeExternalVideo(context.Background(), "user", withSize)
	if err != nil {
		t.Fatal(err)
	}
	same, _ := externalapi.Fingerprint(other.effective)
	if same != hash {
		t.Fatal("equivalent size fingerprint changed")
	}
	for _, bad := range []string{`{"model":"video-cm","prompt":"x","seconds":null,"duration":6}`, `{"model":"video-cm","prompt":"x","seconds":" "}`, `{"model":"video-cm","prompt":"x","size":"9x9"}`, `{"model":"video-cm","prompt":""}`, `{"model":"cm","prompt":"text model"}`} {
		if _, err = s.normalizeExternalVideo(context.Background(), "user", externalVideoTestRequest(bad)); err == nil {
			t.Fatalf("accepted %s", bad)
		}
	}
	ctx := context.Background()
	key, err := s.CreateExternalAPIKey(ctx, "user", CreateExternalAPIKeyRequest{Name: "refs", Scopes: []string{"tasks:write"}})
	if err != nil {
		t.Fatal(err)
	}
	p, _ := s.AuthorizeExternalAPI(ctx, "Bearer "+key.Secret, "tasks:write")
	refReq := externalVideoTestRequest(`{"model":"video-cm","prompt":"test","seconds":6,"input_reference":"resource:private"}`)
	if _, err = s.CreateExternalVideo(ctx, p, nil, refReq); err == nil {
		t.Fatal("foreign resource accepted")
	}
	refReq.Fields["input_reference"] = json.RawMessage(`"http://127.0.0.1/private"`)
	if _, err = s.CreateExternalVideo(ctx, p, nil, refReq); err == nil {
		t.Fatal("private upstream accepted")
	}
	var count int64
	db.Model(&model.Task{}).Where("type = ?", "canvas_video").Count(&count)
	if count != 0 {
		t.Fatal("invalid refs reserved a task")
	}
	refReq.Fields["input_reference"] = json.RawMessage(`"resource:ref-one"`)
	video, err := s.CreateExternalVideo(ctx, p, nil, refReq)
	if err != nil {
		t.Fatal(err)
	}
	task, _ := s.repo.TaskForUser("user", video.ID)
	if !strings.Contains(task.InputJSON, "resource:ref-one") {
		t.Fatal("owned reference not retained")
	}
	if _, err = s.ExternalVideo(ctx, p, video.ID); err == nil {
		t.Fatal("write-only key queried")
	}
	fileRequest := externalVideoTestRequest(base)
	fileRequest.Files = []*multipart.FileHeader{contentUploadHeader(t, mediaTestPNG(t))}
	fileKey := "uploaded-image"
	withFile, err := s.CreateExternalVideo(ctx, p, &fileKey, fileRequest)
	if err != nil {
		t.Fatal(err)
	}
	var before, after int64
	db.Model(&model.Resource{}).Where("user_id = ?", "user").Count(&before)
	again, err := s.CreateExternalVideo(ctx, p, &fileKey, fileRequest)
	if err != nil || again.ID != withFile.ID {
		t.Fatalf("file replay: %+v %v", again, err)
	}
	db.Model(&model.Resource{}).Where("user_id = ?", "user").Count(&after)
	if after != before {
		t.Fatal("file replay imported again")
	}
}
