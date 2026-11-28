package model

import "time"

type BalanceMigrationEligibility struct {
	UserID               string  `json:"userId" gorm:"primaryKey;size:36"`
	SourceIdentity       *string `json:"-" gorm:"size:64;uniqueIndex"`
	AuthorizationVersion int64   `json:"authorizationVersion"`
	ConsumedVersion      int64   `json:"consumedVersion"`
	SuccessfulCount      int64   `json:"successfulCount"`
	ActiveMigrationID    string  `json:"activeMigrationId" gorm:"size:36"`
	Version              int64   `json:"version"`
}

type BalanceMigration struct {
	ID                     string    `json:"id" gorm:"primaryKey;size:36"`
	UserID                 string    `json:"userId" gorm:"size:36;index"`
	SourceSite             string    `json:"sourceSite" gorm:"size:80"`
	DestinationSite        string    `json:"destinationSite" gorm:"size:80"`
	SourceUserID           string    `json:"sourceUserId" gorm:"size:160"`
	BindingID              string    `json:"-" gorm:"size:160"`
	TicketCipher           string    `json:"-" gorm:"type:text"`
	StateHash              string    `json:"-" gorm:"size:64"`
	AuthorizationExpiresAt time.Time `json:"authorizationExpiresAt"`
	AuthorizationVersion   int64     `json:"authorizationVersion"`
	Status                 string    `json:"status" gorm:"size:32;index"`
	SnapshotJSON           string    `json:"-" gorm:"type:text"`
	SnapshotHash           string    `json:"snapshotHash,omitempty" gorm:"size:64"`
	PaidQuota              string    `json:"paidQuota,omitempty" gorm:"size:24"`
	TargetMicrocredits     int64     `json:"targetMicrocredits,string"`
	LedgerID               string    `json:"ledgerId,omitempty" gorm:"size:36"`
	SyncStatus             string    `json:"syncStatus,omitempty" gorm:"size:24"`
	CreatedAt              time.Time `json:"createdAt"`
	UpdatedAt              time.Time `json:"updatedAt"`
}

// Field order is the v1 canonical snapshot order used for SHA-256.
type BalanceMigrationSnapshot struct {
	ContractVersion      string `json:"contract_version"`
	MigrationID          string `json:"migration_id"`
	SourceSite           string `json:"source_site"`
	SourceUserID         string `json:"source_user_id"`
	DestinationSite      string `json:"destination_site"`
	DestinationUserID    string `json:"destination_user_id"`
	BindingID            string `json:"binding_id"`
	Currency             string `json:"currency"`
	PaidQuota            string `json:"paid_quota"`
	QuotaToMicrocredits  string `json:"quota_to_microcredits"`
	TargetMicrocredits   string `json:"target_microcredits"`
	AuthorizationVersion int64  `json:"authorization_version"`
	SourceRevision       string `json:"source_revision"`
	SourceReceipt        string `json:"source_receipt"`
}
