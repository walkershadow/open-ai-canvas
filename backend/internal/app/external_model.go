package app

import (
	"context"
	"errors"
	"strings"

	"gorm.io/gorm"
	"yingce/backend/internal/kernel"
	"yingce/backend/internal/model"
)

// API IDs pin a channel record. Product keys resolve only among enabled system
// models visible to this account and never match provider IDs or display names.
func (s *Service) resolveExternalModel(ctx context.Context, userID, value, capability string) (*model.ChannelModel, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return nil, BadAuthRequest("model is required")
	}
	repo := s.repo.WithContext(ctx)
	item, err := repo.ChannelModel(value)
	if err == nil {
		return item, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}
	access, err := s.userGroupAccess(userID)
	if err != nil {
		return nil, err
	}
	candidates, err := repo.SystemChannelModelsByProductKey(value, capability)
	if err != nil {
		return nil, err
	}
	var selected string
	for _, candidate := range candidates {
		if !access.allowsChannel(candidate.ChannelID) {
			continue
		}
		if selected != "" {
			err := kernel.BadAuthRequest("product model identifier matches multiple available models; use an API ID from the model catalog")
			err.Reason = kernel.ReasonAmbiguousModel
			return nil, err
		}
		selected = candidate.ID
	}
	if selected == "" {
		return nil, BadAuthRequest("unknown model ID or product model identifier")
	}
	return repo.ChannelModel(selected)
}
