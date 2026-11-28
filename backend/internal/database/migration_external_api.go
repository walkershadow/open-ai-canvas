package database

import (
	"gorm.io/gorm"
	"yingce/backend/internal/model"
)

func migrateExternalAPIFoundation(tx *gorm.DB) error {
	// Additive only: existing balances, billing orders and check-in policy are untouched.
	return tx.AutoMigrate(&model.ExternalAPIKey{}, &model.ExternalRequest{},
		&model.DailyGrantPolicy{}, &model.CreditGrant{}, &model.BillingFundingAllocation{})
}
