package repository

import (
	"encoding/json"
	"errors"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"strconv"
	"time"
	"yingce/backend/internal/model"
)

type RestrictedBalance struct {
	ID          string                 `json:"id"`
	Kind        string                 `json:"kind"`
	BusinessDay string                 `json:"business_day"`
	StartsAt    time.Time              `json:"starts_at"`
	ExpiresAt   time.Time              `json:"expires_at"`
	Scope       model.CreditGrantScope `json:"scope"`
	Available   string                 `json:"available"`
	Reserved    string                 `json:"reserved"`
	Consumed    string                 `json:"consumed"`
	Expired     string                 `json:"expired"`
}
type BalanceAmounts struct {
	Available string `json:"available"`
	Reserved  string `json:"reserved"`
}
type CreditBalance struct {
	Unit                 string              `json:"unit"`
	MicrocreditsPerPoint string              `json:"microcredits_per_point"`
	Timezone             string              `json:"timezone"`
	AsOf                 time.Time           `json:"as_of"`
	Ordinary             BalanceAmounts      `json:"ordinary"`
	Restricted           BalanceAmounts      `json:"restricted"`
	Grants               []RestrictedBalance `json:"grants"`
}

// Reads materialize UTC expiry under the same account lock as consumption.
// No policy lookup, grant creation or daily sign-in is performed here. A zero
// instant selects the live UTC clock after locking; tests may supply an instant.
func (r *Repository) CreditBalance(userID string, now time.Time) (*CreditBalance, error) {
	if userID == "" {
		return nil, errors.New("balance owner required")
	}
	out := &CreditBalance{Unit: "microcredits", MicrocreditsPerPoint: "1000000", Timezone: "UTC", AsOf: now.UTC(), Grants: []RestrictedBalance{}}
	err := r.db.Transaction(func(tx *gorm.DB) error {
		account := model.CreditAccount{UserID: userID}
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&account).Error; err != nil {
			return err
		}
		order := model.BillingOrder{UserID: userID, BillingAccountID: model.PersonalCreditAccountID(userID)}
		if err := lockFundingAccount(tx, order); err != nil {
			return err
		}
		if now.IsZero() {
			now = time.Now().UTC()
		}
		out.AsOf = now.UTC()
		if err := issueDailyGrant(tx, userID, now); err != nil {
			return err
		}
		if err := billingAccountQuery(tx, order).First(&account).Error; err != nil {
			return err
		}
		out.Ordinary = BalanceAmounts{strconv.FormatInt(account.AvailableMicrocredits, 10), strconv.FormatInt(account.ReservedMicrocredits, 10)}
		grants, err := expireCreditGrants(tx, userID, now)
		if err != nil {
			return err
		}
		available, reserved := int64(0), int64(0)
		for _, grant := range grants {
			amount := grant.AvailableMicrocredits
			if now.Before(grant.PeriodStart) {
				amount = 0
			}
			if amount > int64(1<<63-1)-available || grant.ReservedMicrocredits > int64(1<<63-1)-reserved {
				return errFundingInconsistent
			}
			available += amount
			reserved += grant.ReservedMicrocredits
			var scope model.CreditGrantScope
			if json.Unmarshal([]byte(grant.ScopeSnapshot), &scope) != nil {
				return errFundingInconsistent
			}
			if scope.Capabilities == nil {
				scope.Capabilities = []string{}
			}
			if scope.ModelIDs == nil {
				scope.ModelIDs = []string{}
			}
			out.Grants = append(out.Grants, RestrictedBalance{ID: grant.ID, Kind: grant.Kind, BusinessDay: grant.BusinessDay, StartsAt: grant.PeriodStart.UTC(), ExpiresAt: grant.PeriodEnd.UTC(), Scope: scope, Available: strconv.FormatInt(amount, 10), Reserved: strconv.FormatInt(grant.ReservedMicrocredits, 10), Consumed: strconv.FormatInt(grant.ConsumedMicrocredits, 10), Expired: strconv.FormatInt(grant.ExpiredMicrocredits, 10)})
		}
		out.Restricted = BalanceAmounts{strconv.FormatInt(available, 10), strconv.FormatInt(reserved, 10)}
		return nil
	})
	return out, err
}
