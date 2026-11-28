package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"yingce/backend/internal/service"
)

func RegisterExternalChatRoutes(r *gin.RouterGroup, svc *service.Service) {
	r.POST("/chat/completions", RequireExternalAPI(svc, "tasks:write"), externalChatSubmission(svc, 100*time.Second, 8*time.Minute))
	r.GET("/chat/requests/:id", RequireExternalAPI(svc, "tasks:read"), func(c *gin.Context) {
		p, _ := ExternalPrincipal(c)
		state, err := svc.ReadExternalChat(c.Request.Context(), p, c.Param("id"), true)
		if err != nil {
			failExternal(c, err)
			return
		}
		if state.Completion == nil {
			c.AbortWithStatusJSON(409, gin.H{"error": gin.H{"type": "invalid_request_error", "code": "chat_not_ready", "message": "Chat result is not ready", "param": nil}})
			return
		}
		c.JSON(200, state.Completion)
	})
}

func externalChatSubmission(svc *service.Service, syncBudget, streamBudget time.Duration) gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), syncBudget)
		defer cancel()
		p, _ := ExternalPrincipal(c)
		allowed, err := svc.AllowRequest(ctx, "external-chat:"+p.UserID, 60, time.Minute)
		if err != nil {
			failExternal(c, err)
			return
		}
		if !allowed {
			c.Header("Retry-After", "60")
			failExternal(c, service.RateLimited("chat submission rate limit reached"))
			return
		}
		contentType, _, err := mime.ParseMediaType(c.GetHeader("Content-Type"))
		if err != nil || contentType != "application/json" {
			failExternal(c, service.BadAuthRequest("use application/json"))
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
		decoder := json.NewDecoder(c.Request.Body)
		var req service.ExternalChatRequest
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
		receipt, stream, usage, err := svc.CreateExternalChat(ctx, p, idem, req)
		if err != nil {
			if ctx.Err() != nil {
				c.AbortWithStatusJSON(504, gin.H{"error": gin.H{"type": "server_error", "code": "timeout", "message": "Recover with the original Idempotency-Key", "param": nil}})
				return
			}
			failExternal(c, err)
			return
		}
		c.Header("X-Request-ID", receipt.RequestID)
		c.Header("X-Task-ID", receipt.TaskID)
		c.Set(requestIDKey, receipt.RequestID)
		if stream {
			streamCtx, stop := context.WithTimeout(c.Request.Context(), streamBudget)
			defer stop()
			externalChatStream(c, svc, streamCtx, p, receipt.TaskID, usage, syncBudget)
			return
		}
		ticker := time.NewTicker(500 * time.Millisecond)
		defer ticker.Stop()
		for {
			state, err := svc.ReadExternalChat(ctx, p, receipt.TaskID, false)
			if ctx.Err() != nil {
				if c.Request.Context().Err() != nil {
					return
				}
				c.AbortWithStatusJSON(504, gin.H{"error": gin.H{"type": "server_error", "code": "chat_wait_timeout", "message": "Chat remains recoverable; query recovery_url or retry the original Idempotency-Key", "param": nil, "task_id": receipt.TaskID, "request_id": receipt.RequestID, "recovery_url": "/v1/chat/requests/" + receipt.TaskID}})
				return
			}
			if err != nil {
				failExternal(c, err)
				return
			}
			if state.Completion != nil {
				c.JSON(200, state.Completion)
				return
			}
			select {
			case <-ctx.Done():
			case <-ticker.C:
			}
		}
	}
}

