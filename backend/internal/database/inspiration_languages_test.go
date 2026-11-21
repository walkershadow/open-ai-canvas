package database

import (
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"path/filepath"
	"testing"
	"time"
	"yingce/backend/internal/model"
)

func TestInspirationLanguageMigrationPreservesEntries(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "languages.db")), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	sqlDB, _ := db.DB()
	t.Cleanup(func() { _ = sqlDB.Close() })
	if err := db.Exec("CREATE TABLE inspiration_feed_entries (id text PRIMARY KEY, prompt text, first_seen_at datetime)").Error; err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC().Truncate(time.Second)
	if err := db.Exec("INSERT INTO inspiration_feed_entries(id,prompt,first_seen_at) VALUES (?,?,?)", "sample", "Original source text", now).Error; err != nil {
		t.Fatal(err)
	}
	var languageMigration migration
	for _, m := range schemaMigrations {
		if m.name == "inspiration_languages" {
			languageMigration = m
		}
	}
	if languageMigration.apply == nil {
		t.Fatal("missing language migration")
	}
	for i := 0; i < 2; i++ {
		if err := languageMigration.apply(db); err != nil {
			t.Fatal(err)
		}
	}
	if !db.Migrator().HasColumn(&model.InspirationFeedEntry{}, "English") || !db.Migrator().HasColumn(&model.InspirationFeedEntry{}, "OriginalPrompt") {
		t.Fatal("missing bilingual columns")
	}
	var row model.InspirationFeedEntry
	if err := db.First(&row, "id = ?", "sample").Error; err != nil {
		t.Fatal(err)
	}
	if row.Prompt != "Original source text" || !row.FirstSeenAt.Equal(now) {
		t.Fatalf("existing content changed: %+v", row)
	}
}
