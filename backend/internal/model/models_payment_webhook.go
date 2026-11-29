package model

import "time"

// PaymentWebhook separates endpoint credentials from immutable order configuration.
// Revision is a compare-and-swap token; only one expiring previous key is accepted.
type PaymentWebhook struct {
	ProviderID           string `gorm:"primaryKey;size:80"`
	Revision             int64
	SiteID               string `gorm:"size:64"`
	Mode                 string `gorm:"size:8"`
	PublicBaseURL        string `gorm:"size:2048"`
	SecretCipher         string `json:"-" gorm:"type:text"`
	KeyID                string `gorm:"size:36"`
	PreviousSecretCipher string `json:"-" gorm:"type:text"`
	PreviousKeyID        string `gorm:"size:36"`
	PreviousExpiresAt    *time.Time
	UpdatedBy            string `gorm:"size:36"`
	UpdatedAt            time.Time
}
