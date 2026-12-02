package app

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"gorm.io/gorm"
	"yingce/backend/internal/balancemigration"
	"yingce/backend/internal/model"
	"yingce/backend/internal/outbound"
	"yingce/backend/internal/repository"
)

type migrationConfig struct {
	enabled                                  bool
	source, destination, base, keyID, secret string
}

func balanceMigrationConfig() (migrationConfig, error) {
	c := migrationConfig{enabled: os.Getenv("CANVAS_BALANCE_MIGRATION_ENABLED") == "true", source: os.Getenv("CANVAS_BALANCE_MIGRATION_SOURCE_SITE"), destination: os.Getenv("CANVAS_BALANCE_MIGRATION_SITE"), base: strings.TrimRight(os.Getenv("CANVAS_BALANCE_MIGRATION_SOURCE_URL"), "/"), keyID: os.Getenv("CANVAS_BALANCE_MIGRATION_KEY_ID")}
	var keys map[string]string
	if json.Unmarshal([]byte(os.Getenv("CANVAS_BALANCE_MIGRATION_KEYS")), &keys) != nil {
		return c, errors.New("migration is not configured")
	}
	c.secret = keys[c.keyID]
	u, err := url.Parse(c.base)
	if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || u.Path != "" || c.source == "" || c.destination == "" || c.source == c.destination || c.keyID == "" || len(c.secret) < 32 {
		return c, errors.New("migration is not configured")
	}
	return c, nil
}

type BalanceMigrationView struct {
	Enabled     bool                               `json:"enabled"`
	Eligibility *model.BalanceMigrationEligibility `json:"eligibility"`
	Migrations  []model.BalanceMigration           `json:"migrations"`
}

func (s *Service) BalanceMigrations(actor *model.User) (*BalanceMigrationView, error) {
	if actor == nil || actor.Status != model.UserStatusActive {
		return nil, Unauthorized("请先登录")
	}
	e, rows, err := s.repo.BalanceMigrationState(actor.ID)
	if err != nil {
		return nil, err
	}
	c, econfig := balanceMigrationConfig()
	return &BalanceMigrationView{Enabled: econfig == nil && c.enabled, Eligibility: e, Migrations: rows}, nil
}

func (s *Service) BeginBalanceMigration(actor *model.User) (map[string]any, error) {
	if actor == nil || actor.Status != model.UserStatusActive {
		return nil, Unauthorized("请先登录")
	}
	c, err := balanceMigrationConfig()
	if err != nil || !c.enabled {
		return nil, Forbidden("余额迁移尚未开放")
	}
	state := make([]byte, 32)
	if _, err = rand.Read(state); err != nil {
		return nil, err
	}
	token := hex.EncodeToString(state)
	row := model.BalanceMigration{ID: newID(), UserID: actor.ID, SourceSite: c.source, DestinationSite: c.destination, StateHash: balancemigration.Digest([]byte(token)), AuthorizationExpiresAt: time.Now().UTC().Add(15 * time.Minute)}
	if err = s.repo.BeginBalanceMigration(&row); err != nil {
		return nil, migrationError(err)
	}
	query := url.Values{"migration_id": {row.ID}, "destination_site": {c.destination}, "destination_user_id": {actor.ID}, "state": {token}}
	return map[string]any{"migration": row, "state": token, "authorizationUrl": c.base + "/migrations/authorize?" + query.Encode()}, nil
}

type migrationSourceResponse struct {
	Status       string                         `json:"status"`
	SourceUserID string                         `json:"source_user_id"`
	BindingID    string                         `json:"binding_id"`
	Ticket       string                         `json:"ticket"`
	Snapshot     model.BalanceMigrationSnapshot `json:"snapshot"`
	SnapshotHash string                         `json:"snapshot_hash"`
	SyncStatus   string                         `json:"sync_status"`
}

var errMigrationNotReserved = errors.New("source migration not reserved")

