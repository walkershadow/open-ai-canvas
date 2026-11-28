package main

import (
	"github.com/gin-gonic/gin"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
)

func TestExternalImageRecoveryHeadersCORS(t *testing.T) {
	t.Setenv("CANVAS_CORS_ORIGINS", "https://client.example.com")
	middleware, err := cors()
	if err != nil {
		t.Fatal(err)
	}
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(middleware)
	req := httptest.NewRequest("OPTIONS", "/v1/images/generations", nil)
	req.Header.Set("Origin", "https://client.example.com")
	req.Header.Set("Access-Control-Request-Method", "POST")
	req.Header.Set("Access-Control-Request-Headers", "Authorization,Content-Type,Idempotency-Key")
	out := httptest.NewRecorder()
	router.ServeHTTP(out, req)
	if out.Code != 204 {
		t.Fatalf("preflight %d", out.Code)
	}
	for _, name := range []string{"Authorization", "Idempotency-Key"} {
		if !slices.Contains(strings.Split(out.Header().Get("Access-Control-Allow-Headers"), ", "), name) {
			t.Fatalf("missing allowed %s", name)
		}
	}
	for _, name := range []string{"X-Request-ID", "X-Task-ID"} {
		if !strings.Contains(out.Header().Get("Access-Control-Expose-Headers"), name) {
			t.Fatalf("missing exposed %s", name)
		}
	}
}
