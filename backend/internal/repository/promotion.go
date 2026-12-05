package repository

import (
	"errors"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"time"
	"yingce/backend/internal/model"
)

func (r *Repository) PromotionLinks() ([]model.PromotionLink, error) {
	items := []model.PromotionLink{}
	err := r.db.Order("created_at DESC, code ASC").Find(&items).Error
	return items, err
}
func (r *Repository) PromotionLink(code string) (*model.PromotionLink, error) {
	var item model.PromotionLink
	err := r.db.First(&item, "code = ?", code).Error
	return &item, err
}
func (r *Repository) CreatePromotionLink(item *model.PromotionLink) error {
	return r.db.Create(item).Error
}
func (r *Repository) UpdatePromotionLink(code, name string, enabled bool) error {
	result := r.db.Model(&model.PromotionLink{}).Where("code = ?", code).Updates(map[string]any{"name": name, "enabled": enabled})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	return nil
}

func (r *Repository) RecordPromotionVisit(visit *model.PromotionVisit, explicit bool) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		visitor := model.PromotionVisitor{Hash: visit.VisitorHash, FirstVisitID: visit.ID, LastVisitID: visit.ID, LastSeenAt: visit.CreatedAt}
		insert := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&visitor)
		if insert.Error != nil {
			return insert.Error
		}
		fresh := insert.RowsAffected == 1
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&visitor, "hash = ?", visit.VisitorHash).Error; err != nil {
			return err
		}
		if !fresh {
			var last model.PromotionVisit
			if err := tx.First(&last, "id = ?", visitor.LastVisitID).Error; err != nil {
				return err
			}
			same := last.LinkCode == visit.LinkCode && last.Source == visit.Source && last.Medium == visit.Medium && last.Campaign == visit.Campaign && last.Content == visit.Content
			// Same campaign reloads and internal navigation share a 30-minute visit. A new explicit campaign starts a new touch.
			if visit.CreatedAt.Sub(visitor.LastSeenAt) < 30*time.Minute && (!explicit || same) {
				return tx.Model(&visitor).Update("last_seen_at", visit.CreatedAt).Error
			}
			var first model.PromotionVisit
			if err := tx.First(&first, "id = ?", visitor.FirstVisitID).Error; err != nil {
				return err
			}
			if visit.CreatedAt.Sub(first.CreatedAt) > 30*24*time.Hour {
				visitor.FirstVisitID = visit.ID
			}
		}
		if err := tx.Create(visit).Error; err != nil {
			return err
		}
		return tx.Model(&visitor).Updates(map[string]any{"first_visit_id": visitor.FirstVisitID, "last_visit_id": visit.ID, "last_seen_at": visit.CreatedAt}).Error
	})
}

func (r *Repository) BindPromotionRegistration(hash, userID string, now time.Time) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		var user model.User
		if err := tx.First(&user, "id = ?", userID).Error; err != nil {
			return err
		}
		var visitor model.PromotionVisitor
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&visitor, "hash = ?", hash).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil
			}
			return err
		}
		// Reconstruct touches at registration time, so a later login/campaign never rewrites acquisition.
		var first, last model.PromotionVisit
		q := tx.Where("visitor_hash = ? AND created_at <= ? AND created_at >= ?", hash, user.CreatedAt, user.CreatedAt.Add(-30*24*time.Hour))
		if err := q.Order("created_at ASC, id ASC").First(&first).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil
			}
			return err
		}
		if err := tx.Where("visitor_hash = ? AND created_at <= ? AND created_at >= ?", hash, user.CreatedAt, user.CreatedAt.Add(-30*24*time.Hour)).Order("created_at DESC, id DESC").First(&last).Error; err != nil {
			return err
		}
		// Old accounts cannot be retroactively attributed by opening a new link.
		if now.Sub(user.CreatedAt) > 24*time.Hour {
			return nil
		}
		return tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&model.PromotionAttribution{UserID: user.ID, FirstVisitID: first.ID, SignupVisitID: last.ID, RegisteredAt: user.CreatedAt}).Error
	})
}

type PromotionMetric struct {
	LinkCode      string             `json:"linkCode"`
	Source        string             `json:"source"`
	Medium        string             `json:"medium"`
	Campaign      string             `json:"campaign"`
	Content       string             `json:"content"`
	Visits        int64              `json:"visits"`
	Visitors      int64              `json:"visitors"`
	Registrations int64              `json:"registrations"`
	Payers        int64              `json:"payers"`
	Orders        int64              `json:"orders"`
	Revenue       []PromotionRevenue `json:"revenue" gorm:"-"`
}
type PromotionRevenue struct {
	Currency string `json:"currency"`
	Amount   int64  `json:"amount,string"`
}
type PromotionMigrationMetric struct {
	SourceSite   string `json:"sourceSite"`
	Users        int64  `json:"users"`
	Transfers    int64  `json:"transfers"`
	Microcredits int64  `json:"microcredits,string"`
}

