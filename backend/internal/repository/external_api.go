package repository

import (
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"yingce/backend/internal/model"
)

var ErrExternalRequestConflict = errors.New("external request parameters conflict")
var ErrExternalRequestInvalid = errors.New("invalid external request association")

func (r *Repository) CreateExternalAPIKey(key *model.ExternalAPIKey) error {
	return r.db.Create(key).Error
}

func (r *Repository) ExternalAPIKeys(userID string) ([]model.ExternalAPIKey, error) {
	items := []model.ExternalAPIKey{}
	err := r.db.Where("user_id = ?", userID).Order("created_at DESC, id DESC").Find(&items).Error
	return items, err
}

func (r *Repository) ActiveExternalAPIKey(hash string, now time.Time) (*model.ExternalAPIKey, error) {
	var key model.ExternalAPIKey
	err := r.db.Where("key_hash = ? AND revoked_at IS NULL", hash).First(&key).Error
	// Compare instants, not SQLite's textual timezone representations.
	if err == nil && key.ExpiresAt != nil && !key.ExpiresAt.After(now) {
		err = gorm.ErrRecordNotFound
	}
	return &key, err
}

func (r *Repository) RevokeExternalAPIKey(userID, id string, now time.Time) error {
	result := r.db.Model(&model.ExternalAPIKey{}).Where("id = ? AND user_id = ?", id, userID).
		Updates(map[string]any{"revoked_at": gorm.Expr("COALESCE(revoked_at, ?)", now), "updated_at": now})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	return nil
}

func (r *Repository) UpdateExternalAPIKeyScopes(userID, id string, scopes []string) error {
	result := r.db.Model(&model.ExternalAPIKey{}).
		Where("id = ? AND user_id = ? AND revoked_at IS NULL", id, userID).
		Select("Scopes", "UpdatedAt").Updates(&model.ExternalAPIKey{Scopes: scopes, UpdatedAt: time.Now().UTC()})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	return nil
}

func (r *Repository) TouchExternalAPIKey(id string, now time.Time) error {
	return r.db.Model(&model.ExternalAPIKey{}).
		Where("id = ? AND revoked_at IS NULL AND (last_used_at IS NULL OR last_used_at < ?)", id, now.Add(-time.Minute)).
		Update("last_used_at", now).Error
}

// CreateExternalTask shares the existing task/billing transaction. A failed
// reservation or task insert rolls back the receipt, so it cannot claim success.
// Callers supply a server-normalized digest, never the unfiltered request body.
func (r *Repository) CreateExternalTask(request *model.ExternalRequest, task *model.Task, order *model.BillingOrder, activeTaskLimit int) (*model.ExternalRequest, bool, error) {
	if request == nil || task == nil || request.ID == "" || request.UserID == "" || request.APIKeyID == "" ||
		request.Operation == "" || len(request.Operation) > 40 || len(request.NormalizedHash) != 64 || request.NormalizationVersion < 1 ||
		task.ID == "" || task.UserID != request.UserID || task.Operation == "cloud_agent" ||
		(request.Source != "api" && request.Source != "mcp") {
		return nil, false, ErrExternalRequestInvalid
	}
	if request.IdempotencyKey != nil {
		key := *request.IdempotencyKey
		if len(key) < 1 || len(key) > 128 || strings.IndexFunc(key, func(c rune) bool { return c < 0x21 || c > 0x7e }) >= 0 {
			return nil, false, ErrExternalRequestInvalid
		}
	}
	if order != nil && (order.ID == "" || order.UserID != task.UserID || order.TaskID != task.ID ||
		task.BillingOrderID != order.ID || order.AmountMicrocredits < 0 || order.TeamID != "") {
		return nil, false, ErrExternalRequestInvalid
	}
	if order == nil && task.BillingOrderID != "" {
		return nil, false, ErrExternalRequestInvalid
	}
	copy := *request
	copy.TaskID = task.ID
	copy.BillingOrderID = nil
	if order != nil {
		id := order.ID
		copy.BillingOrderID = &id
	}
	created := false
	err := r.Transaction(func(repo *Repository) error {
		// The first statement is a write: SQLite must acquire its writer lock
		// before taking a read snapshot, including when another key is submitting.
		result := repo.db.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "api_key_id"}, {Name: "operation"}, {Name: "idempotency_key"}}, DoNothing: true}).Create(&copy)
		if result.Error != nil {
			return result.Error
		}
		// Verify ownership in the same transaction as the durable receipt.
		var key model.ExternalAPIKey
		if err := repo.db.Where("id = ? AND user_id = ? AND revoked_at IS NULL", copy.APIKeyID, copy.UserID).First(&key).Error; err != nil {
			return err
		}
		if key.ExpiresAt != nil && !key.ExpiresAt.After(time.Now()) {
			return gorm.ErrRecordNotFound
		}
		var user model.User
		if err := repo.db.Where("id = ? AND status = ?", copy.UserID, model.UserStatusActive).First(&user).Error; err != nil {
			return err
		}
		if result.RowsAffected == 0 {
			var existing model.ExternalRequest
			if err := repo.db.Where("api_key_id = ? AND operation = ? AND idempotency_key = ?", copy.APIKeyID, copy.Operation, *copy.IdempotencyKey).First(&existing).Error; err != nil {
				return err
			}
			if existing.UserID != copy.UserID || existing.NormalizedHash != copy.NormalizedHash || existing.NormalizationVersion != copy.NormalizationVersion {
				return ErrExternalRequestConflict
			}
			copy = existing
			return repo.AppendExternalRequestAudit(&copy, "replayed", "")
		}
		task.RequestID = copy.ID
		if order != nil {
			if err := repo.CreateTaskWithCreditReservation(task, order, activeTaskLimit); err != nil {
				return err
			}
		} else if err := repo.CreateTaskWithActiveLimit(task, activeTaskLimit); err != nil {
			return err
		}
		created = true
		return repo.AppendExternalRequestAudit(&copy, "accepted", "")
	})
	if err != nil {
		return nil, false, err
	}
	return &copy, created, nil
}

