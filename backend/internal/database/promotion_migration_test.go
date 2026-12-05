package database

import (
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	_ "modernc.org/sqlite"
	"testing"
	"yingce/backend/internal/model"
)

func TestPromotionMigrationSeedsWithoutReenabling(t *testing.T) {
	db, err := gorm.Open(sqlite.Dialector{DriverName: "sqlite", DSN: ":memory:"}, &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	conn, _ := db.DB()
	conn.SetMaxOpenConns(1)
	defer conn.Close()
	if err := migratePromotionAttribution(db); err != nil {
		t.Fatal(err)
	}
	db.Model(&model.PromotionLink{}).Where("code = ?", "workbench-overseas-announcement").Update("enabled", false)
	if err := migratePromotionAttribution(db); err != nil {
		t.Fatal(err)
	}
	var links []model.PromotionLink
	db.Find(&links)
	if len(links) != 2 {
		t.Fatal(links)
	}
	for _, link := range links {
		if link.Code == "workbench-overseas-announcement" && link.Enabled {
			t.Fatal("re-enabled disabled campaign")
		}
	}
}
