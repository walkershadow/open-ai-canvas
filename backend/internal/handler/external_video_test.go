package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"github.com/gin-gonic/gin"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"mime/multipart"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"yingce/backend/internal/database"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
	"yingce/backend/internal/service"
)

func TestExternalVideoHTTPCompatibilityAndIsolation(t *testing.T) {
	t.Setenv("REDIS_URL", "")
	gin.SetMode(gin.TestMode)
	dir := t.TempDir()
	db, err := gorm.Open(sqlite.Open(filepath.Join(dir, "video.db")), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	if err = database.MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	capability := service.DefaultModelCapabilityConfigForModel(string(model.ChannelInterfaceVolcengineArkVideo), "seedance-test")
	encoded, _ := json.Marshal(capability)
	for _, row := range []any{
		&model.UserGroup{ID: "default-group", Code: model.DefaultUserGroupCode, Name: "default", RatioBasisPoints: 10000, PointsPerUSD: 100000000, PointsPerCNY: 100000000, AllChannels: true},
		&model.User{ID: "user", Username: "user", Role: model.UserRoleUser, Status: model.UserStatusActive},
		&model.User{ID: "other", Username: "other", Role: model.UserRoleUser, Status: model.UserStatusActive},
		&model.ModelChannel{ID: "channel", Scope: model.ChannelScopeSystem, Enabled: true, Name: "test"},
		&model.ChannelModel{ID: "video-cm", ChannelID: "channel", ModelKey: "seedance-test", Capability: "video", Protocol: model.ChannelInterfaceVolcengineArkVideo, CapabilityConfigJSON: string(encoded), Enabled: true, PriceConfigured: true, BillingMode: "per_second"},
		&model.ChannelModelPriceTier{ID: "tier", ChannelModelID: "video-cm", SelectorJSON: "{}", SelectorKey: "{}", BillingMode: "per_second", UnitPriceMicrocredits: 1, Enabled: true, PriceConfigured: true},
		&model.CreditAccount{UserID: "user", AvailableMicrocredits: 1000},
	} {
		if err = db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	svc := service.New(repository.New(db), dir)
	// No StartWorker: this suite cannot submit to any generation provider.
	t.Cleanup(func() { svc.Close(); sqlDB, _ := db.DB(); _ = sqlDB.Close() })
	router := gin.New()
	RegisterExternalVideoRoutes(router.Group("/v1"), svc, false)
	RegisterExternalVideoRoutes(router.Group("/api/v1"), svc, true)
	RegisterExternalVideoRoutes(router.Group("/api/openai/v1"), svc, false)
	key, err := svc.CreateExternalAPIKey(context.Background(), "user", service.CreateExternalAPIKeyRequest{Name: "video", Scopes: []string{"tasks:write", "tasks:read"}})
	if err != nil {
		t.Fatal(err)
	}
	other, err := svc.CreateExternalAPIKey(context.Background(), "other", service.CreateExternalAPIKeyRequest{Name: "other", Scopes: []string{"tasks:read"}})
	if err != nil {
		t.Fatal(err)
	}
	send := func(method, path, body, contentType, token, idem string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", contentType)
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		if idem != "" {
			req.Header.Set("Idempotency-Key", idem)
		}
		out := httptest.NewRecorder()
		router.ServeHTTP(out, req)
		return out
	}
	body := `{"model":"video-cm","prompt":"test","seconds":"6","unknown":true}`
	if out := send("POST", "/v1/videos", body, "application/json", "", "test"); out.Code != 401 || !strings.Contains(out.Body.String(), "invalid_api_key") {
		t.Fatalf("anonymous: %d %s", out.Code, out.Body.String())
	}
	first := send("POST", "/v1/videos", body, "application/json", key.Secret, "test")
	if first.Code != 200 {
		t.Fatalf("create: %d %s", first.Code, first.Body.String())
	}
	var video service.ExternalVideo
	if err = json.Unmarshal(first.Body.Bytes(), &video); err != nil {
		t.Fatal(err)
	}
	if video.ID == "" || video.Seconds != "6" || first.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("response %+v", video)
	}
	for _, path := range []string{"/api/v1/videos", "/api/openai/v1/videos"} {
		out := send("POST", path, body, "application/json", key.Secret, "test")
		if out.Code != 200 || !strings.Contains(out.Body.String(), video.ID) {
			t.Fatalf("alias %s: %d %s", path, out.Code, out.Body.String())
		}
		var raw map[string]any
		_ = json.Unmarshal(out.Body.Bytes(), &raw)
		if path == "/api/v1/videos" {
			if raw["seconds"] != float64(6) {
				t.Fatal("legacy seconds not numeric")
			}
		} else if raw["seconds"] != "6" {
			t.Fatal("standard seconds not string")
		}
	}
	var buffer bytes.Buffer
	writer := multipart.NewWriter(&buffer)
	for name, value := range map[string]string{"model": "video-cm", "prompt": "test", "seconds": "6", "unknown": "ignored"} {
		_ = writer.WriteField(name, value)
	}
	file, _ := writer.CreateFormFile("unknown_file", "ignore.png")
	_, _ = file.Write([]byte("not a reference"))
	_ = writer.Close()
	out := send("POST", "/v1/videos", buffer.String(), writer.FormDataContentType(), key.Secret, "test")
	if out.Code != 200 || !strings.Contains(out.Body.String(), video.ID) {
		t.Fatalf("multipart replay: %d %s", out.Code, out.Body.String())
	}
	if out = send("GET", "/v1/videos/"+video.ID, "", "", other.Secret, ""); out.Code != 404 {
		t.Fatalf("cross account: %d", out.Code)
	}
	if out = send("GET", "/v1/videos/"+video.ID+"/content", "", "", key.Secret, ""); out.Code != 409 || !strings.Contains(out.Body.String(), "video_not_ready") {
		t.Fatalf("pending content: %d %s", out.Code, out.Body.String())
	}
	if out = send("POST", "/v1/videos", strings.Replace(body, "test", "changed", 1), "application/json", key.Secret, "test"); out.Code != 409 {
		t.Fatalf("conflict: %d", out.Code)
	}
	if out = send("POST", "/v1/videos", `{"prompt":"test"}`, "application/json", key.Secret, ""); out.Code != 400 {
		t.Fatalf("missing model: %d", out.Code)
	}
	if out = send("POST", "/v1/videos", body+`{}`, "application/json", key.Secret, ""); out.Code != 400 {
		t.Fatalf("trailing JSON: %d", out.Code)
	}
	db.Model(&model.Task{}).Where("id = ?", video.ID).Updates(map[string]any{"status": model.TaskStatusFailed, "error": "private upstream details"})
	out = send("GET", "/api/v1/videos/"+video.ID, "", "", key.Secret, "")
	if out.Code != 200 || !strings.Contains(out.Body.String(), `"status":"failed"`) || strings.Contains(out.Body.String(), "private upstream") {
		t.Fatalf("failure query: %d %s", out.Code, out.Body.String())
	}
	if err = os.MkdirAll(filepath.Join(dir, "resources"), 0700); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(dir, "resources", "fixture.mp4"), []byte("synthetic-video"), 0600); err != nil {
		t.Fatal(err)
	}
	if err = db.Create(&model.Resource{ID: "output", UserID: "user", Kind: "video", Status: model.ResourceStatusReady, Provider: "local", ObjectKey: "fixture.mp4", MimeType: "video/mp4", Size: 15}).Error; err != nil {
		t.Fatal(err)
	}
	if err = db.Model(&model.Task{}).Where("id = ?", video.ID).Updates(map[string]any{"status": model.TaskStatusSucceeded, "result_json": `{"video":{"resourceId":"output","url":"https://provider.invalid/secret"}}`, "completed_at": time.Now().UTC()}).Error; err != nil {
		t.Fatal(err)
	}
	out = send("GET", "/api/v1/videos/"+video.ID, "", "", key.Secret, "")
	if out.Code != 200 || !strings.Contains(out.Body.String(), `"video_url":"http://example.com/v1/videos/`+video.ID+`/content"`) || strings.Contains(out.Body.String(), "provider.invalid") {
		t.Fatalf("completed DTO: %d %s", out.Code, out.Body.String())
	}
	out = send("GET", "/v1/videos/"+video.ID+"/content?access=1", "", "", key.Secret, "")
	if out.Code != 200 || out.Body.String() != "synthetic-video" {
		t.Fatalf("content: %d %s", out.Code, out.Body.String())
	}
	var count int64
	db.Model(&model.Task{}).Where("type = ?", "canvas_video").Count(&count)
	if count != 1 {
		t.Fatalf("duplicate tasks: %d", count)
	}
	account, err := repository.New(db).CreditAccount("user")
	if err != nil || account.ReservedMicrocredits != 6 || account.AvailableMicrocredits != 994 {
		t.Fatalf("wallet: %+v %v", account, err)
	}
}
