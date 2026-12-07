package app

import (
	"context"
	"fmt"
	"math"
	"strconv"
	"strings"

	"yingce/backend/internal/model"
)

// Run before credit feature checks as the media constraint also applies to free
// tasks and retries. Read the policy from the server-owned model, not the input.
func (s *Service) validateTaskReferenceDurationBudget(userID string, task *model.Task, input map[string]any) error {
	videos, _ := input["referenceVideos"].([]any)
	audios, _ := input["referenceAudios"].([]any)
	if len(videos)+len(audios) == 0 {
		return nil
	}
	config, _ := input["config"].(map[string]any)
	if config == nil {
		return nil
	}
	var item *model.ChannelModel
	var err error
	if task.ChannelModelID != "" {
		item, err = s.repo.ChannelModel(task.ChannelModelID)
	} else if channelID := strings.TrimSpace(stringValue(config["channelId"])); channelID != "" {
		item, err = s.repo.ChannelModelByKey(channelID, strings.TrimPrefix(strings.TrimSpace(stringValue(config["model"])), "models/"))
	} else {
		return nil
	}
	if err != nil {
		return err
	}
	if item.Capability != "video" {
		return nil
	}
	profile, err := normalizedChannelModelCapability(item, s.protocolRegistry())
	if err != nil {
		return err
	}
	if profile == nil || profile.Video == nil || !profile.Video.References.LimitTotalDurationToOutput {
		return nil
	}
	seconds, err := strconv.ParseInt(fmt.Sprint(config["videoSeconds"]), 10, 64)
	if err != nil || seconds <= 0 || seconds > math.MaxInt64/1000 {
		return BadAuthRequest("输出时长无效，无法校验参考素材时长")
	}
	return checkReferenceDurationBudget(input, seconds*1000, func(kind string, media map[string]any) (int64, error) {
		id := referenceVideoResourceID(media)
		if id == "" {
			return 0, BadAuthRequest("参考视频或音频须保存到资源库后才能核验实际时长")
		}
		resource, err := s.repo.ResourceForUser(userID, id)
		if err != nil || resource == nil || resource.Status != model.ResourceStatusReady || resource.Kind != kind {
			return 0, BadAuthRequest("参考素材不存在、类型不符或尚未就绪")
		}
		info, err := s.probeStoredResourceMedia(context.Background(), resource)
		if err != nil || info.DurationMs <= 0 {
			return 0, BadAuthRequest("无法核验参考素材实际时长，请重新上传后再试")
		}
		return info.DurationMs, nil
	})
}

func checkReferenceDurationBudget(input map[string]any, outputMillis int64, measure func(string, map[string]any) (int64, error)) error {
	remaining := outputMillis
	for _, group := range []struct{ field, kind string }{{"referenceVideos", "video"}, {"referenceAudios", "audio"}} {
		references, _ := input[group.field].([]any)
		for _, raw := range references {
			media, ok := raw.(map[string]any)
			if !ok {
				return BadAuthRequest("参考素材格式无效")
			}
			millis, err := measure(group.kind, media)
			if err != nil {
				return err
			}
			if millis <= 0 || millis > remaining {
				return BadAuthRequest("参考视频与参考音频的实际总时长不能超过输出时长")
			}
			remaining -= millis
		}
	}
	return nil
}
