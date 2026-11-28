package auth

import (
	"encoding/json"
	"errors"
	"strings"
	"time"

	"gorm.io/gorm"
	"yingce/backend/internal/kernel"
	"yingce/backend/internal/model"
)

const googleSettingKey = "google_oauth"

type GoogleSettingRequest struct {
	Enabled      bool   `json:"enabled"`
	ClientID     string `json:"clientId"`
	ClientSecret string `json:"clientSecret"`
	RedirectURL  string `json:"redirectUrl"`
}

type PublicGoogleSetting struct {
	Enabled         bool      `json:"enabled"`
	ClientID        string    `json:"clientId"`
	HasClientSecret bool      `json:"hasClientSecret"`
	RedirectURL     string    `json:"redirectUrl"`
	UpdatedAt       time.Time `json:"updatedAt"`
}

func (s *Service) readGoogleSetting() (*model.SystemSetting, GoogleSettingRequest, error) {
	setting, err := s.repo.SystemSetting(googleSettingKey)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		cfg := readGoogleConfig()
		return nil, GoogleSettingRequest{Enabled: cfg.enabled(), ClientID: cfg.clientID, ClientSecret: cfg.clientSecret, RedirectURL: cfg.redirectURL}, nil
	}
	if err != nil {
		return nil, GoogleSettingRequest{}, err
	}
	var value GoogleSettingRequest
	if err := json.Unmarshal([]byte(setting.ValueJSON), &value); err != nil {
		return nil, value, errors.New("Google 登录配置格式无效")
	}
	value.ClientSecret, err = s.host.DecryptSecret(value.ClientSecret)
	return setting, value, err
}

func publicGoogleSetting(setting *model.SystemSetting, value GoogleSettingRequest) *PublicGoogleSetting {
	result := &PublicGoogleSetting{Enabled: value.Enabled, ClientID: value.ClientID, HasClientSecret: value.ClientSecret != "", RedirectURL: value.RedirectURL}
	if setting != nil {
		result.UpdatedAt = setting.UpdatedAt
	}
	return result
}

func (s *Service) AdminGoogleSetting(actor *model.User) (*PublicGoogleSetting, error) {
	if err := s.host.RequireAdmin(actor); err != nil {
		return nil, err
	}
	setting, value, err := s.readGoogleSetting()
	if err != nil {
		return nil, err
	}
	return publicGoogleSetting(setting, value), nil
}

func (s *Service) UpdateGoogleSetting(actor *model.User, req GoogleSettingRequest) (*PublicGoogleSetting, error) {
	if err := s.host.RequireAdmin(actor); err != nil {
		return nil, err
	}
	currentSetting, current, err := s.readGoogleSetting()
	if err != nil {
		return nil, err
	}
	req.ClientID = strings.TrimSpace(req.ClientID)
	req.ClientSecret = strings.TrimSpace(req.ClientSecret)
	req.RedirectURL = strings.TrimSpace(req.RedirectURL)
	if req.ClientSecret == "" {
		req.ClientSecret = current.ClientSecret
	}
	if req.Enabled && (req.ClientID == "" || req.ClientSecret == "" || !validOIDCURL(req.RedirectURL)) {
		return nil, kernel.BadAuthRequest("启用 Google 登录前请填写客户端 ID、密钥和有效的 HTTPS 回调地址")
	}
	stored := req
	stored.ClientSecret, err = s.host.EncryptSecret(req.ClientSecret)
	if err != nil {
		return nil, err
	}
	encoded, err := json.Marshal(stored)
	if err != nil {
		return nil, err
	}
	setting := model.SystemSetting{Key: googleSettingKey, ValueJSON: string(encoded), UpdatedBy: actor.ID}
	if currentSetting != nil {
		setting.CreatedAt = currentSetting.CreatedAt
	}
	if err := s.repo.SaveSystemSetting(&setting); err != nil {
		return nil, err
	}
	return publicGoogleSetting(&setting, req), nil
}

func (s *Service) googleConfig() (oidcConfig, error) {
	_, value, err := s.readGoogleSetting()
	if err != nil {
		return oidcConfig{}, err
	}
	if !value.Enabled {
		return oidcConfig{}, nil
	}
	return oidcConfig{issuer: "https://accounts.google.com", clientID: value.ClientID, clientSecret: value.ClientSecret, redirectURL: value.RedirectURL}, nil
}

func (s *Service) GoogleEnabled() bool {
	cfg, err := s.googleConfig()
	return err == nil && cfg.enabled()
}
