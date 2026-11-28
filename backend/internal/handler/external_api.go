package handler

import (
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"yingce/backend/internal/kernel"
	"yingce/backend/internal/service"
)

func RegisterExternalAPIKeyRoutes(r *gin.RouterGroup, svc *service.Service) {
	keys := r.Group("/external-api-keys")
	keys.Use(func(c *gin.Context) { c.Header("Cache-Control", "no-store"); c.Next() })
	keys.GET("", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		items, err := svc.ExternalAPIKeys(c.Request.Context(), user.ID)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, items)
	})
	keys.POST("", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		if !enforceRateLimit(c, "external-key-create:"+user.ID, 20, time.Hour) {
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16<<10)
		var req service.CreateExternalAPIKeyRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			fail(c, http.StatusBadRequest, errors.New("无效的密钥参数"))
			return
		}
		result, err := svc.CreateExternalAPIKey(c.Request.Context(), user.ID, req)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, result)
	})
	keys.DELETE("/:id", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		if err := svc.RevokeExternalAPIKey(c.Request.Context(), user.ID, c.Param("id")); err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"revoked": true})
	})
}

const externalPrincipalKey = "yingce.externalPrincipal"

// RequireExternalAPI is opt-in for external routes; it never grants a session
// or changes currentUser, preventing API keys from reaching admin/web routes.
func RequireExternalAPI(svc *service.Service, scope string) gin.HandlerFunc {
	return func(c *gin.Context) {
		principal, err := svc.AuthorizeExternalAPI(c.Request.Context(), c.GetHeader("Authorization"), scope)
		if err != nil {
			status, kind, code, message := 500, "server_error", "internal_error", "Internal server error"
			var appErr *kernel.AppError
			if errors.As(err, &appErr) {
				status, message = appErr.Status, appErr.Message
				if status == 401 {
					kind, code = "authentication_error", "invalid_api_key"
					c.Header("WWW-Authenticate", "Bearer")
				}
				if status == 403 {
					kind, code = "permission_error", "insufficient_scope"
				}
			}
			c.AbortWithStatusJSON(status, gin.H{"error": gin.H{"message": message, "type": kind, "code": code, "param": nil}})
			return
		}
		c.Set(externalPrincipalKey, principal)
		c.Next()
	}
}

func ExternalPrincipal(c *gin.Context) (*service.ExternalAPIPrincipal, bool) {
	v, ok := c.Get(externalPrincipalKey)
	if !ok {
		return nil, false
	}
	p, ok := v.(*service.ExternalAPIPrincipal)
	return p, ok && p != nil
}
