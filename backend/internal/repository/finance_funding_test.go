package repository

import (
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	"gorm.io/gorm"
	"yingce/backend/internal/database"
	"yingce/backend/internal/model"
)

func fundingTestRepo(t *testing.T) (*Repository, *gorm.DB) {
	t.Helper()
	db, err := database.Open(database.Config{Driver: "sqlite", DataDir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	if err := database.ConfigurePool(db); err != nil {
		t.Fatal(err)
	}
	sqlDB, _ := db.DB()
	t.Cleanup(func() { _ = sqlDB.Close() })
	if err := db.AutoMigrate(&model.CreditAccount{}, &model.BillingOrder{}, &model.CreditLedgerEntry{}, &model.DailyGrantPolicy{}, &model.CreditGrant{}, &model.BillingFundingAllocation{}, &model.ApiCallLog{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.CreditAccount{UserID: "u", AvailableMicrocredits: 1000}).Error; err != nil {
		t.Fatal(err)
	}
	start := time.Now().UTC().Truncate(24 * time.Hour)
	grant := model.CreditGrant{ID: "g", UserID: "u", Kind: "daily", BusinessDay: start.Format("2006-01-02"), PolicyID: "disabled-test-only", PolicyVersion: 1, PeriodStart: start, PeriodEnd: start.Add(24 * time.Hour), ScopeSnapshot: `{"capabilities":["video"],"modelIds":["cm"]}`, GrantedMicrocredits: 600, AvailableMicrocredits: 600}
	if err := db.Create(&grant).Error; err != nil {
		t.Fatal(err)
	}
	return New(db), db
}
func fundingOrder(id string, amount int64) *model.BillingOrder {
	return &model.BillingOrder{ID: id, UserID: "u", IdempotencyKey: id, ChannelModelID: "cm", Model: "video-model", Capability: "video", BillingMode: "fixed", AmountMicrocredits: amount, Status: model.BillingStatusReserved, MultiplierBasisPoints: 10000}
}
func fundingState(t *testing.T, repo *Repository, db *gorm.DB) (*model.CreditAccount, model.CreditGrant) {
	t.Helper()
	account, err := repo.CreditAccount("u")
	if err != nil {
		t.Fatal(err)
	}
	var grant model.CreditGrant
	if err := db.First(&grant, "id = ?", "g").Error; err != nil {
		t.Fatal(err)
	}
	if grant.GrantedMicrocredits != grant.AvailableMicrocredits+grant.ReservedMicrocredits+grant.ConsumedMicrocredits+grant.ExpiredMicrocredits {
		t.Fatal("grant conservation failed")
	}
	return account, grant
}

func TestFundingReservationScopeAndRollback(t *testing.T) {
	repo, db := fundingTestRepo(t)
	wrong := fundingOrder("wrong", 200)
	wrong.ChannelModelID = "other"
	if err := repo.ReserveBillingOrder(wrong); err != nil {
		t.Fatal(err)
	}
	account, grant := fundingState(t, repo, db)
	if wrong.FundingVersion != 0 || grant.AvailableMicrocredits != 600 || account.AvailableMicrocredits != 800 {
		t.Fatal("scope bypass")
	}
	if err := repo.RefundBillingOrder(wrong.ID, "cancelled"); err != nil {
		t.Fatal(err)
	}
	if err := repo.ReserveBillingOrder(fundingOrder("too-large", 1601)); !errors.Is(err, ErrInsufficientCredits) {
		t.Fatalf("insufficient: %v", err)
	}
	account, grant = fundingState(t, repo, db)
	if account.AvailableMicrocredits != 1000 || grant.AvailableMicrocredits != 600 || grant.ReservedMicrocredits != 0 {
		t.Fatal("partial reservation leaked")
	}
	var n int64
	db.Model(&model.BillingFundingAllocation{}).Count(&n)
	if n != 0 {
		t.Fatal("allocation leaked")
	}
	order := fundingOrder("mixed", 900)
	if err := repo.ReserveBillingOrder(order); err != nil {
		t.Fatal(err)
	}
	if order.FundingVersion != 1 {
		t.Fatal("missing funding version")
	}
	account, grant = fundingState(t, repo, db)
	if account.AvailableMicrocredits != 700 || account.ReservedMicrocredits != 300 || grant.ReservedMicrocredits != 600 {
		t.Fatal("incorrect source reservation")
	}
	if err := db.Exec("CREATE TRIGGER deny_funding_settle BEFORE UPDATE OF status ON billing_orders BEGIN SELECT RAISE(IGNORE); END").Error; err != nil {
		t.Fatal(err)
	}
	if err := repo.SettleBillingOrder(order.ID, ""); !errors.Is(err, ErrBillingStateConflict) {
		t.Fatalf("CAS: %v", err)
	}
	account, grant = fundingState(t, repo, db)
	if account.ReservedMicrocredits != 300 || grant.ReservedMicrocredits != 600 || grant.ConsumedMicrocredits != 0 {
		t.Fatal("failed settlement changed balances")
	}
}

func TestFundingUTCExpirySettlementAndRefund(t *testing.T) {
	for _, refund := range []bool{false, true} {
		t.Run(fmt.Sprint(refund), func(t *testing.T) {
			repo, db := fundingTestRepo(t)
			order := fundingOrder("cross-day", 900)
			if err := repo.ReserveBillingOrder(order); err != nil {
				t.Fatal(err)
			}
			// Represent the past UTC boundary with a non-UTC offset to catch SQLite text ordering.
			boundary := time.Now().UTC().Add(-time.Second)
			if err := db.Model(&model.CreditGrant{}).Where("id = ?", "g").Updates(map[string]any{"period_start": boundary.Add(-24 * time.Hour), "period_end": boundary.In(time.FixedZone("offset", 8*3600))}).Error; err != nil {
				t.Fatal(err)
			}
			before, err := repo.CreditBalance("u", time.Now())
			if err != nil {
				t.Fatal(err)
			}
			if before.Restricted.Available != "0" || before.Restricted.Reserved != "600" || before.Timezone != "UTC" || before.MicrocreditsPerPoint != "1000000" {
				t.Fatalf("balance %+v", before)
			}
			for range 2 {
				var err error
				if refund {
					err = repo.RefundBillingOrder(order.ID, "failed")
				} else {
					err = repo.SettleBillingOrder(order.ID, "provider")
				}
				if err != nil {
					t.Fatal(err)
				}
			}
			account, grant := fundingState(t, repo, db)
			if account.ReservedMicrocredits != 0 || grant.ReservedMicrocredits != 0 || grant.AvailableMicrocredits != 0 {
				t.Fatal("frozen balance not released")
			}
			if refund {
				if account.AvailableMicrocredits != 1000 || grant.ExpiredMicrocredits != 600 {
					t.Fatal("expired refund became permanent")
				}
				if err := repo.RestoreRefundedBillingOrder(order.ID, ""); err == nil {
					t.Fatal("late result silently charged ordinary funds")
				}
			} else if account.AvailableMicrocredits != 700 || grant.ConsumedMicrocredits != 600 {
				t.Fatal("cross-day consumption mismatch")
			}
		})
	}
}

func TestFundingActualUsageAndSupplement(t *testing.T) {
	for _, actual := range []int64{400, 800, 1100} {
		t.Run(fmt.Sprint(actual), func(t *testing.T) {
			repo, db := fundingTestRepo(t)
			order := fundingOrder("usage", 900)
			order.BillingMode = "token"
			order.OutputTokenPriceMicrocredits = 1_000_000
			if err := repo.ReserveBillingOrder(order); err != nil {
				t.Fatal(err)
			}
			if err := db.Create(&model.ApiCallLog{ID: "usage", BillingOrderID: order.ID, Status: model.ApiCallStatusSucceeded, UsageAvailable: true, OutputTokens: actual}).Error; err != nil {
				t.Fatal(err)
			}
			if err := repo.SettleBillingOrder(order.ID, ""); err != nil {
				t.Fatal(err)
			}
			account, grant := fundingState(t, repo, db)
			consumed := min(actual, 600)
			if grant.ConsumedMicrocredits != consumed || grant.AvailableMicrocredits != 600-consumed || account.AvailableMicrocredits != 1000-(actual-consumed) {
				t.Fatalf("wrong split account=%+v grant=%+v", account, grant)
			}
			var ledger []model.CreditLedgerEntry
			if err := db.Where("billing_order_id = ?", order.ID).Find(&ledger).Error; err != nil {
				t.Fatal(err)
			}
			available, reserved := int64(1000), int64(0)
			for _, entry := range ledger {
				available += entry.AvailableDeltaMicrocredits
				reserved += entry.ReservedDeltaMicrocredits
			}
			if available != account.AvailableMicrocredits || reserved != account.ReservedMicrocredits {
				t.Fatal("ordinary ledger includes restricted credits")
			}
		})
	}
}

func TestFundingConcurrentReservationsDoNotOverspend(t *testing.T) {
	repo, db := fundingTestRepo(t)
	var wg sync.WaitGroup
	results := make(chan error, 8)
	for i := range 8 {
		wg.Add(1)
		go func(i int) { defer wg.Done(); results <- repo.ReserveBillingOrder(fundingOrder(fmt.Sprint(i), 200)) }(i)
	}
	wg.Wait()
	close(results)
	for err := range results {
		if err != nil {
			t.Fatal(err)
		}
	}
	account, grant := fundingState(t, repo, db)
	if account.AvailableMicrocredits != 0 || account.ReservedMicrocredits != 1000 || grant.AvailableMicrocredits != 0 || grant.ReservedMicrocredits != 600 {
		t.Fatal("concurrent reservation overspent")
	}
	for i := range 8 {
		if err := repo.RefundBillingOrder(fmt.Sprint(i), "cancel"); err != nil {
			t.Fatal(err)
		}
	}
	account, grant = fundingState(t, repo, db)
	if account.AvailableMicrocredits != 1000 || grant.AvailableMicrocredits != 600 {
		t.Fatal("refund did not restore sources")
	}
}

func TestFundingBalanceExpiryBoundaryAndIsolation(t *testing.T) {
	repo, db := fundingTestRepo(t)
	_, grant := fundingState(t, repo, db)
	before, err := repo.CreditBalance("u", grant.PeriodEnd.Add(-time.Nanosecond))
	if err != nil || before.Restricted.Available != "600" {
		t.Fatalf("before boundary: %+v %v", before, err)
	}
	after, err := repo.CreditBalance("u", grant.PeriodEnd)
	if err != nil || after.Restricted.Available != "0" || after.Grants[0].Expired != "600" {
		t.Fatalf("at boundary: %+v %v", after, err)
	}
	other, err := repo.CreditBalance("other", grant.PeriodEnd)
	if err != nil || other.Ordinary.Available != "0" || len(other.Grants) != 0 {
		t.Fatalf("owner isolation: %+v %v", other, err)
	}
	if err := db.Model(&model.CreditAccount{}).Where("user_id = ?", "u").Update("available_microcredits", int64(9007199254740993)).Error; err != nil {
		t.Fatal(err)
	}
	exact, err := repo.CreditBalance("u", grant.PeriodEnd)
	if err != nil || exact.Ordinary.Available != "9007199254740993" {
		t.Fatal("balance lost precision")
	}
}

func TestFundingPartialSettlementAfterExpiry(t *testing.T) {
	repo, db := fundingTestRepo(t)
	order := fundingOrder("partial-expired", 900)
	order.BillingMode = "token"
	order.OutputTokenPriceMicrocredits = 1_000_000
	if err := repo.ReserveBillingOrder(order); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.ApiCallLog{ID: "usage", BillingOrderID: order.ID, Status: model.ApiCallStatusSucceeded, UsageAvailable: true, OutputTokens: 400}).Error; err != nil {
		t.Fatal(err)
	}
	end := time.Now().UTC().Add(-time.Minute)
	if err := db.Model(&model.CreditGrant{}).Where("id = ?", "g").Updates(map[string]any{"period_start": end.Add(-24 * time.Hour), "period_end": end}).Error; err != nil {
		t.Fatal(err)
	}
	if err := repo.SettleBillingOrder(order.ID, ""); err != nil {
		t.Fatal(err)
	}
	account, grant := fundingState(t, repo, db)
	if account.AvailableMicrocredits != 1000 || grant.ConsumedMicrocredits != 400 || grant.ExpiredMicrocredits != 200 || grant.AvailableMicrocredits != 0 {
		t.Fatalf("expired partial refund: %+v %+v", account, grant)
	}
}

func TestFundingImageAndDurationPricing(t *testing.T) {
	for _, mode := range []string{"image_usage", "per_second"} {
		t.Run(mode, func(t *testing.T) {
			repo, db := fundingTestRepo(t)
			order := fundingOrder("priced", 900)
			order.BillingMode = mode
			if mode == "image_usage" {
				order.Capability = "image"
				order.ImageMaxOutputImages = 1
				order.ImagePricing = &model.ImagePricing{OutputTiers: []model.ImagePriceTier{{MaxPixels: 100, UnitPriceMicrocredits: 400}}}
				if err := db.Model(&model.CreditGrant{}).Where("id = ?", "g").Update("scope_snapshot", `{"capabilities":["image"],"modelIds":["cm"]}`).Error; err != nil {
					t.Fatal(err)
				}
			} else {
				order.UnitPriceMicrocredits = 100
			}
			if err := repo.ReserveBillingOrder(order); err != nil {
				t.Fatal(err)
			}
			if mode == "image_usage" {
				if err := repo.RecordImageBillingUsage(order.ID, &model.ImageBillingUsage{Source: "provider", Outputs: []model.ImageOutputUsage{{Index: 0, Width: 10, Height: 10}}}); err != nil {
					t.Fatal(err)
				}
				if err := repo.SettleBillingOrder(order.ID, ""); err != nil {
					t.Fatal(err)
				}
			} else if err := repo.SettleBillingOrderWithAudioDuration(order.ID, "", 8000); err != nil {
				t.Fatal(err)
			}
			account, grant := fundingState(t, repo, db)
			if mode == "image_usage" {
				if account.AvailableMicrocredits != 1000 || grant.ConsumedMicrocredits != 400 {
					t.Fatal("image calculation changed")
				}
			} else if account.AvailableMicrocredits != 800 || grant.ConsumedMicrocredits != 600 {
				t.Fatal("duration calculation changed")
			}
		})
	}
}

func TestFundingRouteChangeCannotBypassScope(t *testing.T) {
	repo, db := fundingTestRepo(t)
	if err := db.AutoMigrate(&model.Task{}); err != nil {
		t.Fatal(err)
	}
	order := fundingOrder("route-order", 900)
	order.TaskID = "route-task"
	if err := repo.ReserveBillingOrder(order); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.Task{ID: order.TaskID, UserID: "u", Status: model.TaskStatusRunning, RouteID: "first", ChannelModelID: "cm"}).Error; err != nil {
		t.Fatal(err)
	}
	err := repo.SwitchTaskLogicalRoute(order.TaskID, "first", "second", "{}", order.ID, "channel", "other-model", nil, model.BillingCostSnapshot{}, "")
	if err == nil {
		t.Fatal("changed restricted model")
	}
	task, err := repo.Task(order.TaskID)
	if err != nil || task.RouteID != "first" {
		t.Fatal("route switch partially committed")
	}
	account, grant := fundingState(t, repo, db)
	if account.ReservedMicrocredits != 300 || grant.ReservedMicrocredits != 600 {
		t.Fatal("route failure changed funding")
	}
}

func TestFundingConcurrentSettlementRefundConservesSources(t *testing.T) {
	repo, db := fundingTestRepo(t)
	order := fundingOrder("terminal-race", 900)
	if err := repo.ReserveBillingOrder(order); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	outcomes := make(chan error, 2)
	wg.Add(2)
	go func() { defer wg.Done(); outcomes <- repo.SettleBillingOrder(order.ID, "") }()
	go func() { defer wg.Done(); outcomes <- repo.RefundBillingOrder(order.ID, "cancel") }()
	wg.Wait()
	close(outcomes)
	successes := 0
	for err := range outcomes {
		if err == nil {
			successes++
		}
	}
	if successes == 0 {
		t.Fatal("neither terminal operation committed")
	}
	saved, err := repo.BillingOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	account, grant := fundingState(t, repo, db)
	if account.ReservedMicrocredits != 0 || grant.ReservedMicrocredits != 0 {
		t.Fatal("terminal race left reservations")
	}
	switch saved.Status {
	case model.BillingStatusSettled:
		if account.AvailableMicrocredits != 700 || grant.ConsumedMicrocredits != 600 {
			t.Fatal("double settlement")
		}
		if err := repo.SettleBillingOrder(order.ID, ""); err != nil {
			t.Fatal(err)
		}
	case model.BillingStatusRefunded:
		if account.AvailableMicrocredits != 1000 || grant.AvailableMicrocredits != 600 {
			t.Fatal("double refund")
		}
		if err := repo.RefundBillingOrder(order.ID, "retry"); err != nil {
			t.Fatal(err)
		}
	default:
		t.Fatalf("unexpected status %s", saved.Status)
	}
}

func TestFundingPostgresConcurrentReservation(t *testing.T) {
	db := newBillingTerminalDB(t, "postgres")
	if err := db.AutoMigrate(&model.DailyGrantPolicy{}, &model.CreditGrant{}, &model.BillingFundingAllocation{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.CreditAccount{UserID: "u", AvailableMicrocredits: 1000}).Error; err != nil {
		t.Fatal(err)
	}
	start := time.Now().UTC().Truncate(24 * time.Hour)
	if err := db.Create(&model.CreditGrant{ID: "g", UserID: "u", Kind: "daily", BusinessDay: start.Format("2006-01-02"), PolicyID: "test", PolicyVersion: 1, PeriodStart: start, PeriodEnd: start.Add(24 * time.Hour), ScopeSnapshot: `{"capabilities":["video"],"modelIds":["cm"]}`, GrantedMicrocredits: 600, AvailableMicrocredits: 600}).Error; err != nil {
		t.Fatal(err)
	}
	repo := New(db)
	var wg sync.WaitGroup
	outcomes := make(chan error, 8)
	for i := range 8 {
		wg.Add(1)
		go func(i int) { defer wg.Done(); outcomes <- repo.ReserveBillingOrder(fundingOrder(fmt.Sprint(i), 200)) }(i)
	}
	wg.Wait()
	close(outcomes)
	for err := range outcomes {
		if err != nil {
			t.Fatal(err)
		}
	}
	account, grant := fundingState(t, repo, db)
	if account.AvailableMicrocredits != 0 || account.ReservedMicrocredits != 1000 || grant.ReservedMicrocredits != 600 {
		t.Fatal("PostgreSQL source conservation failed")
	}
	for i := range 8 {
		if err := repo.RefundBillingOrder(fmt.Sprint(i), "cancel"); err != nil {
			t.Fatal(err)
		}
	}
	account, grant = fundingState(t, repo, db)
	if account.AvailableMicrocredits != 1000 || grant.AvailableMicrocredits != 600 {
		t.Fatal("PostgreSQL refund failed")
	}
}
