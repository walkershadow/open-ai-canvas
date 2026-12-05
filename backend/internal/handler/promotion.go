package handler

import (
	"github.com/gin-gonic/gin"
	"log"
	"net/http"
	"strings"
	"time"
	"yingce/backend/internal/model"
	"yingce/backend/internal/service"
)

const promotionCookie = "frameisle-promotion"

func RegisterPromotionRoutes(r *gin.RouterGroup, svc *service.Service) {
	r.POST("/promotion/visits", func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		if !siteTrafficOriginAllowed(c) {
			fail(c, 403, errPromotionOrigin)
			return
		}
		if !enforceRateLimit(c, "promotion:all", 3000, time.Minute) || !enforceRateLimit(c, "promotion:"+siteTrafficRateBucket(c.ClientIP()), 60, time.Minute) {
			return
		}
		if c.GetHeader("DNT") == "1" || c.GetHeader("Sec-GPC") == "1" {
			ok(c, gin.H{"recorded": false})
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2048)
		var req service.PromotionCapture
		if err := c.ShouldBindJSON(&req); err != nil {
			fail(c, 400, errPromotionOrigin)
			return
		}
		token, _ := c.Cookie(promotionCookie)
		token, err := svc.CapturePromotion(c.Request.Context(), token, req)
		if err != nil {
			failService(c, err)
			return
		}
		secure := c.Request.TLS != nil || strings.EqualFold(c.GetHeader("X-Forwarded-Proto"), "https")
		http.SetCookie(c.Writer, &http.Cookie{Name: promotionCookie, Value: token, Path: "/", MaxAge: 30 * 24 * 3600, HttpOnly: true, Secure: secure, SameSite: http.SameSiteLaxMode})
		if sessionCookie(c) != "" {
			if err := svc.BindPromotionRegistration(c.Request.Context(), token, sessionCookie(c)); err != nil {
				log.Print("promotion registration binding failed")
			}
		}
		ok(c, gin.H{"recorded": true})
	})
	r.GET("/admin/promotions", func(c *gin.Context) {
		actor, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		items, err := svc.AdminPromotionLinks(c.Request.Context(), actor)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, items)
	})
	r.POST("/admin/promotions", func(c *gin.Context) {
		actor, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
		var link model.PromotionLink
		if err := c.ShouldBindJSON(&link); err != nil {
			fail(c, 400, errPromotionOrigin)
			return
		}
		result, err := svc.AdminCreatePromotionLink(c.Request.Context(), actor, link)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, result)
	})
	r.PATCH("/admin/promotions/:code", func(c *gin.Context) {
		actor, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
		var req struct {
			Name    string `json:"name"`
			Enabled *bool  `json:"enabled"`
		}
		if err := c.ShouldBindJSON(&req); err != nil || req.Enabled == nil {
			fail(c, 400, errPromotionOrigin)
			return
		}
		if err := svc.AdminUpdatePromotionLink(c.Request.Context(), actor, c.Param("code"), req.Name, *req.Enabled); err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"updated": true})
	})
	r.GET("/admin/promotions/overview", func(c *gin.Context) {
		actor, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		result, err := svc.AdminPromotionOverview(c.Request.Context(), actor, c.Query("from"), c.Query("to"), c.DefaultQuery("attribution", "signup"))
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, result)
	})
}

var errPromotionOrigin = service.NewAppError(400, "推广统计请求无效")

func bindPromotionSession(c *gin.Context, svc *service.Service, session string) {
	if c.GetHeader("DNT") == "1" || c.GetHeader("Sec-GPC") == "1" {
		return
	}
	token, _ := c.Cookie(promotionCookie)
	if token == "" {
		return
	}
	if err := svc.BindPromotionRegistration(c.Request.Context(), token, session); err != nil {
		log.Print("promotion registration binding failed")
	}
}
