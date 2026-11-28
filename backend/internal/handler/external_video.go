package handler

import (
	"encoding/json"
	"io"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"yingce/backend/internal/service"
)

// Each prefix is a thin wire adapter; all paths share video.create idempotency.
func RegisterExternalVideoRoutes(r *gin.RouterGroup, svc *service.Service, legacy bool) {
	r.POST("/videos", RequireExternalAPI(svc, "tasks:write"), func(c *gin.Context) {
		p, _ := ExternalPrincipal(c)
		allowed, limitErr := svc.AllowRequest(c.Request.Context(), "external-video:"+p.UserID, 60, time.Minute)
		if limitErr != nil {
			failExternal(c, limitErr)
			return
		}
		if !allowed {
			c.Header("Retry-After", "60")
			failExternal(c, service.RateLimited("video submission rate limit reached"))
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 32<<20)
		req := service.ExternalVideoRequest{Fields: map[string]json.RawMessage{}}
		contentType, _, err := mime.ParseMediaType(c.GetHeader("Content-Type"))
		if err != nil {
			failExternal(c, service.BadAuthRequest("invalid Content-Type"))
			return
		}
		switch contentType {
		case "application/json":
			decoder := json.NewDecoder(c.Request.Body)
			if err = decoder.Decode(&req.Fields); err != nil || req.Fields == nil {
				failExternal(c, service.BadAuthRequest("invalid JSON body"))
				return
			}
			var extra any
			if decoder.Decode(&extra) != io.EOF {
				failExternal(c, service.BadAuthRequest("expected one JSON object"))
				return
			}
		case "multipart/form-data":
			if err = c.Request.ParseMultipartForm(2 << 20); err != nil {
				failExternal(c, service.BadAuthRequest("invalid or oversized multipart body"))
				return
			}
			defer c.Request.MultipartForm.RemoveAll()
			for _, key := range []string{"model", "prompt", "seconds", "duration", "size", "ratio", "aspect_ratio", "resolution", "input_reference", "images", "videos", "audios", "generate_audio", "watermark"} {
				values := c.Request.MultipartForm.Value[key]
				if len(values) == 0 {
					continue
				}
				if len(values) > 1 {
					failExternal(c, service.BadAuthRequest("duplicate field: "+key))
					return
				}
				if key == "images" || key == "videos" || key == "audios" {
					req.Fields[key] = json.RawMessage(values[0])
				} else {
					req.Fields[key], _ = json.Marshal(values[0])
				}
			}
			req.Files = c.Request.MultipartForm.File["input_reference"]
		default:
			failExternal(c, service.BadAuthRequest("use application/json or multipart/form-data"))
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
		video, err := svc.CreateExternalVideo(c.Request.Context(), p, idem, req)
		if err != nil {
			failExternal(c, err)
			return
		}
		externalVideoJSON(c, video, legacy)
	})
	r.GET("/videos/:id", RequireExternalAPI(svc, "tasks:read"), func(c *gin.Context) {
		p, _ := ExternalPrincipal(c)
		video, err := svc.ExternalVideo(c.Request.Context(), p, c.Param("id"))
		if err != nil {
			failExternal(c, err)
			return
		}
		externalVideoJSON(c, video, legacy)
	})
	r.GET("/videos/:id/content", RequireExternalAPI(svc, "tasks:read"), func(c *gin.Context) {
		p, _ := ExternalPrincipal(c)
		delivery, err := svc.ExternalVideoContent(c.Request.Context(), p, c.Param("id"), c.GetHeader("Range"))
		if err != nil {
			failExternal(c, err)
			return
		}
		// The external content endpoint always delivers bytes/redirect, never a
		// Cookie API envelope selected by the internal resource access query flag.
		c.Request.URL.RawQuery = ""
		serveResourceDelivery(c, delivery, "private, no-store", "attachment")
	})
}

func externalVideoJSON(c *gin.Context, video *service.ExternalVideo, legacy bool) {
	if video.ContentURL != "" {
		scheme := "http"
		if c.Request.TLS != nil || strings.EqualFold(c.GetHeader("X-Forwarded-Proto"), "https") {
			scheme = "https"
		}
		video.ContentURL = scheme + "://" + c.Request.Host + video.ContentURL
	}
	c.Header("X-Request-ID", video.RequestID)
	if !legacy {
		c.JSON(http.StatusOK, video)
		return
	}
	encoded, _ := json.Marshal(video)
	var body map[string]any
	_ = json.Unmarshal(encoded, &body)
	body["seconds"], _ = strconv.Atoi(video.Seconds)
	if video.ContentURL != "" {
		body["video_url"] = video.ContentURL
	}
	c.JSON(http.StatusOK, body)
}