func (s *Service) migrationSourceCall(ctx context.Context, c migrationConfig, method, path string, payload any) (*migrationSourceResponse, error) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	if method == http.MethodGet {
		raw = nil
	}
	if _, err = outbound.ValidateOutboundURL(c.base + path); err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, method, c.base+path, bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	timestamp := strconv.FormatInt(time.Now().Unix(), 10)
	nonce := newID()
	req.Header.Set("Content-Type", "application/json")
	for name, value := range map[string]string{"Key-ID": c.keyID, "Timestamp": timestamp, "Nonce": nonce, "Sender": c.destination, "Receiver": c.source} {
		req.Header.Set("X-Migration-"+name, value)
	}
	req.Header.Set("X-Migration-Signature", balancemigration.Sign(c.secret, "request", method, path, timestamp, nonce, c.keyID, c.destination, c.source, raw))
	client := outbound.OutboundHTTPClient(30 * time.Second)
	if s.balanceMigrationClient != nil {
		copy := *s.balanceMigrationClient
		client = &copy
	}
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	res, err := client.Do(req)
	if err != nil {
		return nil, errors.New("source migration request failed; retry the same migration")
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 65537))
	if err != nil || len(body) > 65536 {
		return nil, errors.New("invalid source response")
	}
	want := balancemigration.Sign(c.secret, "response:"+strconv.Itoa(res.StatusCode), method, path, timestamp, nonce, c.keyID, c.source, c.destination, body)
	if !hmac.Equal([]byte(want), []byte(res.Header.Get("X-Migration-Signature"))) {
		return nil, errors.New("invalid source response signature")
	}
	if method == http.MethodGet && res.StatusCode == 404 {
		return nil, errMigrationNotReserved
	}
	if res.StatusCode != 200 {
		return nil, errors.New("source migration is not ready; retry the same migration")
	}
	var result migrationSourceResponse
	if json.Unmarshal(body, &result) != nil {
		return nil, errors.New("invalid source migration response")
	}
	return &result, nil
}

func migrationError(err error) error {
	if errors.Is(err, repository.ErrMigrationConflict) {
		return NewAppError(409, "迁移状态或授权已变化，请刷新后重试")
	}
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return NotFound("迁移记录不存在")
	}
	return err
}

func (s *Service) AuthorizeBalanceMigration(ctx context.Context, actor *model.User, id, state, code string) (*model.BalanceMigration, error) {
	return s.authorizeBalanceMigration(ctx, actor, id, state, code, "")
}

func (s *Service) authorizeBalanceMigration(ctx context.Context, actor *model.User, id, state, code, handoffSource string) (*model.BalanceMigration, error) {
	if actor == nil || actor.Status != model.UserStatusActive {
		return nil, Unauthorized("请先登录")
	}
	row, err := s.repo.BalanceMigration(actor.ID, id)
	if err != nil {
		return nil, migrationError(err)
	}
	if row.Status != "awaiting_authorization" {
		return s.ResumeBalanceMigration(ctx, actor, id)
	}
	if code == "" || len(code) > 4096 || (handoffSource == "" && !row.AuthorizationExpiresAt.After(time.Now())) || !hmac.Equal([]byte(row.StateHash), []byte(balancemigration.Digest([]byte(state)))) {
		return nil, BadAuthRequest("迁移授权已失效")
	}
	c, err := balanceMigrationConfig()
	if err != nil {
		return nil, Forbidden("迁移站间配置未完成")
	}
	if row.SourceSite != c.source || row.DestinationSite != c.destination {
		return nil, NewAppError(409, "迁移站点配置已变化")
	}
	response, err := s.migrationSourceCall(ctx, c, "POST", "/internal/migrations/exchange", map[string]any{"migration_id": id, "destination_site": row.DestinationSite, "destination_user_id": actor.ID, "state": state, "code": code, "authorization_version": row.AuthorizationVersion})
	if err != nil {
		return nil, NewAppError(502, "旧站授权结果未确认，请重试原迁移")
	}
	if response.SourceUserID == "" || len(response.SourceUserID) > 160 || response.BindingID == "" || len(response.BindingID) > 160 || response.Ticket == "" || len(response.Ticket) > 8192 {
		return nil, NewAppError(502, "旧站授权响应无效")
	}
	if handoffSource != "" && response.SourceUserID != handoffSource {
		return nil, NewAppError(409, "旧站授权账号不匹配")
	}
	ticket, err := s.encryptSettingSecret(response.Ticket)
	if err != nil {
		return nil, err
	}
	if err = s.repo.AuthorizeBalanceMigration(actor.ID, id, row.StateHash, response.SourceUserID, response.BindingID, ticket, handoffSource != ""); err != nil {
		return nil, migrationError(err)
	}
	return s.ResumeBalanceMigration(ctx, actor, id)
}

