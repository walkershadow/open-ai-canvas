package handler

import (
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"yingce/backend/internal/kernel"
	"yingce/backend/internal/service"
)

func RegisterExternalRequestRoutes(r *gin.RouterGroup, svc *service.Service) {
	r.GET("/external/balance", RequireExternalAPI(svc, "balance:read"), func(c *gin.Context) {
		principal, _ := ExternalPrincipal(c)
		result, err := svc.ExternalBalance(c.Request.Context(), principal)
		if err != nil {
			failExternal(c, err)
			return
		}
		c.JSON(http.StatusOK, result)
	})
	r.GET("/external/requests/:operation", RequireExternalAPI(svc, "tasks:read"), func(c *gin.Context) {
		principal, _ := ExternalPrincipal(c)
		values := c.Request.Header.Values("Idempotency-Key")
		if len(values) != 1 {
			failExternal(c, kernel.BadAuthRequest("one Idempotency-Key header is required"))
			return
		}
		result, err := svc.RecoverExternalRequest(c.Request.Context(), principal, c.Param("operation"), values[0])
		if err != nil {
			failExternal(c, err)
			return
		}
		c.Header("X-Request-ID", result.RequestID)
		c.Set(requestIDKey, result.RequestID)
		c.JSON(http.StatusOK, result)
	})
}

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
	keys.PATCH("/:id", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16<<10)
		var req struct {
			Scopes []string `json:"scopes"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			fail(c, http.StatusBadRequest, errors.New("无效的权限参数"))
			return
		}
		if err := svc.UpdateExternalAPIKeyScopes(c.Request.Context(), user.ID, c.Param("id"), req.Scopes); err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"updated": true})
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
		c.Header("Cache-Control", "no-store")
		requestID := uuid.NewString()
		c.Header("X-Request-ID", requestID)
		c.Set(requestIDKey, requestID)
		principal, err := svc.AuthorizeExternalAPI(c.Request.Context(), c.GetHeader("Authorization"), scope)
		if err != nil {
			failExternal(c, err)
			return
		}
		c.Set(externalPrincipalKey, principal)
		c.Next()
	}
}

func failExternal(c *gin.Context, err error) {
	status, kind, code, message := 500, "server_error", "internal_error", "Internal server error"
	var modelErr *service.ModelError
	if errors.As(err, &modelErr) && modelErr.AppError != nil {
		err = modelErr.AppError
	}
	var appErr *kernel.AppError
	if errors.As(err, &appErr) && appErr.Status < 500 {
		status, message = appErr.Status, appErr.Message
		switch status {
		case 400:
			kind, code = "invalid_request_error", "invalid_request"
		case 401:
			kind, code = "authentication_error", "invalid_api_key"
			c.Header("WWW-Authenticate", "Bearer")
		case 403:
			kind, code = "permission_error", "insufficient_scope"
		case 404:
			kind, code = "invalid_request_error", "request_not_found"
		case 409:
			kind, code = "invalid_request_error", "idempotency_conflict"
		case 429:
			kind, code = "rate_limit_error", "quota_exceeded"
		}
		if appErr.Reason == "video_not_ready" || appErr.Reason == "image_not_ready" || appErr.Reason == kernel.ReasonAmbiguousModel {
			code = string(appErr.Reason)
		}
	} else if appErr != nil && appErr.Status >= 500 && appErr.Status <= 599 {
		status = appErr.Status
		switch status {
		case 502:
			code = "upstream_error"
		case 503:
			code = "service_unavailable"
		case 504:
			code = "timeout"
		}
	}
	c.AbortWithStatusJSON(status, gin.H{"error": gin.H{"message": message, "type": kind, "code": code, "param": nil}})
}

func ExternalPrincipal(c *gin.Context) (*service.ExternalAPIPrincipal, bool) {
	v, ok := c.Get(externalPrincipalKey)
	if !ok {
		return nil, false
	}
	p, ok := v.(*service.ExternalAPIPrincipal)
	return p, ok && p != nil
}