func (r *Repository) ExternalAPIKeyForUser(userID, id string) (*model.ExternalAPIKey, error) {
	var key model.ExternalAPIKey
	err := r.db.Where("id = ? AND user_id = ?", id, userID).First(&key).Error
	return &key, err
}

func (r *Repository) ExternalRequestForKey(userID, keyID, operation, idem string) (*model.ExternalRequest, error) {
	var receipt model.ExternalRequest
	err := r.db.Where("user_id = ? AND api_key_id = ? AND operation = ? AND idempotency_key = ?", userID, keyID, operation, idem).First(&receipt).Error
	return &receipt, err
}

func (r *Repository) ExternalRequestForTask(userID, taskID string, operations ...string) (*model.ExternalRequest, error) {
	var receipt model.ExternalRequest
	err := r.db.Where("user_id = ? AND task_id = ? AND operation IN ?", userID, taskID, operations).First(&receipt).Error
	return &receipt, err
}

// AppendExternalRequestAudit reuses task logs with a fixed payload allowlist.
// Never include request bodies, raw errors, credentials or idempotency keys.
func (r *Repository) AppendExternalRequestAudit(receipt *model.ExternalRequest, event, code string) error {
	switch event {
	case "accepted", "replayed", "recovered", "conflict":
	default:
		return ErrExternalRequestInvalid
	}
	if code != "" && code != "idempotency_conflict" {
		return ErrExternalRequestInvalid
	}
	task, err := r.TaskForUser(receipt.UserID, receipt.TaskID)
	if err != nil {
		return err
	}
	payload, err := json.Marshal(struct {
		RequestID      string           `json:"request_id"`
		APIKeyID       string           `json:"api_key_id"`
		Operation      string           `json:"operation"`
		TaskID         string           `json:"task_id"`
		BillingOrderID *string          `json:"billing_order_id,omitempty"`
		Source         string           `json:"source"`
		Status         model.TaskStatus `json:"status"`
		ErrorCode      string           `json:"error_code,omitempty"`
	}{receipt.ID, receipt.APIKeyID, receipt.Operation, receipt.TaskID, receipt.BillingOrderID, receipt.Source, task.Status, code})
	if err != nil {
		return err
	}
	return r.db.Create(&model.TaskLog{ID: uuid.NewString(), UserID: receipt.UserID, TaskID: receipt.TaskID, RequestID: receipt.ID, Level: "info", Message: "external_request." + event, Payload: string(payload)}).Error
}
