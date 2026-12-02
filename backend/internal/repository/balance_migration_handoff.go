package repository

import (
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"time"
	"yingce/backend/internal/model"
)

func (r *Repository) UseMigrationPeerNonce(id string, now time.Time) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("expires_at < ?", now).Delete(&model.BalanceMigrationPeerNonce{}).Error; err != nil {
			return err
		}
		return tx.Create(&model.BalanceMigrationPeerNonce{ID: id, ExpiresAt: now.Add(11 * time.Minute)}).Error
	})
}

func (r *Repository) PrepareMigrationHandoff(row *model.BalanceMigrationHandoff) (*model.BalanceMigrationHandoff, error) {
	err := r.db.Clauses(clause.OnConflict{DoNothing: true}).Create(row).Error
	if err != nil {
		return nil, err
	}
	saved, err := r.MigrationHandoff(row.ID)
	if err != nil {
		return nil, err
	}
	if saved.SourceSite != row.SourceSite || saved.DestinationSite != row.DestinationSite || saved.SourceUserID != row.SourceUserID || saved.StateHash != row.StateHash {
		return nil, ErrMigrationConflict
	}
	return saved, nil
}

func (r *Repository) MigrationHandoff(id string) (*model.BalanceMigrationHandoff, error) {
	var row model.BalanceMigrationHandoff
	err := r.db.First(&row, "id = ?", id).Error
	return &row, err
}
func (r *Repository) MigrationHandoffByIntent(hash string) (*model.BalanceMigrationHandoff, error) {
	var row model.BalanceMigrationHandoff
	err := r.db.First(&row, "intent_hash = ?", hash).Error
	return &row, err
}

// Lock the handoff before the existing eligibility lock. Confirmation and
// redemption never create a second money state machine.
func (r *Repository) ConfirmMigrationHandoff(id, userID, codeHash, codeCipher string) (*model.BalanceMigrationHandoff, error) {
	var h model.BalanceMigrationHandoff
	err := r.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&model.BalanceMigrationHandoff{}).Where("id = ?", id).Update("status", gorm.Expr("status")).Error; err != nil {
			return err
		}
		if err := tx.First(&h, "id = ?", id).Error; err != nil {
			return err
		}
		if !h.ExpiresAt.After(time.Now()) || h.Status == "cancelled" || (h.UserID != "" && h.UserID != userID) {
			return ErrMigrationConflict
		}
		if h.UserID != "" {
			return nil
		}
		row := model.BalanceMigration{ID: h.ID, UserID: userID, SourceSite: h.SourceSite, DestinationSite: h.DestinationSite, StateHash: h.StateHash, AuthorizationExpiresAt: h.ExpiresAt}
		if err := New(tx).BeginBalanceMigration(&row); err != nil {
			return err
		}
		h.UserID, h.CodeHash, h.CodeCipher, h.Status = userID, codeHash, codeCipher, "confirmed"
		return tx.Save(&h).Error
	})
	return &h, err
}

func (r *Repository) RedeemMigrationHandoff(id, hash string) (*model.BalanceMigrationHandoff, error) {
	err := r.db.Model(&model.BalanceMigrationHandoff{}).Where("id = ? AND code_hash = ? AND status = ? AND expires_at > ?", id, hash, "confirmed", time.Now().UTC()).Update("status", "redeemed").Error
	if err != nil {
		return nil, err
	}
	h, err := r.MigrationHandoff(id)
	if err != nil {
		return nil, err
	}
	if h.Status != "redeemed" || h.CodeHash != hash {
		return nil, ErrMigrationConflict
	}
	return h, nil
}

func (r *Repository) CancelPreparedHandoff(id string) error {
	return r.db.Model(&model.BalanceMigrationHandoff{}).Where("id = ? AND status = ?", id, "prepared").Update("status", "cancelled").Error
}
