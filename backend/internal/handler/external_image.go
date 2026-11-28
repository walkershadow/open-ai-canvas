package handler

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"yingce/backend/internal/service"
)

func RegisterExternalImageRoutes(r *gin.RouterGroup, svc *service.Service) {
	r.POST("/images/generations", RequireExternalAPI(svc, "tasks:write"), externalImageGeneration(svc, 100*time.Second))
	r.GET("/images/requests/:id", RequireExternalAPI(svc, "tasks:read"), func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 100*time.Second)
		defer cancel()
		p, _ := ExternalPrincipal(c)
		result, err := svc.ExternalImageResult(ctx, p, c.Param("id"), c.DefaultQuery("response_format", "url"))
		if err != nil {
			failExternal(c, err)
			return
		}
		externalImageJSON(c, result)
	})
}

func externalImageGeneration(svc *service.Service, budget time.Duration) gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), budget)
		defer cancel()
		p, _ := ExternalPrincipal(c)
		allowed, err := svc.AllowRequest(ctx, "external-image:"+p.UserID, 60, time.Minute)
		if err != nil {
			failExternal(c, err)
			return
		}
		if !allowed {
			c.Header("Retry-After", "60")
			failExternal(c, service.RateLimited("image submission rate limit reached"))
			return
		}
		contentType, _, err := mime.ParseMediaType(c.GetHeader("Content-Type"))
		if err != nil || contentType != "application/json" {
			failExternal(c, service.BadAuthRequest("use application/json"))
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
		var req service.ExternalImageRequest
		decoder := json.NewDecoder(c.Request.Body)
		if decoder.Decode(&req.Fields) != nil || req.Fields == nil {
			failExternal(c, service.BadAuthRequest("invalid JSON object"))
			return
		}
		var extra any
		if decoder.Decode(&extra) != io.EOF {
			failExternal(c, service.BadAuthRequest("expected one JSON object"))
			return
		}
		var idem *string
		if values, ok := c.Request.Header["Idempotency-Key"]; ok {
			if len(values) != 1 {
				failExternal(c, service.BadAuthRequest("invalid Idempotency-Key"))
				return
			}
			idem = &values[0]
		}
		receipt, format, err := svc.CreateExternalImage(ctx, p, idem, req)
		if err != nil {
			if errors.Is(err, context.DeadlineExceeded) {
				c.AbortWithStatusJSON(http.StatusGatewayTimeout, gin.H{"error": gin.H{"message": "Request budget exceeded; recover with the original Idempotency-Key", "type": "server_error", "code": "timeout", "param": nil}})
				return
			}
			failExternal(c, err)
			return
		}
		c.Header("X-Request-ID", receipt.RequestID)
		c.Set(requestIDKey, receipt.RequestID)
		c.Header("X-Task-ID", receipt.TaskID)
		result, err := svc.WaitExternalImages(ctx, p, receipt.TaskID, format)
		if err != nil {
			if c.Request.Context().Err() != nil {
				return
			}
			if errors.Is(err, context.DeadlineExceeded) {
				c.AbortWithStatusJSON(http.StatusGatewayTimeout, gin.H{"error": gin.H{"message": "Image task is still recoverable; query recovery_url or retry with the same Idempotency-Key", "type": "server_error", "code": "image_wait_timeout", "param": nil, "request_id": receipt.RequestID, "task_id": receipt.TaskID, "recovery_url": "/v1/images/requests/" + receipt.TaskID}})
				return
			}
			failExternal(c, err)
			return
		}
		externalImageJSON(c, result)
	}
}

func externalImageJSON(c *gin.Context, result *service.ExternalImages) {
	for i := range result.Data {
		if strings.HasPrefix(result.Data[i].URL, "/") {
			scheme := "http"
			if c.Request.TLS != nil || strings.EqualFold(c.GetHeader("X-Forwarded-Proto"), "https") {
				scheme = "https"
			}
			result.Data[i].URL = scheme + "://" + c.Request.Host + result.Data[i].URL
		}
	}
	c.JSON(http.StatusOK, result)
}
