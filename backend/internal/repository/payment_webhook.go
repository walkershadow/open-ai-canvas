package repository

import (
	"errors"
	"gorm.io/gorm"
	"yingce/backend/internal/model"
)

var ErrWebhookRevision = errors.New("webhook configuration changed; reload before saving")

func (r *Repository) PaymentWebhook(providerID string) (*model.PaymentWebhook, error) {
	var row model.PaymentWebhook
	err := r.db.First(&row, "provider_id = ?", providerID).Error
	return &row, err
}

func (r *Repository) SavePaymentWebhook(row *model.PaymentWebhook, expected int64, audit *model.AdminAuditEvent) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		if expected == 0 {
			row.Revision = 1
			if err := tx.Create(row).Error; err != nil {
				return err
			}
		} else {
			row.Revision = expected + 1
			result := tx.Model(&model.PaymentWebhook{}).Where("provider_id = ? AND revision = ?", row.ProviderID, expected).
				Select("*").Updates(row)
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected != 1 {
				return ErrWebhookRevision
			}
		}
		if audit != nil {
			return tx.Create(audit).Error
		}
		return nil
	})
}
