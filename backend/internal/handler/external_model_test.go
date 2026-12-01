package handler

import (
	"encoding/json"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"yingce/backend/internal/kernel"
)

func TestExternalProductModelAmbiguityError(t *testing.T) {
	err := kernel.BadAuthRequest("Use an API ID")
	err.Reason = kernel.ReasonAmbiguousModel
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	failExternal(c, err)
	var body struct {
		Error struct {
			Code string `json:"code"`
		} `json:"error"`
	}
	if e := json.Unmarshal(w.Body.Bytes(), &body); e != nil || w.Code != 400 || body.Error.Code != "ambiguous_model" {
		t.Fatalf("REST ambiguity: %d %s %v", w.Code, w.Body.String(), e)
	}
	result := externalMCPResult(nil, err)
	data := result.StructuredContent.(map[string]any)["error"].(map[string]any)
	if !result.IsError || data["code"] != "ambiguous_model" || data["status"] != 400 {
		t.Fatalf("MCP ambiguity: %+v", result)
	}
}
