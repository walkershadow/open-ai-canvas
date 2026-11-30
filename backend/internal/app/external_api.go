package app

import (
	"context"
	"encoding/json"
	"errors"
	"gorm.io/gorm"
	"yingce/backend/internal/assets"
	"yingce/backend/internal/externalapi"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

type CreateExternalAPIKeyRequest = externalapi.CreateKeyRequest
type CreatedExternalAPIKey = externalapi.CreatedKey
type ExternalAPIPrincipal = externalapi.Principal
type ExternalRequestStatus = externalapi.RequestStatus
type ExternalEffectiveInput = externalapi.EffectiveInput
type ExternalInputReference = externalapi.InputReference
type ExternalPrepareTask = externalapi.PrepareTask
type ExternalCreditBalance = repository.CreditBalance

func (s *Service) ExternalBalance(ctx context.Context, p *ExternalAPIPrincipal) (*ExternalCreditBalance, error) {
	return externalapi.New(s.repo.WithContext(ctx)).Balance(p)
}

func (s *Service) SubmitExternalTask(ctx context.Context, p *ExternalAPIPrincipal, operation string, idem *string, input ExternalEffectiveInput, source string, prepare ExternalPrepareTask) (*ExternalRequestStatus, bool, error) {
	result, created, err := externalapi.New(s.repo.WithContext(ctx)).Submit(p, operation, idem, input, source, prepare)
	if err == nil && created {
		s.wakeTaskDispatcher()
	}
	return result, created, err
}

func (s *Service) RecoverExternalRequest(ctx context.Context, p *ExternalAPIPrincipal, operation, idem string) (*ExternalRequestStatus, error) {
	result, err := externalapi.New(s.repo.WithContext(ctx)).Recover(p, operation, idem)
	if err != nil || result.Status != model.TaskStatusSucceeded {
		return result, err
	}
	task, err := s.repo.WithContext(ctx).TaskForUser(p.UserID, result.TaskID)
	if err != nil {
		return nil, err
	}
	var output any
	if json.Unmarshal([]byte(task.ResultJSON), &output) != nil {
		return result, nil
	}
	// Only persisted owned resources can yield result URLs. Never echo provider
	// URLs, input JSON, text drafts or raw error messages from the task.
	for _, id := range externalResultResourceIDs(output) {
		resource, err := s.repo.WithContext(ctx).ResourceForUser(p.UserID, id)
		if errors.Is(err, gorm.ErrRecordNotFound) {
			continue
		}
		if err != nil {
			return nil, err
		}
		if resource.Status != "ready" {
			continue
		}
		access, err := s.resolveResourceAccess(resource, ResourceAccessOptions{Purpose: assets.PurposeCopy, Variant: assets.VariantOriginal})
		if err != nil {
			return nil, err
		}
		result.ResultURL = access.URL
		break
	}
	return result, nil
}

func externalResultResourceIDs(output any) []string {
	switch item := output.(type) {
	case []any:
		var ids []string
		for _, child := range item {
			ids = append(ids, externalResultResourceIDs(child)...)
		}
		return ids
	case map[string]any:
		if id, ok := item["resourceId"].(string); ok && id != "" {
			return []string{id}
		}
		var ids []string
		for _, key := range []string{"images", "video", "image", "data", "output"} {
			ids = append(ids, externalResultResourceIDs(item[key])...)
		}
		return ids
	}
	return nil
}

func (s *Service) CreateExternalAPIKey(ctx context.Context, userID string, req CreateExternalAPIKeyRequest) (*CreatedExternalAPIKey, error) {
	return externalapi.New(s.repo.WithContext(ctx)).Create(userID, req)
}

func (s *Service) ExternalAPIKeys(ctx context.Context, userID string) ([]model.ExternalAPIKey, error) {
	return externalapi.New(s.repo.WithContext(ctx)).List(userID)
}

func (s *Service) RevokeExternalAPIKey(ctx context.Context, userID, id string) error {
	return externalapi.New(s.repo.WithContext(ctx)).Revoke(userID, id)
}

func (s *Service) UpdateExternalAPIKeyScopes(ctx context.Context, userID, id string, scopes []string) error {
	return externalapi.New(s.repo.WithContext(ctx)).UpdateScopes(userID, id, scopes)
}

func (s *Service) AuthorizeExternalAPI(ctx context.Context, header, scope string) (*ExternalAPIPrincipal, error) {
	return externalapi.New(s.repo.WithContext(ctx)).Authorize(header, scope)
}
