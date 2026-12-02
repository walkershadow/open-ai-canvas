package model

import "time"

// Handoff contains authorization only; all money remains in BalanceMigration.
type BalanceMigrationHandoff struct {
	ID              string `gorm:"primaryKey;size:36"`
	SourceSite      string `gorm:"size:80"`
	DestinationSite string `gorm:"size:80"`
	SourceUserID    string `gorm:"size:160"`
	SourceLabel     string `gorm:"size:160"`
	StateHash       string `gorm:"size:64"`
	IntentHash      string `gorm:"uniqueIndex;size:64"`
	IntentCipher    string
	UserID          string `gorm:"size:36"`
	CodeHash        string `gorm:"size:64"`
	CodeCipher      string
	Status          string `gorm:"size:24"`
	ExpiresAt       time.Time
	CreatedAt       time.Time
}

type BalanceMigrationPeerNonce struct {
	ID        string    `gorm:"primaryKey;size:64"`
	ExpiresAt time.Time `gorm:"index"`
}
