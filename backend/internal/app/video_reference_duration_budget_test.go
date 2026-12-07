package app

import (
	"encoding/json"
	"errors"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"yingce/backend/internal/model"
)

func TestTaskReferenceBudgetMeasuresOwnedOriginals(t *testing.T) {
	requireFFmpegTools(t)
	svc, db, channel, item, profile := newVideoTokenQuoteFixture(t)
	profile.Video.References.LimitTotalDurationToOutput = true
	encoded, _ := json.Marshal(profile)
	if err := db.Model(&model.ChannelModel{}).Where("id = ?", item.ID).Update("capability_config_json", string(encoded)).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.AutoMigrate(&model.Resource{}); err != nil {
		t.Fatal(err)
	}
	svc.dataDir = t.TempDir()
	dir := filepath.Join(svc.dataDir, "resources")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	writeTestVideo(t, filepath.Join(dir, "video.mp4"), 64, 64, nil)
	if out, err := exec.Command("ffmpeg", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", "2", filepath.Join(dir, "audio.wav")).CombinedOutput(); err != nil {
		t.Fatalf("audio fixture: %v %s", err, out)
	}
	for _, r := range []model.Resource{
		{ID: "video", UserID: "quote-user", Kind: "video", Provider: "local", ObjectKey: "video.mp4", Status: model.ResourceStatusReady, DurationMs: 1},
		{ID: "audio", UserID: "quote-user", Kind: "audio", Provider: "local", ObjectKey: "audio.wav", Status: model.ResourceStatusReady, DurationMs: 1},
		{ID: "foreign", UserID: "another-user", Kind: "video", Provider: "local", ObjectKey: "video.mp4", Status: model.ResourceStatusReady},
	} {
		if err := db.Create(&r).Error; err != nil {
			t.Fatal(err)
		}
	}
	video := map[string]any{"storageKey": "resource:video", "durationMs": 1}
	input := map[string]any{"config": map[string]any{"channelId": channel.ID, "model": item.ModelKey, "videoSeconds": "5"}, "referenceVideos": []any{video}, "referenceAudios": []any{map[string]any{"storageKey": "resource:audio", "durationMs": 1}}}
	task := &model.Task{ChannelModelID: item.ID}
	if err := svc.validateTaskReferenceDurationBudget("quote-user", task, input); err != nil {
		t.Fatal(err)
	}
	input["referenceVideos"] = []any{video, video, video, video}
	if _, err := svc.taskBillingOrder("quote-user", task, input); err == nil {
		t.Fatal("forged one-millisecond durations bypassed actual combined limit")
	}
	input["referenceVideos"] = []any{map[string]any{"storageKey": "resource:foreign", "durationMs": 1}}
	if err := svc.validateTaskReferenceDurationBudget("quote-user", task, input); err == nil {
		t.Fatal("foreign resource accepted")
	}
	input["referenceVideos"] = []any{map[string]any{"url": "https://example.invalid/video.mp4", "durationMs": 1}}
	if err := svc.validateTaskReferenceDurationBudget("quote-user", task, input); err == nil {
		t.Fatal("unverified remote reference accepted")
	}
}

func TestReferenceDurationBudgetUsesMeasuredCombinedDuration(t *testing.T) {
	input := map[string]any{
		"referenceVideos": []any{map[string]any{"durationMs": 1}},
		"referenceAudios": []any{map[string]any{"durationMs": 1}},
	}
	for _, tc := range []struct {
		video, audio, output int64
		fail                 bool
	}{
		{2001, 2999, 5000, false},
		{2001, 3000, 5000, true},
		{5001, 1, 5000, true},
		{0, 1, 5000, true},
		{1, math.MaxInt64, 5000, true},
	} {
		err := checkReferenceDurationBudget(input, tc.output, func(kind string, media map[string]any) (int64, error) {
			if kind == "video" {
				return tc.video, nil
			}
			return tc.audio, nil
		})
		if (err != nil) != tc.fail {
			t.Fatalf("%+v: %v", tc, err)
		}
	}
	errProbe := errors.New("probe failed")
	if err := checkReferenceDurationBudget(input, 5000, func(string, map[string]any) (int64, error) { return 0, errProbe }); !errors.Is(err, errProbe) {
		t.Fatalf("probe failure not propagated: %v", err)
	}
}

func TestReferenceDurationBudgetCountsRepeatedMediaAndAudioOnly(t *testing.T) {
	media := map[string]any{"storageKey": "resource:same", "durationMs": 1}
	for _, field := range []string{"referenceVideos", "referenceAudios"} {
		calls := 0
		err := checkReferenceDurationBudget(map[string]any{field: []any{media, media}}, 5000, func(string, map[string]any) (int64, error) { calls++; return 3000, nil })
		if err == nil || calls != 2 {
			t.Fatalf("duplicate %s not counted: %d %v", field, calls, err)
		}
	}
}
