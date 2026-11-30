package externalapi

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"yingce/backend/internal/kernel"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

var validScopes = []string{"models:read", "tasks:read", "tasks:write", "assets:write", "balance:read", "payments:read", "payments:write"}

type CreateKeyRequest struct {
	Name      string     `json:"name"`
	Scopes    []string   `json:"scopes"`
	ExpiresAt *time.Time `json:"expiresAt"`
}

type CreatedKey struct {
	Key    model.ExternalAPIKey `json:"key"`
	Secret string               `json:"secret"`
}

type Principal struct {
	UserID   string
	APIKeyID string
	Scopes   []string
}

type Service struct{ repo *repository.Repository }

func New(repo *repository.Repository) *Service { return &Service{repo: repo} }

func (s *Service) activeUser(id string) error {
	if id == "" {
		return kernel.Unauthorized("请先登录")
	}
	u, err := s.repo.User(id)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return kernel.Unauthorized("用户不存在或已禁用")
	}
	if err != nil {
		return err
	}
	if u.Status != model.UserStatusActive {
		return kernel.Unauthorized("用户不存在或已禁用")
	}
	return nil
}

func (s *Service) Create(userID string, req CreateKeyRequest) (*CreatedKey, error) {
	if err := s.activeUser(userID); err != nil {
		return nil, err
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" || utf8.RuneCountInString(req.Name) > 80 {
		return nil, kernel.BadAuthRequest("密钥名称须为 1–80 个字符")
	}
	scopes, err := normalizeScopes(req.Scopes)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	if req.ExpiresAt != nil && !req.ExpiresAt.After(now) {
		return nil, kernel.BadAuthRequest("有效期必须晚于当前时间")
	}
	var bytes [32]byte
	if _, err := rand.Read(bytes[:]); err != nil {
		return nil, err
	}
	secret := "yc_" + hex.EncodeToString(bytes[:])
	hash := sha256.Sum256([]byte(secret))
	key := model.ExternalAPIKey{ID: uuid.NewString(), UserID: userID, Name: req.Name, KeyHash: hex.EncodeToString(hash[:]), Prefix: secret[:11], Scopes: scopes, ExpiresAt: req.ExpiresAt}
	if err := s.repo.CreateExternalAPIKey(&key); err != nil {
		return nil, err
	}
	return &CreatedKey{Key: key, Secret: secret}, nil
}

func normalizeScopes(input []string) ([]string, error) {
	if len(input) == 0 || len(input) > len(validScopes) {
		return nil, kernel.BadAuthRequest("请选择有效的密钥权限")
	}
	scopes := slices.Clone(input)
	for _, scope := range scopes {
		if !slices.Contains(validScopes, scope) {
			return nil, kernel.BadAuthRequest("不支持的密钥权限")
		}
	}
	slices.Sort(scopes)
	return slices.Compact(scopes), nil
}

func (s *Service) UpdateScopes(userID, id string, input []string) error {
	if err := s.activeUser(userID); err != nil {
		return err
	}
	scopes, err := normalizeScopes(input)
	if err != nil {
		return err
	}
	err = s.repo.UpdateExternalAPIKeyScopes(userID, id, scopes)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return kernel.NotFound("密钥不存在或已撤销")
	}
	return err
}

func (s *Service) List(userID string) ([]model.ExternalAPIKey, error) {
	if err := s.activeUser(userID); err != nil {
		return nil, err
	}
	return s.repo.ExternalAPIKeys(userID)
}

func (s *Service) Revoke(userID, id string) error {
	if err := s.activeUser(userID); err != nil {
		return err
	}
	err := s.repo.RevokeExternalAPIKey(userID, id, time.Now().UTC())
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return kernel.NotFound("密钥不存在")
	}
	return err
}

// Authorization is explicit on every call. Cookie authentication never falls
// back to this method, and credentials are never forwarded to a provider.
func (s *Service) Authorize(header, scope string) (*Principal, error) {
	if !slices.Contains(validScopes, scope) {
		return nil, kernel.Forbidden("未配置外部接口权限")
	}
	p, err := s.Authenticate(header)
	if err != nil {
		return nil, err
	}
	if !slices.Contains(p.Scopes, scope) {
		return nil, kernel.Forbidden("API Key 缺少所需权限")
	}
	return p, nil
}

// Authenticate is for protocol discovery. Business operations still require a scope.
func (s *Service) Authenticate(header string) (*Principal, error) {
	parts := strings.Fields(header)
	if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") || len(parts[1]) != 67 || !strings.HasPrefix(parts[1], "yc_") {
		return nil, kernel.Unauthorized("无效或已失效的 API Key")
	}
	if _, err := hex.DecodeString(parts[1][3:]); err != nil {
		return nil, kernel.Unauthorized("无效或已失效的 API Key")
	}
	hash := sha256.Sum256([]byte(parts[1]))
	now := time.Now().UTC()
	key, err := s.repo.ActiveExternalAPIKey(hex.EncodeToString(hash[:]), now)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, kernel.Unauthorized("无效或已失效的 API Key")
	}
	if err != nil {
		return nil, err
	}
	if err := s.activeUser(key.UserID); err != nil {
		return nil, err
	}
	if err := s.repo.TouchExternalAPIKey(key.ID, now); err != nil {
		return nil, err
	}
	return &Principal{UserID: key.UserID, APIKeyID: key.ID, Scopes: slices.Clone(key.Scopes)}, nil
}