func (r *Repository) PromotionMetrics(from, to time.Time, firstTouch bool) ([]PromotionMetric, error) {
	rows := []PromotionMetric{}
	err := r.db.Model(&model.PromotionVisit{}).Select("link_code, source, medium, campaign, content, COUNT(*) AS visits, COUNT(DISTINCT visitor_hash) AS visitors").Where("created_at >= ? AND created_at < ?", from, to).Group("link_code, source, medium, campaign, content").Order("visits DESC").Find(&rows).Error
	if err != nil {
		return nil, err
	}
	column := "signup_visit_id"
	if firstTouch {
		column = "first_visit_id"
	}
	// Aggregate all channels together; query count stays constant as campaigns grow.
	dimensions := "v.link_code, v.source, v.medium, v.campaign, v.content"
	cohort := func() *gorm.DB {
		return r.db.Table("promotion_attributions AS a").Joins("JOIN promotion_visits AS v ON v.id = a."+column).Where("v.created_at >= ? AND v.created_at < ?", from, to)
	}
	payments := func(join string) *gorm.DB {
		return cohort().Joins(join+" payment_orders AS p ON p.user_id = a.user_id AND p.status = ? AND p.product_kind = ? AND p.credited_at >= a.registered_at", model.PaymentOrderCredited, model.TopupProductKindCredits)
	}
	var conversions []PromotionMetric
	if err := payments("LEFT JOIN").Select(dimensions + ", COUNT(DISTINCT a.user_id) AS registrations, COUNT(DISTINCT p.user_id) AS payers, COUNT(p.id) AS orders").Group(dimensions).Scan(&conversions).Error; err != nil {
		return nil, err
	}
	var amounts []struct {
		LinkCode, Source, Medium, Campaign, Content, Currency string
		Amount                                                int64
	}
	if err := payments("JOIN").Select(dimensions + ", p.currency, SUM(p.amount_fen) AS amount").Group(dimensions + ", p.currency").Order("p.currency").Scan(&amounts).Error; err != nil {
		return nil, err
	}
	index := map[[5]string]*PromotionMetric{}
	for i := range rows {
		row := &rows[i]
		row.Revenue = []PromotionRevenue{}
		index[[5]string{row.LinkCode, row.Source, row.Medium, row.Campaign, row.Content}] = row
	}
	for _, c := range conversions {
		if row := index[[5]string{c.LinkCode, c.Source, c.Medium, c.Campaign, c.Content}]; row != nil {
			row.Registrations, row.Payers, row.Orders = c.Registrations, c.Payers, c.Orders
		}
	}
	for _, a := range amounts {
		if row := index[[5]string{a.LinkCode, a.Source, a.Medium, a.Campaign, a.Content}]; row != nil {
			row.Revenue = append(row.Revenue, PromotionRevenue{Currency: a.Currency, Amount: a.Amount})
		}
	}
	return rows, nil
}
func (r *Repository) PromotionMigrations(from, to time.Time) ([]PromotionMigrationMetric, error) {
	rows := []PromotionMigrationMetric{}
	err := r.db.Model(&model.BalanceMigration{}).Select("source_site, COUNT(DISTINCT user_id) AS users, COUNT(*) AS transfers, SUM(target_microcredits) AS microcredits").Where("created_at >= ? AND created_at < ? AND ledger_id <> '' AND status IN ?", from, to, []string{"destination_credited", "completed"}).Group("source_site").Order("source_site").Scan(&rows).Error
	return rows, err
}

func (r *Repository) CleanupPromotions(cutoff, visitorCutoff time.Time) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("registered_at < ?", cutoff).Delete(&model.PromotionAttribution{}).Error; err != nil {
			return err
		}
		oldVisits := tx.Model(&model.PromotionVisit{}).Select("id").Where("created_at < ?", cutoff)
		if err := tx.Where("last_seen_at < ? OR first_visit_id IN (?) OR last_visit_id IN (?)", visitorCutoff, oldVisits, oldVisits).Delete(&model.PromotionVisitor{}).Error; err != nil {
			return err
		}
		return tx.Where("created_at < ?", cutoff).Delete(&model.PromotionVisit{}).Error
	})
}
