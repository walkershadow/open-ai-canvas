package handler

import (
	"github.com/gin-gonic/gin"
	"net/http"
	"yingce/backend/internal/model"
	"yingce/backend/internal/service"
)

func registerDailyGrantPolicyRoutes(r *gin.RouterGroup, svc *service.Service) {
	r.GET("/admin/daily-grant-policy", func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		policy, err := svc.AdminDailyGrantPolicy(user)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"policy": policy})
	})
	r.PATCH("/admin/daily-grant-policy", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 32<<10)
		var req struct {
			Version      *int64   `json:"version" binding:"required"`
			Amount       *int64   `json:"amountMicrocredits" binding:"required"`
			Enabled      bool     `json:"enabled"`
			Timezone     string   `json:"timezone" binding:"required"`
			Capabilities []string `json:"capabilities"`
			ModelIDs     []string `json:"modelIds"`
		}
		if err = c.ShouldBindJSON(&req); err != nil {
			fail(c, http.StatusBadRequest, err)
			return
		}
		policy, err := svc.UpdateDailyGrantPolicy(user, model.DailyGrantPolicy{Version: *req.Version, AmountMicrocredits: *req.Amount, Enabled: req.Enabled, Timezone: req.Timezone, Capabilities: req.Capabilities, ModelIDs: req.ModelIDs})
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"policy": policy})
	})
}
