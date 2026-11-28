package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/png"
	"mime/multipart"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"yingce/backend/internal/database"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
	"yingce/backend/internal/service"
)

func TestExternalImageHTTPSynchronousAndRecovery(t *testing.T) {
	t.Setenv("REDIS_URL", "")
	gin.SetMode(gin.TestMode)
	dir := t.TempDir()
	db, err := gorm.Open(sqlite.Open(filepath.Join(dir, "images.db")), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	if err = database.MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	profile := service.DefaultModelCapabilityConfigForModel(string(model.ChannelInterfaceOpenAIImage), "gpt-image-1")
	profile.Image.Size = service.ImageSizeConfig{Parameter: "size", Values: []string{"1024x1024"}, Default: "1024x1024", Presets: []service.ImageSizePreset{{Tier: "1k", Ratio: "1:1", Size: "1024x1024", Width: 1024, Height: 1024}}}
	encoded, _ := json.Marshal(profile)
	for _, row := range []any{
		&model.UserGroup{ID: "default-group", Code: model.DefaultUserGroupCode, Name: "default", RatioBasisPoints: 10000, PointsPerUSD: 100000000, PointsPerCNY: 100000000, AllChannels: true},
		&model.User{ID: "user", Username: "user", Role: model.UserRoleUser, Status: model.UserStatusActive},
		&model.ModelChannel{ID: "channel", Scope: model.ChannelScopeSystem, Enabled: true, Name: "test"},
		&model.ChannelModel{ID: "image-cm", ChannelID: "channel", ModelKey: "gpt-image-1", Capability: "image", Protocol: model.ChannelInterfaceOpenAIImage, CapabilityConfigJSON: string(encoded), Enabled: true, PriceConfigured: true, BillingMode: "fixed_request"},
		&model.ChannelModelPriceTier{ID: "tier", ChannelModelID: "image-cm", SelectorJSON: "{}", SelectorKey: "{}", BillingMode: "fixed_request", UnitPriceMicrocredits: 1, Enabled: true, PriceConfigured: true},
		&model.CreditAccount{UserID: "user", AvailableMicrocredits: 1000},
	} {
		if err = db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	svc := service.New(repository.New(db), dir) // Never start worker or call a paid provider.
	t.Cleanup(func() { svc.Close(); sqlDB, _ := db.DB(); _ = sqlDB.Close() })
	router := gin.New()
	router.POST("/v1/images/generations", RequireExternalAPI(svc, "tasks:write"), externalImageSubmission(svc, 2*time.Second, false))
	router.POST("/v1/images/edits", RequireExternalAPI(svc, "tasks:write"), externalImageSubmission(svc, 2*time.Second, true))
	RegisterExternalImageRoutes(router.Group("/api/v1"), svc)
	RegisterExternalImageRoutes(router.Group("/api/openai/v1"), svc)
	key, err := svc.CreateExternalAPIKey(context.Background(), "user", service.CreateExternalAPIKeyRequest{Name: "images", Scopes: []string{"tasks:write", "tasks:read"}})
	if err != nil {
		t.Fatal(err)
	}
	readKey, err := svc.CreateExternalAPIKey(context.Background(), "user", service.CreateExternalAPIKeyRequest{Name: "read", Scopes: []string{"tasks:read"}})
	if err != nil {
		t.Fatal(err)
	}
	send := func(path, body, token string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("POST", path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Idempotency-Key", "sync-test")
		req.Header.Set("X-Forwarded-Proto", "https")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		out := httptest.NewRecorder()
		router.ServeHTTP(out, req)
		return out
	}
	body := `{"model":"image-cm","prompt":"A lake","user":"ignored"}`
	if out := send("/v1/images/generations", body, ""); out.Code != 401 {
		t.Fatalf("anonymous %d", out.Code)
	}
	if out := send("/v1/images/generations", body, readKey.Secret); out.Code != 403 {
		t.Fatalf("scope %d", out.Code)
	}
	if out := send("/v1/images/generations", `{} {}`, key.Secret); out.Code != 400 {
		t.Fatalf("JSON %d", out.Code)
	}
	out := send("/v1/images/generations", body, key.Secret)
	if out.Code != 504 || !strings.Contains(out.Body.String(), "image_wait_timeout") {
		t.Fatalf("timeout %d %s", out.Code, out.Body.String())
	}
	taskID := out.Header().Get("X-Task-ID")
	requestID := out.Header().Get("X-Request-ID")
	if taskID == "" || requestID == "" || !strings.Contains(out.Body.String(), taskID) {
		t.Fatal("missing recovery association")
	}
	query := func(token string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("GET", "/api/v1/images/requests/"+taskID, nil)
		req.Header.Set("Authorization", "Bearer "+token)
		response := httptest.NewRecorder()
		router.ServeHTTP(response, req)
		return response
	}
	if pending := query(key.Secret); pending.Code != 409 || !strings.Contains(pending.Body.String(), "image_not_ready") {
		t.Fatalf("pending query %d %s", pending.Code, pending.Body.String())
	}
	if foreign := query(readKey.Secret); foreign.Code != 404 {
		t.Fatalf("different key query %d", foreign.Code)
	}
	if err = os.MkdirAll(filepath.Join(dir, "resources"), 0700); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(dir, "resources", "output.png"), []byte("stored-image"), 0600); err != nil {
		t.Fatal(err)
	}
	if err = db.Create(&model.Resource{ID: "output", UserID: "user", Provider: "local", ObjectKey: "output.png", MimeType: "image/png", Kind: "image", Status: model.ResourceStatusReady, Size: 12}).Error; err != nil {
		t.Fatal(err)
	}
	if err = db.Model(&model.Task{}).Where("id = ?", taskID).Updates(map[string]any{"status": model.TaskStatusSucceeded, "result_json": `{"images":[{"resourceId":"output"}]}`}).Error; err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/v1/images/generations", "/api/v1/images/generations", "/api/openai/v1/images/generations"} {
		out = send(path, body, key.Secret)
		if out.Code != 200 || out.Header().Get("X-Task-ID") != taskID || out.Header().Get("X-Request-ID") != requestID {
			t.Fatalf("replay %s %d %s", path, out.Code, out.Body.String())
		}
		var result struct {
			Created int64 `json:"created"`
			Data    []struct {
				URL string `json:"url"`
			} `json:"data"`
		}
		if json.Unmarshal(out.Body.Bytes(), &result) != nil || result.Created <= 0 || len(result.Data) != 1 || !strings.HasPrefix(result.Data[0].URL, "https://example.com/api/public/resources/") {
			t.Fatalf("OpenAI body %s", out.Body.String())
		}
	}
	if ready := query(key.Secret); ready.Code != 200 {
		t.Fatalf("ready query %d %s", ready.Code, ready.Body.String())
	}
	out = send("/v1/images/generations", `{"model":"image-cm","prompt":"A lake","response_format":"b64_json"}`, key.Secret)
	if out.Code != 200 || !strings.Contains(out.Body.String(), `"b64_json":"c3RvcmVkLWltYWdl"`) || strings.Contains(out.Body.String(), `"url"`) {
		t.Fatalf("base64 %d %s", out.Code, out.Body.String())
	}
	out = send("/v1/images/generations", `{"model":"image-cm","prompt":"different"}`, key.Secret)
	if out.Code != 409 {
		t.Fatalf("conflict %d %s", out.Code, out.Body.String())
	}
	var count int64
	db.Model(&model.Task{}).Where("type = ?", "canvas_image").Count(&count)
	if count != 1 {
		t.Fatalf("tasks %d", count)
	}
	for _, path := range []string{"/api/v1/images/generations", "/api/openai/v1/images/generations"} {
		if !storageReadOnlyExempt("POST", path) {
			t.Fatalf("cookie guard intercepts key owner: %s", path)
		}
	}
	var source bytes.Buffer
	if err = png.Encode(&source, image.NewNRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	edit := func(path, imageField string, mixed bool) *httptest.ResponseRecorder {
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		for name, value := range map[string]string{"model": "image-cm", "prompt": "Edit the source", "n": "1", "unknown": "ignored"} {
			if err := writer.WriteField(name, value); err != nil {
				t.Fatal(err)
			}
		}
		if imageField != "" {
			part, err := writer.CreateFormFile(imageField, "source.png")
			if err != nil {
				t.Fatal(err)
			}
			_, _ = part.Write(source.Bytes())
		}
		if mixed {
			part, err := writer.CreateFormFile("image[]", "source2.png")
			if err != nil {
				t.Fatal(err)
			}
			_, _ = part.Write(source.Bytes())
		}
		part, err := writer.CreateFormFile("unused-file", "ignored.txt")
		if err != nil {
			t.Fatal(err)
		}
		_, _ = part.Write([]byte("ignored"))
		_ = writer.Close()
		req := httptest.NewRequest("POST", path, &body)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		req.Header.Set("Authorization", "Bearer "+key.Secret)
		req.Header.Set("Idempotency-Key", "sync-test")
		response := httptest.NewRecorder()
		router.ServeHTTP(response, req)
		return response
	}
	if bad := edit("/v1/images/edits", "", false); bad.Code != 400 {
		t.Fatalf("missing source %d %s", bad.Code, bad.Body.String())
	}
	if bad := edit("/v1/images/edits", "image", true); bad.Code != 400 {
		t.Fatalf("ambiguous sources %d", bad.Code)
	}
	accepted := edit("/v1/images/edits", "image", false)
	if accepted.Code != 504 || accepted.Header().Get("X-Task-ID") == "" {
		t.Fatalf("edit submission %d %s", accepted.Code, accepted.Body.String())
	}
	editID := accepted.Header().Get("X-Task-ID")
	if editID == taskID {
		t.Fatal("edit reused generation task")
	}
	if err = db.Model(&model.Task{}).Where("id = ?", editID).Updates(map[string]any{"status": model.TaskStatusSucceeded, "result_json": `{"images":[{"resourceId":"output"}]}`}).Error; err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/v1/images/edits", "/api/v1/images/edits", "/api/openai/v1/images/edits"} {
		replayed := edit(path, "image[]", false)
		if replayed.Code != 200 || replayed.Header().Get("X-Task-ID") != editID {
			t.Fatalf("edit alias %s %d %s", path, replayed.Code, replayed.Body.String())
		}
	}
	for _, path := range []string{"/api/v1/images/edits", "/api/openai/v1/images/edits"} {
		if !storageReadOnlyExempt("POST", path) {
			t.Fatalf("cookie guard intercepts edits %s", path)
		}
	}
}
