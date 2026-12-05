package repository

import (
	"github.com/google/uuid"
	"gorm.io/gorm"
	"testing"
	"time"
	"yingce/backend/internal/model"
)

func promotionFixture(t *testing.T) (*Repository, *gorm.DB) {
	r, db := siteTrafficRepositoryFixture(t)
	if err := db.AutoMigrate(&model.User{}, &model.PromotionLink{}, &model.PromotionVisitor{}, &model.PromotionVisit{}, &model.PromotionAttribution{}, &model.PaymentOrder{}, &model.BalanceMigration{}); err != nil {
		t.Fatal(err)
	}
	return r, db
}
func promotionVisit(visitor, source string, at time.Time) *model.PromotionVisit {
	return &model.PromotionVisit{ID: uuid.NewString(), VisitorHash: visitor, Source: source, Medium: "social", CreatedAt: at}
}

func TestPromotionDedupAndFirstLastRegistration(t *testing.T) {
	r, db := promotionFixture(t)
	now := time.Now().UTC().Add(-time.Hour)
	first := promotionVisit("browser", "reddit", now)
	if err := r.RecordPromotionVisit(first, true); err != nil {
		t.Fatal(err)
	}
	for _, v := range []*model.PromotionVisit{promotionVisit("browser", "reddit", now.Add(time.Minute)), promotionVisit("browser", "direct", now.Add(2*time.Minute))} {
		if err := r.RecordPromotionVisit(v, v.Source != "direct"); err != nil {
			t.Fatal(err)
		}
	}
	var count int64
	db.Model(&model.PromotionVisit{}).Count(&count)
	if count != 1 {
		t.Fatal("reload/internal navigation duplicated", count)
	}
	last := promotionVisit("browser", "x", now.Add(3*time.Minute))
	if err := r.RecordPromotionVisit(last, true); err != nil {
		t.Fatal(err)
	}
	user := model.User{ID: "new", Username: "new", CreatedAt: now.Add(4 * time.Minute)}
	if err := db.Create(&user).Error; err != nil {
		t.Fatal(err)
	}
	if err := r.BindPromotionRegistration("browser", user.ID, time.Now()); err != nil {
		t.Fatal(err)
	}
	var a model.PromotionAttribution
	if err := db.First(&a, "user_id = ?", user.ID).Error; err != nil {
		t.Fatal(err)
	}
	if a.FirstVisitID != first.ID || a.SignupVisitID != last.ID {
		t.Fatalf("wrong attribution: %+v", a)
	}
	if err := r.RecordPromotionVisit(promotionVisit("browser", "google", now.Add(5*time.Minute)), true); err != nil {
		t.Fatal(err)
	}
	if err := r.BindPromotionRegistration("browser", user.ID, time.Now()); err != nil {
		t.Fatal(err)
	}
	db.First(&a, "user_id = ?", user.ID)
	if a.SignupVisitID != last.ID {
		t.Fatal("returning login rewrote source")
	}
	old := model.User{ID: "old", Username: "old", CreatedAt: now.Add(-time.Hour)}
	db.Create(&old)
	if err := r.BindPromotionRegistration("browser", old.ID, time.Now()); err != nil {
		t.Fatal(err)
	}
	db.Model(&model.PromotionAttribution{}).Count(&count)
	if count != 1 {
		t.Fatal("old account counted as new", count)
	}
	if err := r.BindPromotionRegistration("another-browser", user.ID, time.Now()); err != nil {
		t.Fatal(err)
	}
}

