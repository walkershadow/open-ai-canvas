package handler

import (
	"errors"
	"net/http"

	"yingce/backend/internal/service"

	"github.com/gin-gonic/gin"
)

// RegisterModelCatalogRoutes 注册统一模型目录路由
func RegisterModelCatalogRoutes(r *gin.RouterGroup, svc *service.Service) {
	r.GET("/public/model-catalog/html", func(c *gin.Context) {
		view := c.Query("view")
		if view != "models" && view != "pricing" {
			fail(c, http.StatusBadRequest, errors.New("无效目录视图"))
			return
		}
		html, err := svc.PublicModelCatalogHTML(view == "pricing")
		if err != nil {
			failService(c, err)
			return
		}
		c.Header("Cache-Control", "no-store")
		c.Header("X-Robots-Tag", "noindex")
		c.Data(http.StatusOK, "text/html; charset=utf-8", []byte(html))
	})
	// Explicit public projection ignores stale cookies and never exposes a user's pricing.
	r.GET("/public/model-catalog", func(c *gin.Context) {
		catalog, err := svc.ModelCatalogForGuest()
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, catalog)
	})
	r.POST("/model-catalog/quote", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		var req service.ChannelModelQuoteRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			fail(c, http.StatusBadRequest, errors.New("模型报价请求格式错误"))
			return
		}
		quote, err := svc.QuoteChannelModel(user.ID, req)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"quote": quote})
	})
	r.GET("/model-catalog", func(c *gin.Context) {
		expectedUser := c.GetHeader("X-Canvas-Expected-User")
		if sessionCookie(c) == "" && (expectedUser == "" || expectedUser == "guest") {
			catalog, err := svc.ModelCatalogForGuest()
			if err != nil {
				failService(c, err)
				return
			}
			ok(c, catalog)
			return
		}
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		catalog, err := svc.ModelCatalogForUser(user, nil)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, catalog)
	})

	r.POST("/model-catalog/available", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		var intent service.ModelRequestIntent
		if err := c.ShouldBindJSON(&intent); err != nil {
			fail(c, http.StatusBadRequest, errors.New("模型能力请求格式错误"))
			return
		}
		catalog, err := svc.ModelCatalogForUser(user, &intent)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, catalog)
	})

}