func externalChatStream(c *gin.Context, svc *service.Service, ctx context.Context, p *service.ExternalAPIPrincipal, taskID string, includeUsage bool, firstBudget time.Duration) {
	state, err := svc.ReadExternalChat(ctx, p, taskID, false)
	if err != nil {
		failExternal(c, err)
		return
	}
	c.Header("Content-Type", "text/event-stream")
	c.Header("Cache-Control", "no-store")
	c.Header("X-Accel-Buffering", "no")
	c.Status(200)
	write := func(value any) bool {
		raw, err := json.Marshal(value)
		if err != nil {
			return false
		}
		if _, err = fmt.Fprintf(c.Writer, "data: %s\n\n", raw); err != nil {
			return false
		}
		c.Writer.Flush()
		return true
	}
	chunk := func(delta map[string]any, finish any) bool {
		return write(gin.H{"id": state.ID, "object": "chat.completion.chunk", "created": state.Created, "model": state.Model, "choices": []any{gin.H{"index": 0, "delta": delta, "finish_reason": finish}}})
	}
	streamError := func(code string) {
		_ = write(gin.H{"error": gin.H{"type": "server_error", "code": code, "message": "Stream interrupted; recover the existing task", "task_id": taskID, "recovery_url": "/v1/chat/requests/" + taskID}})
	}
	if !chunk(map[string]any{"role": "assistant", "content": ""}, nil) {
		return
	}
	ticker := time.NewTicker(500 * time.Millisecond)
	defer ticker.Stop()
	heartbeat := time.NewTicker(15 * time.Second)
	defer heartbeat.Stop()
	sent := ""
	started, lastOutput := time.Now(), time.Now()
	for {
		if err != nil {
			streamError("chat_generation_failed")
			return
		}
		// The persisted final result repairs a dropped observability event. Never
		// fabricate success if persisted text no longer extends what was delivered.
		if !strings.HasPrefix(state.Text, sent) {
			streamError("chat_stream_inconsistent")
			return
		}
		if len(state.Text) > len(sent) {
			if !chunk(map[string]any{"content": state.Text[len(sent):]}, nil) {
				return
			}
			sent = state.Text
			lastOutput = time.Now()
		}
		if result := state.Completion; result != nil {
			message := result.Choices[0].Message
			delta := map[string]any{}
			if len(message.ToolCalls) > 0 {
				calls := []any{}
				for i, call := range message.ToolCalls {
					item := gin.H{"index": i, "id": call.ID, "type": call.Type, "function": call.Function}
					if call.ThoughtSignature != "" {
						item["thoughtSignature"] = call.ThoughtSignature
					}
					calls = append(calls, item)
				}
				delta["tool_calls"] = calls
			}
			if message.ReasoningContent != "" {
				delta["reasoning_content"] = message.ReasoningContent
			}
			if message.Refusal != nil {
				delta["refusal"] = *message.Refusal
			}
			if len(message.ReasoningBlocks) > 0 {
				delta["reasoning_blocks"] = message.ReasoningBlocks
			}
			if len(delta) > 0 && !chunk(delta, nil) {
				return
			}
			if !chunk(map[string]any{}, result.Choices[0].FinishReason) {
				return
			}
			if includeUsage && result.Usage != nil {
				if !write(gin.H{"id": state.ID, "object": "chat.completion.chunk", "created": state.Created, "model": state.Model, "choices": []any{}, "usage": result.Usage}) {
					return
				}
			}
			_, _ = io.WriteString(c.Writer, "data: [DONE]\n\n")
			c.Writer.Flush()
			return
		}
		if sent == "" && time.Since(started) >= firstBudget {
			streamError("chat_first_token_timeout")
			return
		}
		if sent != "" && time.Since(lastOutput) >= 120*time.Second {
			streamError("chat_idle_timeout")
			return
		}
		select {
		case <-ctx.Done():
			if c.Request.Context().Err() == nil {
				streamError("chat_stream_timeout")
			}
			return
		case <-heartbeat.C:
			if _, err := io.WriteString(c.Writer, ": keep-alive\n\n"); err != nil {
				return
			}
			c.Writer.Flush()
		case <-ticker.C:
			state, err = svc.ReadExternalChat(ctx, p, taskID, false)
		}
	}
}
