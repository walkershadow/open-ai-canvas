package model

import "time"

// Promotion links retain immutable attribution dimensions; disabling a link does not erase history.
type PromotionLink struct {
	Code      string    `json:"code" gorm:"primaryKey;size:80"`
	Name      string    `json:"name" gorm:"size:120;not null"`
	Source    string    `json:"source" gorm:"size:80;not null"`
	Medium    string    `json:"medium" gorm:"size:80;not null"`
	Campaign  string    `json:"campaign" gorm:"size:80;not null"`
	Content   string    `json:"content" gorm:"size:80;not null"`
	Landing   string    `json:"landing" gorm:"size:80;not null"`
	Enabled   bool      `json:"enabled" gorm:"not null"`
	CreatedAt time.Time `json:"createdAt"`
}

type PromotionVisitor struct {
	Hash         string    `gorm:"primaryKey;size:64"`
	FirstVisitID string    `gorm:"size:36;not null"`
	LastVisitID  string    `gorm:"size:36;not null"`
	LastSeenAt   time.Time `gorm:"index"`
}

type PromotionVisit struct {
	ID          string    `gorm:"primaryKey;size:36"`
	VisitorHash string    `gorm:"size:64;not null;index"`
	LinkCode    string    `gorm:"size:80;not null"`
	Source      string    `gorm:"size:80;not null"`
	Medium      string    `gorm:"size:80;not null"`
	Campaign    string    `gorm:"size:80;not null"`
	Content     string    `gorm:"size:80;not null"`
	CreatedAt   time.Time `gorm:"index;not null"`
}

// A registration is bound once to server-recorded visits, never to client-submitted user IDs or payments.
type PromotionAttribution struct {
	UserID        string    `gorm:"primaryKey;size:36"`
	FirstVisitID  string    `gorm:"size:36;index;not null"`
	SignupVisitID string    `gorm:"size:36;index;not null"`
	RegisteredAt  time.Time `gorm:"index;not null"`
}
