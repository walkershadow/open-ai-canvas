package repository

import (
	"errors"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"yingce/backend/internal/model"
)

var ErrDailyGrantPolicyConflict = errors.New("restricted policy version changed")

func (r *Repository) LatestDailyGrantPolicy() (*model.DailyGrantPolicy, error) {
	var policy model.DailyGrantPolicy
	err := r.db.Order("version DESC").First(&policy).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return &model.DailyGrantPolicy{Timezone: "UTC", Capabilities: []string{}, ModelIDs: []string{}}, nil
	}
	return &policy, err
}

// The unique version prevents concurrent editors from replacing each other's draft.
// Audit and policy are committed together; existing grant snapshots stay immutable.
func (r *Repository) CreateDailyGrantPolicy(policy *model.DailyGrantPolicy, audit *model.AdminAuditEvent) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		var latest int64
		if err := tx.Model(&model.DailyGrantPolicy{}).Select("COALESCE(MAX(version), 0)").Scan(&latest).Error; err != nil {
			return err
		}
		if latest != policy.Version-1 {
			return ErrDailyGrantPolicyConflict
		}
		result := tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "version"}}, DoNothing: true}).Create(policy)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrDailyGrantPolicyConflict
		}
		return tx.Create(audit).Error
	})
}
