package main

import (
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestExternalMCPProtocolHeaderCORS(t *testing.T) {
	t.Setenv("CANVAS_CORS_ORIGINS", "https://client.example.com")
	middleware, err := cors()
	if err != nil {
		t.Fatal(err)
	}
	router := gin.New()
	router.Use(middleware)
	req := httptest.NewRequest("OPTIONS", "/mcp", nil)
	req.Header.Set("Origin", "https://client.example.com")
	req.Header.Set("Access-Control-Request-Method", "POST")
	req.Header.Set("Access-Control-Request-Headers", "Authorization,Content-Type,MCP-Protocol-Version")
	out := httptest.NewRecorder()
	router.ServeHTTP(out, req)
	if out.Code != 204 || !strings.Contains(out.Header().Get("Access-Control-Allow-Headers"), "MCP-Protocol-Version") {
		t.Fatalf("MCP preflight: %d %v", out.Code, out.Header())
	}
}
