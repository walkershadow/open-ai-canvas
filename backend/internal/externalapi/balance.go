package externalapi

import (
	"time"
	"yingce/backend/internal/repository"
)

func (s *Service) Balance(p *Principal) (*repository.CreditBalance, error) {
	if err := s.requirePrincipal(p, "balance:read"); err != nil {
		return nil, err
	}
	return s.repo.CreditBalance(p.UserID, time.Time{})
}
