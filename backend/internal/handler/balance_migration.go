package handler

import (
	"context"
	"github.com/gin-gonic/gin"
	"io"
	"net/http"
	"time"
	"yingce/backend/internal/service"
)

func registerBalanceMigrationRoutes(r *gin.RouterGroup, svc *service.Service) {
	for _, action := range []string{"prepare", "redeem", "execute", "status", "cancel"} {
		r.POST("/internal/migrations/"+action, func(c *gin.Context) {
			c.Header("Cache-Control", "no-store")
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16<<10)
			body, err := io.ReadAll(c.Request.Body)
			if err != nil {
				c.Status(http.StatusRequestEntityTooLarge)
				return
			}
			ctx, cancel := context.WithTimeout(c.Request.Context(), 100*time.Second)
			defer cancel()
			status, raw, signature := svc.SourceMigrationRequest(ctx, c.Request.URL.Path, c.Request.Header, body)
			if signature != "" {
				c.Header("X-Migration-Signature", signature)
			}
			c.Data(status, "application/json", raw)
		})
	}
	for _, action := range []string{"preview", "confirm"} {
		r.POST("/wallet/migration-handoff/"+action, func(c *gin.Context) {
			c.Header("Cache-Control", "no-store")
			user, err := currentUser(c, svc)
			if err != nil {
				failService(c, err)
				return
			}
			if !enforceRateLimit(c, "migration-handoff:"+user.ID, 20, time.Minute) {
				return
			}
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
			var req struct {
				Intent string `json:"intent"`
			}
			if c.ShouldBindJSON(&req) != nil || len(req.Intent) != 64 {
				fail(c, 400, service.BadAuthRequest("迁移意向无效"))
				return
			}
			var result map[string]any
			if action == "preview" {
				result, err = svc.MigrationHandoffPreview(user, req.Intent)
			} else {
				result, err = svc.ConfirmMigrationHandoff(user, req.Intent)
			}
			if err != nil {
				failService(c, err)
				return
			}
			ok(c, result)
		})
	}
	r.GET("/wallet/migrations", func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		result, err := svc.BalanceMigrations(user)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, result)
	})
	r.POST("/wallet/migrations", func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		if !enforceRateLimit(c, "migration-start:"+user.ID, 10, time.Hour) {
			return
		}
		result, err := svc.BeginBalanceMigration(user)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, result)
	})
	for _, action := range []string{"authorize", "resume", "cancel"} {
		r.POST("/wallet/migrations/:id/"+action, func(c *gin.Context) {
			c.Header("Cache-Control", "no-store")
			user, err := currentUser(c, svc)
			if err != nil {
				failService(c, err)
				return
			}
			if !enforceRateLimit(c, "migration-recover:"+user.ID, 20, time.Minute) {
				return
			}
			ctx, cancel := context.WithTimeout(c.Request.Context(), 100*time.Second)
			defer cancel()
			var result any
			switch action {
			case "authorize":
				c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16<<10)
				var req struct {
					State string `json:"state"`
					Code  string `json:"code"`
				}
				if err = c.ShouldBindJSON(&req); err != nil {
					fail(c, 400, err)
					return
				}
				result, err = svc.AuthorizeBalanceMigration(ctx, user, c.Param("id"), req.State, req.Code)
			case "resume":
				result, err = svc.ResumeBalanceMigration(ctx, user, c.Param("id"))
			case "cancel":
				result, err = svc.CancelBalanceMigration(ctx, user, c.Param("id"))
			}
			if err != nil {
				failService(c, err)
				return
			}
			ok(c, result)
		})
	}
	r.GET("/admin/users/:id/balance-migrations", func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		actor, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		result, err := svc.AdminBalanceMigrations(actor, c.Param("id"))
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, result)
	})
	r.PATCH("/admin/users/:id/balance-migrations", func(c *gin.Context) {
		actor, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
		var req struct {
			Version *int64 `json:"version" binding:"required"`
			Allowed *bool  `json:"allowed" binding:"required"`
			Reason  string `json:"reason"`
		}
		if err = c.ShouldBindJSON(&req); err != nil {
			fail(c, 400, err)
			return
		}
		if err = svc.AllowBalanceMigrationAgain(actor, c.Param("id"), req.Reason, *req.Version, *req.Allowed); err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{})
	})
}
