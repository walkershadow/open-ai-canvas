package app

import (
	"encoding/json"
	"errors"
	"gorm.io/gorm"
	"time"
	"yingce/backend/internal/kernel"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

func (s *Service) AdminDailyGrantPolicy(actor *model.User) (*model.DailyGrantPolicy, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	return s.repo.LatestDailyGrantPolicy()
}

func (s *Service) UpdateDailyGrantPolicy(actor *model.User, req model.DailyGrantPolicy) (*model.DailyGrantPolicy, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	if req.Enabled {
		return nil, BadAuthRequest("每日发放尚未开放；仅支持保存关闭状态的配置")
	}
	if req.Timezone != "UTC" || req.Version < 0 || req.Version >= 1<<53 || req.AmountMicrocredits < 0 || req.AmountMicrocredits > 100_000*CreditScale {
		return nil, BadAuthRequest("受限额度配置无效；时区必须为 UTC，额度范围为 0–100000 积分")
	}
	if len(req.Capabilities) > 4 || len(req.ModelIDs) > 200 {
		return nil, BadAuthRequest("受限范围超过上限")
	}
	seen := map[string]bool{}
	for _, capability := range req.Capabilities {
		if seen[capability] || (capability != "video" && capability != "image" && capability != "text" && capability != "audio") {
			return nil, BadAuthRequest("受限能力无效或重复")
		}
		seen[capability] = true
	}
	seen = map[string]bool{}
	for _, id := range req.ModelIDs {
		if id == "" || seen[id] {
			return nil, BadAuthRequest("模型 ID 无效或重复")
		}
		seen[id] = true
		item, err := s.repo.ChannelModel(id)
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, BadAuthRequest("指定模型不存在")
			}
			return nil, err
		}
		if len(req.Capabilities) > 0 {
			matches := false
			for _, c := range req.Capabilities {
				if string(item.Capability) == c {
					matches = true
				}
			}
			if !matches {
				return nil, BadAuthRequest("指定模型不属于所选能力范围")
			}
		}
	}
	now := time.Now().UTC()
	policy := model.DailyGrantPolicy{ID: kernel.NewID(), Version: req.Version + 1, Timezone: "UTC", AmountMicrocredits: req.AmountMicrocredits, Capabilities: req.Capabilities, ModelIDs: req.ModelIDs, EffectiveFrom: now.Truncate(24 * time.Hour).Add(24 * time.Hour), CreatedAt: now}
	if policy.Capabilities == nil {
		policy.Capabilities = []string{}
	}
	if policy.ModelIDs == nil {
		policy.ModelIDs = []string{}
	}
	metadata, err := json.Marshal(policy)
	if err != nil {
		return nil, err
	}
	audit := model.AdminAuditEvent{ID: kernel.NewID(), ActorUserID: actor.ID, Action: "daily_grant_policy.update", TargetType: "daily_grant_policy", TargetID: policy.ID, Summary: "保存受限额度配置（未启用）", MetadataJSON: string(metadata), CreatedAt: now}
	if err = s.repo.CreateDailyGrantPolicy(&policy, &audit); errors.Is(err, repository.ErrDailyGrantPolicyConflict) {
		return nil, kernel.NewAppError(409, "配置已更新，请重新读取后保存")
	} else if err != nil {
		return nil, err
	}
	return &policy, nil
}
