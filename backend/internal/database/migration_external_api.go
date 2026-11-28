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

func migrateBillingFundingVersion(tx *gorm.DB) error {
	if !tx.Migrator().HasTable(&model.BillingOrder{}) {
		return tx.Migrator().CreateTable(&model.BillingOrder{})
	}
	if tx.Migrator().HasColumn(&model.BillingOrder{}, "FundingVersion") {
		return nil
	}
	return tx.Migrator().AddColumn(&model.BillingOrder{}, "FundingVersion")
}
