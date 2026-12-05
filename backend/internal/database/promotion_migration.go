package database

import (
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"yingce/backend/internal/model"
)

func migratePromotionAttribution(tx *gorm.DB) error {
	if err := tx.AutoMigrate(&model.PromotionLink{}, &model.PromotionVisitor{}, &model.PromotionVisit{}, &model.PromotionAttribution{}); err != nil {
		return err
	}
	links := []model.PromotionLink{
		{Code: "workbench-overseas-announcement", Name: "Workbench 海外版 · 新站公告", Source: "workbench_overseas", Medium: "referral", Campaign: "frameisle_launch", Content: "announcement", Landing: "/", Enabled: true},
		{Code: "workbench-overseas-migration", Name: "Workbench 海外版 · 迁移确认", Source: "workbench_overseas", Medium: "referral", Campaign: "frameisle_launch", Content: "migration", Landing: "/migrations/receive", Enabled: true},
	}
	return tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&links).Error
}
