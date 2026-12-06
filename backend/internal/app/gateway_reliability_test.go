package app

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestGatewayReliabilityContractAndRepair(t *testing.T) {
	rate, duration := 87.5, 123.0
	base := GatewayReliability{Source: "newapi_gateway", Status: "observed", Aggregation: "ten_minute_any_success", BucketSeconds: 600, SuccessUnits: 7, FailedUnits: 1, PendingUnits: 2, Requests: 20, Successes: 9, Failures: 8, Pending: 3, SuccessRate: &rate, AverageDurationSeconds: &duration}
	for _, status := range []string{"observed", "repaired_waiting", "no_eligible_outcomes", "unavailable"} {
		t.Run(status, func(t *testing.T) {
			row := base
			row.Status = status
			row.RepairedAt = 123
			body, _ := json.Marshal(map[string]any{"success": true, "gateway_reliability_status": "available", "gateway_reliability": map[string]GatewayReliability{"m": row}})
			got := decodeGatewayReliability(strings.NewReader(string(body)))["m"]
			if got.Requests != 20 || got.Successes != 9 || got.Failures != 8 || got.Pending != 3 || got.SuccessUnits != 7 {
				t.Fatal("raw/window counts overwritten")
			}
			if status == "observed" {
				if got.SuccessRate == nil || *got.SuccessRate != 87.5 {
					t.Fatal("window rate recomputed from requests")
				}
			} else if got.SuccessRate != nil || got.AverageDurationSeconds != nil {
				t.Fatal("stale rates exposed")
			}
			if status == "repaired_waiting" && got.Message != "渠道已修复，等待新任务结果" {
				t.Fatal("repair message missing")
			}
		})
	}
	row := base
	row.SuccessUnits = 0
	row.FailedUnits = 0
	row.RepairedAt = 123
	if got := normalizeGatewayReliability(row); got.SuccessRate != nil || got.AverageDurationSeconds != nil {
		t.Fatal("pending-only data exposed old values")
	}
	row = base
	row.Aggregation = "per_request"
	if normalizeGatewayReliability(row).Status != "unavailable" {
		t.Fatal("old contract accepted")
	}
	for _, body := range []string{`{"success":false}`, `{"success":true,"gateway_reliability_status":"unavailable"}`, `invalid`, strings.Repeat("x", 4*1024*1024+1)} {
		if decodeGatewayReliability(strings.NewReader(body)) != nil {
			t.Fatal("invalid response accepted")
		}
	}
}

func TestGatewayReliabilityScopeAndOwnStatistics(t *testing.T) {
	for _, u := range []string{"https://api.ohmybb.site/v1", "https://api.ohmybb.site/"} {
		if !usesNewAPIGateway(u) {
			t.Fatal(u)
		}
	}
	for _, u := range []string{"http://api.ohmybb.site", "https://api.ohmybb.site.evil/v1", "https://secret@api.ohmybb.site/v1", "https://127.0.0.1/v1", "https://api.ohmybb.site/v1?key=secret"} {
		if usesNewAPIGateway(u) {
			t.Fatal(u)
		}
	}
	localRate := 0.4
	channels := []PublicChannelCatalog{{ID: "c", Models: []PublicChannelModel{{ModelKey: "m", GatewayReliability: &GatewayReliability{Status: "repaired_waiting"}}}}}
	attachPublicModelAvailability(channels, map[publicModelAvailabilityKey]*PublicModelAvailability{{channelID: "c", modelKey: "m"}: {Rate24h: &localRate, DataState: PublicModelAvailabilityReady}})
	if *channels[0].Models[0].Availability.Rate24h != 0.4 || channels[0].Models[0].GatewayReliability.Status != "repaired_waiting" {
		t.Fatal("local/gateway statistics mixed")
	}
	svc := &Service{gatewayReliabilityUntil: time.Now().Add(time.Minute), gatewayReliabilityCache: map[string]GatewayReliability{"m": {Status: "repaired_waiting"}}}
	if svc.newAPIGatewayReliability()["m"].Status != "repaired_waiting" {
		t.Fatal("cached metrics missing")
	}
}
