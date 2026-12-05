package app

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"net/url"
	"regexp"
	"strings"
	"time"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

var promotionLabel = regexp.MustCompile(`^[a-z0-9][a-z0-9_.-]{0,79}$`)
var promotionLandings = map[string]bool{"/": true, "/create": true, "/models": true, "/pricing": true, "/docs/mcp": true, "/migrations/receive": true}

type PromotionCapture struct {
	Code         string `json:"code"`
	Source       string `json:"source"`
	Medium       string `json:"medium"`
	Campaign     string `json:"campaign"`
	Content      string `json:"content"`
	ReferrerHost string `json:"referrerHost"`
}
type PromotionOverview struct {
	Rows       []repository.PromotionMetric          `json:"rows"`
	Migrations []repository.PromotionMigrationMetric `json:"migrations"`
	AsOf       time.Time                             `json:"asOf"`
}

func (s *Service) AdminPromotionLinks(ctx context.Context, actor *model.User) ([]model.PromotionLink, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	return s.repo.WithContext(ctx).PromotionLinks()
}
func (s *Service) AdminCreatePromotionLink(ctx context.Context, actor *model.User, link model.PromotionLink) (*model.PromotionLink, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	link.Name = strings.TrimSpace(link.Name)
	if link.Name == "" || len([]rune(link.Name)) > 120 || !promotionLabel.MatchString(link.Code) || !promotionLabel.MatchString(link.Source) || !promotionLabel.MatchString(link.Medium) || !promotionLandings[link.Landing] {
		return nil, NewAppError(400, "推广名称、渠道标识或落地页无效")
	}
	for _, v := range []string{link.Campaign, link.Content} {
		if v != "" && !promotionLabel.MatchString(v) {
			return nil, NewAppError(400, "活动与内容标识仅支持小写字母、数字、点、短横线和下划线")
		}
	}
	repo := s.repo.WithContext(ctx)
	if _, err := repo.PromotionLink(link.Code); err == nil {
		return nil, NewAppError(409, "推广链接标识已存在")
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}
	link.CreatedAt = time.Now().UTC()
	if err := repo.CreatePromotionLink(&link); err != nil {
		return nil, err
	}
	return &link, nil
}
func (s *Service) AdminUpdatePromotionLink(ctx context.Context, actor *model.User, code, name string, enabled bool) error {
	if err := s.RequireAdmin(actor); err != nil {
		return err
	}
	name = strings.TrimSpace(name)
	if !promotionLabel.MatchString(code) || name == "" || len([]rune(name)) > 120 {
		return NewAppError(400, "推广链接参数无效")
	}
	err := s.repo.WithContext(ctx).UpdatePromotionLink(code, name, enabled)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return NewAppError(404, "推广链接不存在")
	}
	return err
}
func promotionHash(token string) string { return fmt.Sprintf("%x", sha256.Sum256([]byte(token))) }
func (s *Service) CapturePromotion(ctx context.Context, token string, req PromotionCapture) (string, error) {
	if _, valid := siteTrafficUUID(token); !valid {
		token = uuid.NewString()
	}
	visit := model.PromotionVisit{ID: uuid.NewString(), VisitorHash: promotionHash(token), CreatedAt: time.Now().UTC()}
	explicit := false
	if req.Code != "" {
		if !promotionLabel.MatchString(req.Code) {
			return "", NewAppError(400, "推广链接无效")
		}
		link, err := s.repo.WithContext(ctx).PromotionLink(req.Code)
		if errors.Is(err, gorm.ErrRecordNotFound) || (err == nil && !link.Enabled) {
			return "", NewAppError(404, "推广链接不存在或已停用")
		}
		if err != nil {
			return "", err
		}
		visit.LinkCode, visit.Source, visit.Medium, visit.Campaign, visit.Content = link.Code, link.Source, link.Medium, link.Campaign, link.Content
		explicit = true
	} else if req.Source != "" {
		for _, v := range []string{req.Source, req.Medium, req.Campaign, req.Content} {
			if v != "" && !promotionLabel.MatchString(v) {
				return "", NewAppError(400, "来源标识无效")
			}
		}
		visit.Source, visit.Medium, visit.Campaign, visit.Content = req.Source, req.Medium, req.Campaign, req.Content
		if visit.Medium == "" {
			visit.Medium = "unspecified"
		}
		explicit = true
	} else {
		visit.Source, visit.Medium = "direct", "none"
		host := strings.ToLower(req.ReferrerHost)
		if host != "" {
			u, err := url.Parse("https://" + host)
			if err != nil || len(host) > 80 || u.Hostname() != host || u.Path != "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || !promotionLabel.MatchString(host) {
				return "", NewAppError(400, "来源域名无效")
			}
			// Authentication redirects are not acquisition channels.
			if host != "accounts.google.com" && host != "github.com" && host != "login.microsoftonline.com" {
				visit.Source, visit.Medium, explicit = host, "referral", true
				for _, social := range []struct{ domain, source string }{{"reddit.com", "reddit"}, {"x.com", "x"}, {"twitter.com", "x"}, {"t.co", "x"}} {
					if host == social.domain || strings.HasSuffix(host, "."+social.domain) {
						visit.Source, visit.Medium = social.source, "social"
					}
				}
				for _, domain := range []string{"google.com", "google.co.uk", "google.co.jp", "google.com.hk", "bing.com", "duckduckgo.com"} {
					if host == domain || strings.HasSuffix(host, "."+domain) {
						visit.Source = strings.Split(domain, ".")[0]
						visit.Medium = "organic"
					}
				}
			}
		}
	}
	if err := s.repo.WithContext(ctx).RecordPromotionVisit(&visit, explicit); err != nil {
		return "", err
	}
	return token, nil
}
func (s *Service) BindPromotionRegistration(ctx context.Context, token, session string) error {
	if _, valid := siteTrafficUUID(token); !valid {
		return nil
	}
	user, err := s.CurrentUser(session)
	if err != nil {
		return err
	}
	return s.repo.WithContext(ctx).BindPromotionRegistration(promotionHash(token), user.ID, time.Now())
}
func (s *Service) AdminPromotionOverview(ctx context.Context, actor *model.User, from, to, attribution string) (*PromotionOverview, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	if attribution != "first" && attribution != "signup" {
		return nil, NewAppError(400, "归因方式无效")
	}
	now := time.Now().UTC()
	start, end, err := parseSiteTrafficRange(SiteTrafficQuery{From: from, To: to}, now)
	if err != nil {
		return nil, err
	}
	if end.Sub(start) > 31*24*time.Hour {
		return nil, NewAppError(400, "每次最多查询31天")
	}
	repo := s.repo.WithContext(ctx)
	rows, err := repo.PromotionMetrics(start, end, attribution == "first")
	if err != nil {
		return nil, err
	}
	migrations, err := repo.PromotionMigrations(start, end)
	if err != nil {
		return nil, err
	}
	return &PromotionOverview{Rows: rows, Migrations: migrations, AsOf: now}, nil
}

func (s *Service) cleanupPromotions(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	lease, acquired, err := s.coordinator.AcquireLease(ctx, "promotion-cleanup", 1, time.Minute)
	if err != nil || !acquired {
		return err
	}
	defer lease.Release()
	now := time.Now()
	return s.repo.WithContext(ctx).CleanupPromotions(siteTrafficRetentionStart(now), now.Add(-30*24*time.Hour))
}
