package app

import (
	"strings"
	"testing"
)

func TestVideoCombinedReferenceCount(t *testing.T) {
	profile := &VideoCapabilityConfig{Operations: []string{"image_to_video"}, DefaultOperation: "image_to_video", Duration: VideoDurationConfig{Selection: "range", Min: 4, Max: 45, Step: 1, Default: 5}}
	profile.References.MaxImages = 50
	profile.References.MaxVideos = 10
	profile.References.MaxAudios = 10
	profile.References.MaxReferences = 50
	input := canvasGenerationInput{ReferenceImages: make([]providerMedia, 40), ReferenceVideos: make([]providerMedia, 10)}
	input.Config.VideoSeconds = "5"
	if err := validateVideoTask(profile, input); err != nil {
		t.Fatal(err)
	}
	input.ReferenceAudios = make([]providerMedia, 1)
	if err := validateVideoTask(profile, input); err == nil || !strings.Contains(err.Error(), "合计最多 50") {
		t.Fatalf("%v", err)
	}
	profile.References.MaxReferences = 0
	if err := validateVideoTask(profile, input); err != nil {
		t.Fatal(err)
	}
}
