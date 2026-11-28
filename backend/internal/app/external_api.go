package app

import (
	"context"
	"yingce/backend/internal/externalapi"
	"yingce/backend/internal/model"
)

type CreateExternalAPIKeyRequest = externalapi.CreateKeyRequest
type CreatedExternalAPIKey = externalapi.CreatedKey
type ExternalAPIPrincipal = externalapi.Principal

func (s *Service) CreateExternalAPIKey(ctx context.Context, userID string, req CreateExternalAPIKeyRequest) (*CreatedExternalAPIKey, error) {
	return externalapi.New(s.repo.WithContext(ctx)).Create(userID, req)
}

func (s *Service) ExternalAPIKeys(ctx context.Context, userID string) ([]model.ExternalAPIKey, error) {
	return externalapi.New(s.repo.WithContext(ctx)).List(userID)
}

func (s *Service) RevokeExternalAPIKey(ctx context.Context, userID, id string) error {
	return externalapi.New(s.repo.WithContext(ctx)).Revoke(userID, id)
}

func (s *Service) AuthorizeExternalAPI(ctx context.Context, header, scope string) (*ExternalAPIPrincipal, error) {
	return externalapi.New(s.repo.WithContext(ctx)).Authorize(header, scope)
}
