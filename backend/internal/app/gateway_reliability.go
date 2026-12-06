package app

import (
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// GatewayReliability is a separate upstream signal, never a replacement for
// PublicModelAvailability or an input to pricing/admission.
type GatewayReliability struct {
	Source                 string   `json:"source"`
	Status                 string   `json:"status"`
	Message                string   `json:"message"`
	Aggregation            string   `json:"aggregation"`
	BucketSeconds          int64    `json:"bucket_seconds"`
	RepairedAt             int64    `json:"repaired_at"`
	WindowStart            int64    `json:"window_start"`
	WindowEnd              int64    `json:"window_end"`
	Requests               int64    `json:"requests"`
	Successes              int64    `json:"successes"`
	Failures               int64    `json:"failures"`
	Pending                int64    `json:"pending"`
	ExcludedBalance        int64    `json:"excluded_upstream_balance"`
	SuccessUnits           int64    `json:"success_units"`
	FailedUnits            int64    `json:"failed_units"`
	PendingUnits           int64    `json:"pending_units"`
	SuccessRate            *float64 `json:"success_rate"`
	AverageDurationSeconds *float64 `json:"average_duration_seconds"`
	DurationSamples        int64    `json:"duration_samples"`
}

func usesNewAPIGateway(baseURL string) bool {
	u, err := url.Parse(baseURL)
	return err == nil && u.User == nil && u.Scheme == "https" && strings.EqualFold(u.Host, "api.ohmybb.site") && (u.Path == "" || u.Path == "/" || strings.TrimRight(u.Path, "/") == "/v1") && u.RawQuery == "" && u.Fragment == ""
}

func normalizeGatewayReliability(row GatewayReliability) GatewayReliability {
	if row.Source != "newapi_gateway" || row.Aggregation != "ten_minute_any_success" || row.BucketSeconds != 600 {
		return GatewayReliability{Source: "newapi_gateway", Status: "unavailable", Message: "网关统计暂不可用"}
	}
	// A repair invalidates old rates even if a stale producer supplies them.
	if row.Status != "observed" || row.SuccessUnits+row.FailedUnits == 0 {
		row.SuccessRate, row.AverageDurationSeconds = nil, nil
	}
	if row.Status == "repaired_waiting" {
		row.Message = "渠道已修复，等待新任务"
		if row.Requests > row.ExcludedBalance {
			row.Message = "渠道已修复，等待新任务结果"
		}
	}
	if row.SuccessRate != nil && (*row.SuccessRate < 0 || *row.SuccessRate > 100) {
		row.SuccessRate = nil
	}
	if row.AverageDurationSeconds != nil && *row.AverageDurationSeconds < 0 {
		row.AverageDurationSeconds = nil
	}
	return row
}

func decodeGatewayReliability(body io.Reader) map[string]GatewayReliability {
	var envelope struct {
		Success bool                          `json:"success"`
		Status  string                        `json:"gateway_reliability_status"`
		Rows    map[string]GatewayReliability `json:"gateway_reliability"`
	}
	data, err := io.ReadAll(io.LimitReader(body, 4*1024*1024+1))
	if err != nil || len(data) > 4*1024*1024 || json.Unmarshal(data, &envelope) != nil || !envelope.Success || envelope.Status != "available" {
		return nil
	}
	for key, row := range envelope.Rows {
		envelope.Rows[key] = normalizeGatewayReliability(row)
	}
	return envelope.Rows
}

func (s *Service) newAPIGatewayReliability() map[string]GatewayReliability {
	s.gatewayReliabilityMu.Lock()
	defer s.gatewayReliabilityMu.Unlock()
	if time.Now().Before(s.gatewayReliabilityUntil) {
		return s.gatewayReliabilityCache
	}
	// Public fixed endpoint only: no upstream credentials, cookies or channel headers.
	// Fail closed rather than displaying a cached pre-repair success rate.
	s.gatewayReliabilityCache = nil
	response, err := OutboundHTTPClient(3 * time.Second).Get("https://api.ohmybb.site/api/pricing")
	if err == nil {
		defer response.Body.Close()
		if response.StatusCode == http.StatusOK {
			s.gatewayReliabilityCache = decodeGatewayReliability(response.Body)
		}
	}
	s.gatewayReliabilityUntil = time.Now().Add(30 * time.Second)
	return s.gatewayReliabilityCache
}
