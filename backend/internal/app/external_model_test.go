package app

import (
	"context"
	"errors"
	"testing"

	"yingce/backend/internal/kernel"
	"yingce/backend/internal/model"
)

func TestExternalProductModelResolution(t *testing.T) {
	s, db, _ := agentMediaFixture(t)
	ctx := context.Background()
	if err := db.Model(&model.ChannelModel{}).Where("id = ?", "video-cm").Updates(map[string]any{"provider_model_key": "upstream-only", "display_name": "display-only"}).Error; err != nil {
		t.Fatal(err)
	}
	for _, value := range []string{"video-cm", "seedance-test"} {
		got, err := s.resolveExternalModel(ctx, "user", value, "video")
		if err != nil || got.ID != "video-cm" || got.ProviderModelKey != "upstream-only" {
			t.Fatalf("resolve %s: %+v %v", value, got, err)
		}
	}
	for _, value := range []string{"upstream-only", "display-only", "text-test"} {
		if _, err := s.resolveExternalModel(ctx, "user", value, "video"); err == nil {
			t.Fatalf("unexpected match: %s", value)
		}
	}
	for _, row := range []any{
		&model.ModelChannel{ID: "second", Scope: model.ChannelScopeSystem, Enabled: true},
		&model.ChannelModel{ID: "second-video", ChannelID: "second", ModelKey: "seedance-test", Capability: "video", Enabled: true},
	} {
		if err := db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	_, err := s.resolveExternalModel(ctx, "user", "seedance-test", "video")
	var appErr *kernel.AppError
	if !errors.As(err, &appErr) || appErr.Reason != kernel.ReasonAmbiguousModel {
		t.Fatalf("expected ambiguity: %v", err)
	}
	if got, err := s.resolveExternalModel(ctx, "user", "video-cm", "video"); err != nil || got.ID != "video-cm" {
		t.Fatalf("explicit ID: %+v %v", got, err)
	}
	var group model.UserGroup
	if err := db.Where("code = ?", model.DefaultUserGroupCode).First(&group).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&group).Update("all_channels", false).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.UserGroupChannel{GroupID: group.ID, ChannelID: "channel"}).Error; err != nil {
		t.Fatal(err)
	}
	s.invalidateUserGroups()
	if got, err := s.resolveExternalModel(ctx, "user", "seedance-test", "video"); err != nil || got.ID != "video-cm" {
		t.Fatalf("invisible duplicate: %+v %v", got, err)
	}
	if err := db.Model(&group).Update("all_channels", true).Error; err != nil {
		t.Fatal(err)
	}
	s.invalidateUserGroups()
	for _, column := range []string{"enabled", "deleted_at"} {
		if column == "enabled" {
			if err := db.Model(&model.ModelChannel{}).Where("id = ?", "second").Update("enabled", false).Error; err != nil {
				t.Fatal(err)
			}
		} else {
			if err := db.Model(&model.ModelChannel{}).Where("id = ?", "second").Update("enabled", true).Error; err != nil {
				t.Fatal(err)
			}
			if err := db.Delete(&model.ChannelModel{ID: "second-video"}).Error; err != nil {
				t.Fatal(err)
			}
		}
		if got, err := s.resolveExternalModel(ctx, "user", "seedance-test", "video"); err != nil || got.ID != "video-cm" {
			t.Fatalf("excluded duplicate %s: %+v %v", column, got, err)
		}
	}
}
