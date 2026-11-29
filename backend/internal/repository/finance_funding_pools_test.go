package repository

import (
	"fmt"
	"testing"
	"time"

	"gorm.io/gorm"
	"yingce/backend/internal/model"
)

func TestFundingCapabilityPoolSettlement(t *testing.T) {
	for _, actual := range []int64{0, 500, 700, 900, 1000} {
		t.Run(fmt.Sprint(actual), func(t *testing.T) {
			repo, db := fundingTestRepo(t)
			if err := db.Model(&model.CreditAccount{}).Where("user_id = ?", "u").Updates(map[string]any{"video_available_microcredits": 200, "image_available_microcredits": 300}).Error; err != nil {
				t.Fatal(err)
			}
			order := fundingOrder("mixed-pools", 900)
			if err := repo.ReserveBillingOrder(order); err != nil {
				t.Fatal(err)
			}
			account, grant := fundingState(t, repo, db)
			if account.AvailableMicrocredits != 900 || account.ReservedMicrocredits != 100 || account.VideoReservedMicrocredits != 200 || grant.ReservedMicrocredits != 600 || order.VideoReservedMicrocredits != 200 {
				t.Fatal("reservation did not preserve grant/pool/general sources")
			}
			if err := db.Transaction(func(tx *gorm.DB) error {
				m, err := settleGrantFunding(tx, *order, actual)
				if err != nil {
					return err
				}
				if m.Actual != max(actual-800, 0) || m.VideoActual != min(max(actual-600, 0), 200) || m.ImageActual != 0 {
					t.Fatal("wrong settlement allocation")
				}
				return writeFundingLedger(tx, *order, m, actual == 0, "test")
			}); err != nil {
				t.Fatal(err)
			}
			account, grant = fundingState(t, repo, db)
			if account.AvailableMicrocredits != 1000-max(actual-800, 0) || account.VideoAvailableMicrocredits != 200-min(max(actual-600, 0), 200) || account.ImageAvailableMicrocredits != 300 || account.ReservedMicrocredits != 0 || account.VideoReservedMicrocredits != 0 || grant.ConsumedMicrocredits != min(actual, 600) {
				t.Fatal("settlement changed the wrong source or lost funds")
			}
		})
	}
}

func TestFundingCapabilityPoolRefundAfterExpiry(t *testing.T) {
	repo, db := fundingTestRepo(t)
	if err := db.Model(&model.CreditAccount{}).Where("user_id = ?", "u").Update("video_available_microcredits", 200).Error; err != nil {
		t.Fatal(err)
	}
	order := fundingOrder("expired-pools", 900)
	if err := repo.ReserveBillingOrder(order); err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&model.CreditGrant{}).Where("id = ?", "g").Update("period_end", time.Now().UTC().Add(-time.Second)).Error; err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := repo.RefundBillingOrder(order.ID, "test failure"); err != nil {
			t.Fatal(err)
		}
	}
	account, grant := fundingState(t, repo, db)
	if account.AvailableMicrocredits != 1000 || account.VideoAvailableMicrocredits != 200 || account.ReservedMicrocredits != 0 || account.VideoReservedMicrocredits != 0 || grant.ExpiredMicrocredits != 600 || grant.AvailableMicrocredits != 0 {
		t.Fatal("expired grant was converted into spendable balance or refund repeated")
	}
}
