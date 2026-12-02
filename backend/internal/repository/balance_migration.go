package repository

import (
	"encoding/json"
	"errors"
	"math"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"yingce/backend/internal/balancemigration"
	"yingce/backend/internal/model"
)

var ErrMigrationConflict = errors.New("balance migration state or authorization conflict")

func fmtMigrationAuthorization(e *model.BalanceMigrationEligibility, allowed bool) string {
	raw, _ := json.Marshal(map[string]any{"authorizationVersion": e.AuthorizationVersion, "allowed": allowed})
	return string(raw)
}

func migrationEligibility(tx *gorm.DB, userID string) (*model.BalanceMigrationEligibility, error) {
	e := model.BalanceMigrationEligibility{UserID: userID, AuthorizationVersion: 1}
	if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&e).Error; err != nil {
		return nil, err
	}
	// Acquire the writer lock before reading on both SQLite and PostgreSQL.
	if err := tx.Model(&e).Where("user_id = ?", userID).Update("version", gorm.Expr("version + 1")).Error; err != nil {
		return nil, err
	}
	return &e, tx.First(&e, "user_id = ?", userID).Error
}

func (r *Repository) BalanceMigrationState(userID string) (*model.BalanceMigrationEligibility, []model.BalanceMigration, error) {
	e := model.BalanceMigrationEligibility{UserID: userID, AuthorizationVersion: 1}
	err := r.db.First(&e, "user_id = ?", userID).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil, err
	}
	rows := []model.BalanceMigration{}
	err = r.db.Where("user_id = ?", userID).Order("created_at DESC").Limit(20).Find(&rows).Error
	return &e, rows, err
}

func (r *Repository) BalanceMigration(userID, id string) (*model.BalanceMigration, error) {
	var row model.BalanceMigration
	err := r.db.First(&row, "id = ? AND user_id = ?", id, userID).Error
	return &row, err
}

func (r *Repository) BeginBalanceMigration(row *model.BalanceMigration) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		e, err := migrationEligibility(tx, row.UserID)
		if err != nil {
			return err
		}
		if e.ActiveMigrationID != "" {
			return ErrMigrationConflict
		}
		if e.AuthorizationVersion <= e.ConsumedVersion {
			return ErrMigrationConflict
		}
		row.AuthorizationVersion = e.AuthorizationVersion
		row.Status = "awaiting_authorization"
		if err := tx.Create(row).Error; err != nil {
			return err
		}
		return tx.Model(e).Updates(map[string]any{"active_migration_id": row.ID}).Error
	})
}

func (r *Repository) AuthorizeBalanceMigration(userID, id, stateHash, sourceUser, binding, ticket string, redeemedHandoff ...bool) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		e, err := migrationEligibility(tx, userID)
		if err != nil {
			return err
		}
		var row model.BalanceMigration
		if err := tx.First(&row, "id = ? AND user_id = ?", id, userID).Error; err != nil {
			return err
		}
		allowExpired := false
		if len(redeemedHandoff) > 0 && redeemedHandoff[0] {
			var h model.BalanceMigrationHandoff
			if err := tx.First(&h, "id = ? AND user_id = ? AND source_user_id = ? AND status = ?", id, userID, sourceUser, "redeemed").Error; err != nil {
				return err
			}
			allowExpired = h.StateHash == stateHash
		}
		if row.Status != "awaiting_authorization" || row.StateHash != stateHash || (!allowExpired && !row.AuthorizationExpiresAt.After(time.Now())) {
			return ErrMigrationConflict
		}
		identity := balancemigration.Digest([]byte(row.SourceSite + "\x00" + sourceUser))
		if e.SourceIdentity != nil && *e.SourceIdentity != identity {
			return ErrMigrationConflict
		}
		if err := tx.Model(e).Update("source_identity", identity).Error; err != nil {
			return err
		}
		return tx.Model(&row).Updates(map[string]any{"source_user_id": sourceUser, "binding_id": binding, "ticket_cipher": ticket, "status": "authorized", "state_hash": ""}).Error
	})
}

