package app

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"gorm.io/gorm"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
	"yingce/backend/internal/balancemigration"
	"yingce/backend/internal/kernel"
	"yingce/backend/internal/model"
)

func migrationRandomToken() (string, error) {
	b := make([]byte, 32)
	_, err := rand.Read(b)
	return hex.EncodeToString(b), err
}

// The peer API authenticates raw bytes and persists nonces before any action.
// Even errors after authentication are signed with the request's rotation key.
func (s *Service) SourceMigrationRequest(ctx context.Context, path string, headers http.Header, body []byte) (int, []byte, string) {
	c, err := balanceMigrationConfig()
	if err != nil {
		return 503, []byte(`{"error":"migration_not_configured"}`), ""
	}
	keyID, stamp, nonce := headers.Get("X-Migration-Key-ID"), headers.Get("X-Migration-Timestamp"), headers.Get("X-Migration-Nonce")
	var keys map[string]string
	_ = json.Unmarshal([]byte(os.Getenv("CANVAS_BALANCE_MIGRATION_KEYS")), &keys)
	secret := keys[keyID]
	seconds, parseErr := strconv.ParseInt(stamp, 10, 64)
	now := time.Now().UTC()
	want := balancemigration.Sign(secret, "request", "POST", path, stamp, nonce, keyID, c.source, c.destination, body)
	if len(secret) < 32 || parseErr != nil || seconds < now.Unix()-300 || seconds > now.Unix()+300 || len(nonce) < 16 || len(nonce) > 160 || headers.Get("X-Migration-Sender") != c.source || headers.Get("X-Migration-Receiver") != c.destination || !hmac.Equal([]byte(want), []byte(headers.Get("X-Migration-Signature"))) {
		return 401, []byte(`{"error":"invalid_signature"}`), ""
	}
	status := 200
	var result any
	if err = s.repo.UseMigrationPeerNonce(balancemigration.Digest([]byte(c.source+"\x00"+keyID+"\x00"+nonce)), now); err != nil {
		status, result = 409, map[string]string{"error": "nonce_replayed"}
	} else {
		result, err = s.sourceMigrationAction(ctx, c, strings.TrimPrefix(path, "/api/internal/migrations/"), body)
		if err != nil {
			status = 409
			var appErr *kernel.AppError
			if errors.As(err, &appErr) {
				status = appErr.Status
			}
			result = map[string]string{"error": "migration_action_failed"}
		}
	}
	raw, _ := json.Marshal(result)
	return status, raw, balancemigration.Sign(secret, "response:"+strconv.Itoa(status), "POST", path, stamp, nonce, keyID, c.destination, c.source, raw)
}

type sourceMigrationInput struct {
	MigrationID  string `json:"migration_id"`
	SourceUserID string `json:"source_user_id"`
	SourceLabel  string `json:"source_label"`
	State        string `json:"state"`
	Code         string `json:"code"`
}