func TestPromotionCohortRevenueAndMigrationSeparation(t *testing.T) {
	r, db := promotionFixture(t)
	now := time.Now().UTC().Add(-2 * time.Hour)
	first := promotionVisit("browser", "reddit", now)
	last := promotionVisit("browser", "x", now.Add(time.Minute))
	for _, v := range []*model.PromotionVisit{first, last} {
		if err := r.RecordPromotionVisit(v, true); err != nil {
			t.Fatal(err)
		}
	}
	user := model.User{ID: "new", Username: "new", CreatedAt: now.Add(2 * time.Minute)}
	db.Create(&user)
	if err := r.BindPromotionRegistration("browser", user.ID, time.Now()); err != nil {
		t.Fatal(err)
	}
	credited := now.Add(time.Hour)
	for i, order := range []model.PaymentOrder{
		{Status: model.PaymentOrderCredited, ProductKind: model.TopupProductKindCredits, Currency: "USD", AmountFen: 500, CreditedAt: &credited},
		{Status: model.PaymentOrderCredited, ProductKind: model.TopupProductKindCredits, Currency: "USD", AmountFen: 200, CreditedAt: &credited},
		{Status: model.PaymentOrderCredited, ProductKind: model.TopupProductKindCredits, Currency: "CNY", AmountFen: 1000, CreditedAt: &credited},
		{Status: model.PaymentOrderPending, ProductKind: model.TopupProductKindCredits, Currency: "USD", AmountFen: 999, CreditedAt: &credited},
		{Status: model.PaymentOrderCredited, ProductKind: model.TopupProductKindStorage, Currency: "USD", AmountFen: 999, CreditedAt: &credited},
	} {
		order.ID = uuid.NewString()
		order.UserID = user.ID
		order.IdempotencyKey = order.ID
		order.MerchantOrderNo = order.ID[:30]
		if err := db.Create(&order).Error; err != nil {
			t.Fatal(i, err)
		}
	}
	if err := db.Create(&model.BalanceMigration{ID: "migration", UserID: user.ID, SourceSite: "seedance-cheap", Status: "completed", LedgerID: "ledger", TargetMicrocredits: 123000000, CreatedAt: now}).Error; err != nil {
		t.Fatal(err)
	}
	rows, err := r.PromotionMetrics(now.Add(-time.Minute), now.Add(30*time.Minute), false)
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range rows {
		if row.Source == "x" {
			if row.Registrations != 1 || row.Payers != 1 || row.Orders != 3 || len(row.Revenue) != 2 || row.Revenue[0].Currency != "CNY" || row.Revenue[0].Amount != 1000 || row.Revenue[1].Amount != 700 {
				t.Fatalf("wrong money %+v", row)
			}
		} else if row.Registrations != 0 {
			t.Fatal("wrong signup source", row)
		}
	}
	rows, err = r.PromotionMetrics(now.Add(-time.Minute), now.Add(30*time.Minute), true)
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range rows {
		if row.Source == "reddit" && row.Registrations != 1 {
			t.Fatal("first touch lost", row)
		}
	}
	m, err := r.PromotionMigrations(now.Add(-time.Minute), now.Add(30*time.Minute))
	if err != nil || len(m) != 1 || m[0].Microcredits != 123000000 {
		t.Fatal(m, err)
	}
}

func TestPromotionWindowAndExpiredBrowser(t *testing.T) {
	r, db := promotionFixture(t)
	now := time.Now().UTC()
	if err := r.RecordPromotionVisit(promotionVisit("browser", "old_campaign", now.Add(-31*24*time.Hour)), true); err != nil {
		t.Fatal(err)
	}
	current := promotionVisit("browser", "reddit", now.Add(-time.Minute))
	if err := r.RecordPromotionVisit(current, true); err != nil {
		t.Fatal(err)
	}
	user := model.User{ID: "new", Username: "new", CreatedAt: now}
	db.Create(&user)
	if err := r.BindPromotionRegistration("browser", user.ID, now); err != nil {
		t.Fatal(err)
	}
	var a model.PromotionAttribution
	db.First(&a, "user_id = ?", user.ID)
	if a.FirstVisitID != current.ID {
		t.Fatal("expired first touch retained", a)
	}
}

func TestPromotionCleanupRetainsRecentVisitsAndFinancialRecords(t *testing.T) {
	r, db := promotionFixture(t)
	now := time.Now().UTC()
	old := promotionVisit("old-browser", "old", now.Add(-400*24*time.Hour))
	recent := promotionVisit("new-browser", "x", now.Add(-time.Hour))
	for _, v := range []*model.PromotionVisit{old, recent} {
		if err := r.RecordPromotionVisit(v, true); err != nil {
			t.Fatal(err)
		}
	}
	// Even a long-lived, continuously active cookie must not retain dangling visit references.
	db.Model(&model.PromotionVisitor{}).Where("hash = ?", "old-browser").Update("last_seen_at", now)
	db.Create(&model.PromotionAttribution{UserID: "old-user", FirstVisitID: old.ID, SignupVisitID: old.ID, RegisteredAt: old.CreatedAt})
	db.Create(&model.BalanceMigration{ID: "historical-ledger", LedgerID: "retained", Status: "completed", CreatedAt: old.CreatedAt})
	if err := r.CleanupPromotions(now.Add(-365*24*time.Hour), now.Add(-30*24*time.Hour)); err != nil {
		t.Fatal(err)
	}
	var visits, visitors, attrs, ledgers int64
	db.Model(&model.PromotionVisit{}).Count(&visits)
	db.Model(&model.PromotionVisitor{}).Count(&visitors)
	db.Model(&model.PromotionAttribution{}).Count(&attrs)
	db.Model(&model.BalanceMigration{}).Count(&ledgers)
	if visits != 1 || visitors != 1 || attrs != 0 || ledgers != 1 {
		t.Fatalf("cleanup counts %d %d %d %d", visits, visitors, attrs, ledgers)
	}
}