func (s *Service) ResumeBalanceMigration(ctx context.Context, actor *model.User, id string) (*model.BalanceMigration, error) {
	if actor == nil || actor.Status != model.UserStatusActive {
		return nil, Unauthorized("请先登录")
	}
	row, err := s.repo.BalanceMigration(actor.ID, id)
	if err != nil {
		return nil, migrationError(err)
	}
	if row.Status == "awaiting_authorization" || (row.Status == "released" && (row.SourceUserID == "" || row.SyncStatus == "succeeded")) {
		return row, nil
	}
	c, err := balanceMigrationConfig()
	if err != nil {
		return nil, Forbidden("迁移站间配置未完成")
	}
	if row.SourceSite != c.source || row.DestinationSite != c.destination {
		return nil, NewAppError(409, "迁移站点配置已变化")
	}
	path := "/internal/migrations/" + url.PathEscape(id)
	if row.Status == "authorized" {
		response, e := s.migrationSourceCall(ctx, c, "GET", path, nil)
		if errors.Is(e, errMigrationNotReserved) {
			ticket, decryptErr := s.decryptSettingSecret(row.TicketCipher)
			if decryptErr != nil {
				return nil, decryptErr
			}
			response, e = s.migrationSourceCall(ctx, c, "POST", path+"/reserve", map[string]any{"migration_id": id, "destination_site": row.DestinationSite, "destination_user_id": row.UserID, "binding_id": row.BindingID, "authorization_version": row.AuthorizationVersion, "ticket": ticket})
		}
		if e != nil {
			return nil, NewAppError(502, "旧站待转出结果未确认，可恢复原迁移")
		}
		if response.Status != "reserved" {
			return nil, NewAppError(409, "旧站尚未提供有效待转出凭证")
		}
		if response.Snapshot.MigrationID != id || response.Snapshot.DestinationUserID != actor.ID {
			return nil, NewAppError(409, "旧站快照目标不匹配")
		}
		row, err = s.repo.CreditBalanceMigration(response.Snapshot, response.SnapshotHash)
		if err != nil {
			return nil, migrationError(err)
		}
	}
	operation, final, proofStatus := "commit", "completed", row.Status
	if row.Status == "cancelled" || row.Status == "released" {
		operation, final = "release", "released"
		// Replaying release still proves the original durable cancellation.
		proofStatus = "cancelled"
	}
	response, err := s.migrationSourceCall(ctx, c, "POST", path+"/"+operation, map[string]any{"migration_id": id, "destination_user_id": actor.ID, "status": proofStatus, "snapshot_hash": row.SnapshotHash, "ledger_id": row.LedgerID})
	if err != nil {
		return nil, NewAppError(502, "新站结果已保存，旧站确认待恢复；不要创建新迁移")
	}
	if (operation == "commit" && (response.Status != "committed" || response.SnapshotHash != row.SnapshotHash)) || (operation == "release" && response.Status != "released") {
		return nil, NewAppError(409, "旧站确认与本次迁移不一致")
	}
	if response.SyncStatus != "pending" && response.SyncStatus != "deferred" && response.SyncStatus != "succeeded" && response.SyncStatus != "failed" {
		return nil, NewAppError(502, "旧站同步状态无效")
	}
	if err = s.repo.FinishBalanceMigration(actor.ID, id, final, response.SyncStatus); err != nil {
		return nil, migrationError(err)
	}
	return s.repo.BalanceMigration(actor.ID, id)
}

func (s *Service) CancelBalanceMigration(ctx context.Context, actor *model.User, id string) (*model.BalanceMigration, error) {
	if actor == nil || actor.Status != model.UserStatusActive {
		return nil, Unauthorized("请先登录")
	}
	row, err := s.repo.CancelBalanceMigration(actor.ID, id)
	if err != nil {
		return nil, migrationError(err)
	}
	if row.Status == "released" {
		return row, nil
	}
	return s.ResumeBalanceMigration(ctx, actor, id)
}

func (s *Service) AdminBalanceMigrations(actor *model.User, userID string) (*BalanceMigrationView, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	user, err := s.repo.User(userID)
	if err != nil {
		return nil, err
	}
	return s.BalanceMigrations(user)
}
func (s *Service) AllowBalanceMigrationAgain(actor *model.User, userID, reason string, version int64, allowed bool) error {
	if err := s.RequireAdmin(actor); err != nil {
		return err
	}
	if _, err := s.repo.User(userID); err != nil {
		return err
	}
	if len(strings.TrimSpace(reason)) < 1 || len(reason) > 500 {
		return BadAuthRequest("请填写授权原因")
	}
	return migrationError(s.repo.AllowBalanceMigrationAgain(userID, actor.ID, reason, version, allowed))
}