func (s *Service) sourceMigrationAction(ctx context.Context, c migrationConfig, action string, body []byte) (any, error) {
	var req sourceMigrationInput
	if json.Unmarshal(body, &req) != nil || len(req.MigrationID) == 0 || len(req.MigrationID) > 36 || len(req.SourceUserID) == 0 || len(req.SourceUserID) > 160 || len(req.State) != 64 || len(req.Code) > 4096 || len(req.SourceLabel) > 160 {
		return nil, BadAuthRequest("迁移参数无效")
	}
	if _, err := hex.DecodeString(req.State); err != nil {
		return nil, BadAuthRequest("迁移状态无效")
	}
	if action == "prepare" {
		if !c.enabled {
			return nil, Forbidden("迁移未开放")
		}
		token, err := migrationRandomToken()
		if err != nil {
			return nil, err
		}
		cipher, err := s.encryptSettingSecret(token)
		if err != nil {
			return nil, err
		}
		h, err := s.repo.PrepareMigrationHandoff(&model.BalanceMigrationHandoff{ID: req.MigrationID, SourceSite: c.source, DestinationSite: c.destination, SourceUserID: req.SourceUserID, SourceLabel: req.SourceLabel, StateHash: balancemigration.Digest([]byte(req.State)), IntentHash: balancemigration.Digest([]byte(token)), IntentCipher: cipher, Status: "prepared", ExpiresAt: time.Now().UTC().Add(15 * time.Minute)})
		if err != nil {
			return nil, migrationError(err)
		}
		if h.Status == "cancelled" {
			return nil, NewAppError(409, "迁移意向已取消")
		}
		token, err = s.decryptSettingSecret(h.IntentCipher)
		if err != nil {
			return nil, err
		}
		return map[string]any{"migration_id": h.ID, "status": h.Status, "confirmation_path": "/migrations/receive?intent=" + token, "expires_at": h.ExpiresAt}, nil
	}
	h, err := s.repo.MigrationHandoff(req.MigrationID)
	if action == "cancel" && errors.Is(err, gorm.ErrRecordNotFound) {
		token, e := migrationRandomToken()
		if e != nil {
			return nil, e
		}
		h, err = s.repo.PrepareMigrationHandoff(&model.BalanceMigrationHandoff{ID: req.MigrationID, SourceSite: c.source, DestinationSite: c.destination, SourceUserID: req.SourceUserID, StateHash: balancemigration.Digest([]byte(req.State)), IntentHash: balancemigration.Digest([]byte(token)), Status: "cancelled", ExpiresAt: time.Now().UTC()})
	}
	if err != nil {
		return nil, migrationError(err)
	}
	if h.SourceSite != c.source || h.DestinationSite != c.destination || h.SourceUserID != req.SourceUserID || !hmac.Equal([]byte(h.StateHash), []byte(balancemigration.Digest([]byte(req.State)))) {
		return nil, Forbidden("迁移身份不匹配")
	}
	if action == "redeem" {
		if h.Status != "redeemed" && !c.enabled {
			return nil, Forbidden("迁移未开放")
		}
		h, err = s.repo.RedeemMigrationHandoff(h.ID, balancemigration.Digest([]byte(req.Code)))
		if err != nil {
			return nil, migrationError(err)
		}
	}
	if action == "cancel" && h.UserID == "" {
		if err = s.repo.CancelPreparedHandoff(h.ID); err != nil {
			return nil, err
		}
		h, err = s.repo.MigrationHandoff(h.ID)
		if err != nil {
			return nil, err
		}
	}
	if h.UserID == "" {
		if action != "status" && action != "cancel" {
			return nil, NewAppError(409, "尚未确认收款账号")
		}
		return map[string]any{"migration_id": h.ID, "status": h.Status}, nil
	}
	actor, err := s.repo.User(h.UserID)
	if err != nil {
		return nil, err
	}
	row, err := s.repo.BalanceMigration(h.UserID, h.ID)
	if err != nil {
		return nil, err
	}
	switch action {
	case "redeem", "status":
	case "execute":
		if h.Status != "redeemed" {
			return nil, Forbidden("收款授权未交换")
		}
		row, err = s.authorizeBalanceMigration(ctx, actor, h.ID, req.State, req.Code, h.SourceUserID)
	case "cancel":
		row, err = s.CancelBalanceMigration(ctx, actor, h.ID)
	default:
		return nil, BadAuthRequest("迁移动作无效")
	}
	if err != nil {
		return nil, err
	}
	status := row.Status
	if action == "redeem" {
		status = "redeemed"
	}
	return map[string]any{"migration_id": h.ID, "status": status, "destination_user_id": h.UserID, "authorization_version": row.AuthorizationVersion, "snapshot_hash": row.SnapshotHash, "paid_quota": row.PaidQuota, "target_microcredits": strconv.FormatInt(row.TargetMicrocredits, 10), "sync_status": row.SyncStatus}, nil
}

func (s *Service) MigrationHandoffPreview(actor *model.User, intent string) (map[string]any, error) {
	if actor == nil || actor.Status != model.UserStatusActive {
		return nil, Unauthorized("请先登录")
	}
	c, err := balanceMigrationConfig()
	if err != nil || !c.enabled {
		return nil, Forbidden("余额迁移尚未开放")
	}
	h, err := s.repo.MigrationHandoffByIntent(balancemigration.Digest([]byte(intent)))
	if err != nil {
		return nil, NotFound("迁移意向不存在")
	}
	if h.SourceSite != c.source || h.DestinationSite != c.destination || !h.ExpiresAt.After(time.Now()) || h.Status == "cancelled" || (h.UserID != "" && h.UserID != actor.ID) {
		return nil, NewAppError(409, "迁移意向已失效或已绑定其他账号")
	}
	return map[string]any{"migrationId": h.ID, "sourceLabel": h.SourceLabel, "sourceUserId": h.SourceUserID, "destinationUserId": actor.ID, "expiresAt": h.ExpiresAt}, nil
}

func (s *Service) ConfirmMigrationHandoff(actor *model.User, intent string) (map[string]any, error) {
	preview, err := s.MigrationHandoffPreview(actor, intent)
	if err != nil {
		return nil, err
	}
	code, err := migrationRandomToken()
	if err != nil {
		return nil, err
	}
	cipher, err := s.encryptSettingSecret(code)
	if err != nil {
		return nil, err
	}
	h, err := s.repo.ConfirmMigrationHandoff(preview["migrationId"].(string), actor.ID, balancemigration.Digest([]byte(code)), cipher)
	if err != nil {
		return nil, migrationError(err)
	}
	code, err = s.decryptSettingSecret(h.CodeCipher)
	if err != nil {
		return nil, err
	}
	return map[string]any{"migrationId": h.ID, "code": code, "expiresAt": h.ExpiresAt}, nil
}