func (r *Repository) CreditBalanceMigration(s model.BalanceMigrationSnapshot, hash string) (*model.BalanceMigration, error) {
	raw, digest, amount, err := balancemigration.Snapshot(s)
	if err != nil || digest != hash {
		return nil, ErrMigrationConflict
	}
	var row model.BalanceMigration
	err = r.db.Transaction(func(tx *gorm.DB) error {
		e, err := migrationEligibility(tx, s.DestinationUserID)
		if err != nil {
			return err
		}
		if err := tx.First(&row, "id = ? AND user_id = ?", s.MigrationID, s.DestinationUserID).Error; err != nil {
			return err
		}
		if row.SourceSite != s.SourceSite || row.DestinationSite != s.DestinationSite || row.SourceUserID != s.SourceUserID || row.BindingID != s.BindingID || row.AuthorizationVersion != s.AuthorizationVersion {
			return ErrMigrationConflict
		}
		if row.SnapshotHash != "" {
			if row.SnapshotHash != hash {
				return ErrMigrationConflict
			}
			if row.Status == "destination_credited" || row.Status == "completed" {
				return nil
			}
		}
		if row.Status != "authorized" || e.ActiveMigrationID != row.ID {
			return ErrMigrationConflict
		}
		identity := balancemigration.Digest([]byte(s.SourceSite + "\x00" + s.SourceUserID))
		if e.SourceIdentity != nil && *e.SourceIdentity != identity {
			return ErrMigrationConflict
		}
		// Unique identity prevents migrating one source account into multiple destination users.
		if err := tx.Model(e).Update("source_identity", identity).Error; err != nil {
			return err
		}
		account, err := New(tx).CreditAccount(row.UserID)
		if err != nil {
			return err
		}
		if err := tx.Model(account).Update("version", gorm.Expr("version + 1")).Error; err != nil {
			return err
		}
		if err := tx.First(account, "id = ?", account.ID).Error; err != nil {
			return err
		}
		if account.AvailableMicrocredits < 0 || account.ReservedMicrocredits < 0 || account.AvailableMicrocredits > math.MaxInt64-account.ReservedMicrocredits || amount > math.MaxInt64-account.AvailableMicrocredits-account.ReservedMicrocredits {
			return ErrMigrationConflict
		}
		ref := "balance-migration:" + balancemigration.Digest([]byte(s.SourceSite+"\x00"+s.MigrationID))
		entry := model.CreditLedgerEntry{ID: newRepositoryID(), AccountID: account.ID, UserID: row.UserID, Type: model.CreditLedgerType("balance_migration"), AmountMicrocredits: amount, AvailableDeltaMicrocredits: amount, AvailableAfterMicrocredits: account.AvailableMicrocredits + amount, ReservedAfterMicrocredits: account.ReservedMicrocredits, ReferenceKey: &ref, Note: "USD balance migration"}
		if err := tx.Create(&entry).Error; err != nil {
			return err
		}
		if err := tx.Model(account).Update("available_microcredits", gorm.Expr("available_microcredits + ?", amount)).Error; err != nil {
			return err
		}
		row.Status = "destination_credited"
		row.SnapshotJSON = raw
		row.SnapshotHash = hash
		row.PaidQuota = s.PaidQuota
		row.TargetMicrocredits = amount
		row.LedgerID = entry.ID
		row.TicketCipher = ""
		if err := tx.Save(&row).Error; err != nil {
			return err
		}
		return tx.Model(e).Updates(map[string]any{"consumed_version": row.AuthorizationVersion, "successful_count": e.SuccessfulCount + 1}).Error
	})
	return &row, err
}

// Cancellation is a durable tombstone; a reserved source is released only after it sees this state.
func (r *Repository) CancelBalanceMigration(userID, id string) (*model.BalanceMigration, error) {
	var row model.BalanceMigration
	err := r.db.Transaction(func(tx *gorm.DB) error {
		e, err := migrationEligibility(tx, userID)
		if err != nil {
			return err
		}
		if err := tx.First(&row, "id = ? AND user_id = ?", id, userID).Error; err != nil {
			return err
		}
		if row.Status == "destination_credited" || row.Status == "completed" {
			return ErrMigrationConflict
		}
		if row.Status == "cancelled" || row.Status == "released" {
			return nil
		}
		row.Status = "cancelled"
		row.TicketCipher = ""
		row.StateHash = ""
		if row.SourceUserID == "" {
			row.Status = "released"
			if err := tx.Model(e).Update("active_migration_id", "").Error; err != nil {
				return err
			}
		}
		return tx.Save(&row).Error
	})
	return &row, err
}

func (r *Repository) FinishBalanceMigration(userID, id, status, sync string) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		e, err := migrationEligibility(tx, userID)
		if err != nil {
			return err
		}
		var row model.BalanceMigration
		if err := tx.First(&row, "id = ? AND user_id = ?", id, userID).Error; err != nil {
			return err
		}
		if !((status == "completed" && (row.Status == "destination_credited" || row.Status == "completed")) || (status == "released" && (row.Status == "cancelled" || row.Status == "released"))) {
			return ErrMigrationConflict
		}
		if err := tx.Model(&row).Updates(map[string]any{"status": status, "sync_status": sync}).Error; err != nil {
			return err
		}
		if e.ActiveMigrationID == id {
			return tx.Model(e).Update("active_migration_id", "").Error
		}
		return nil
	})
}

func (r *Repository) AllowBalanceMigrationAgain(userID, actor, reason string, version int64, allowed bool) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		e, err := migrationEligibility(tx, userID)
		if err != nil {
			return err
		}
		if e.Version != version+1 {
			return ErrMigrationConflict
		}
		if allowed {
			if e.AuthorizationVersion <= e.ConsumedVersion || e.ActiveMigrationID != "" {
				e.AuthorizationVersion++
			}
		} else {
			if e.ActiveMigrationID != "" {
				return ErrMigrationConflict
			}
			e.AuthorizationVersion = e.ConsumedVersion
		}
		if err := tx.Save(e).Error; err != nil {
			return err
		}
		return tx.Create(&model.AdminAuditEvent{ID: newRepositoryID(), ActorUserID: actor, Action: "balance_migration.authorization", TargetType: "user", TargetID: userID, Summary: reason, MetadataJSON: fmtMigrationAuthorization(e, allowed)}).Error
	})
}
