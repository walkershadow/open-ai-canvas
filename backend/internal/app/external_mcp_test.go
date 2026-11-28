package app

import (
	"context"
	"encoding/json"
	"testing"

	"yingce/backend/internal/model"
)

func TestExternalMCPSharedGenerationIdempotencyAndOwnership(t *testing.T) {
	t.Setenv("REDIS_URL", "")
	base, db, p := externalImageFixture(t)
	s := New(base.repo, base.dataDir)
	t.Cleanup(func() { _ = s.Close() })
	profile := DefaultModelCapabilityConfigForModel(string(model.ChannelInterfaceVolcengineArkVideo), "seedance-test")
	for _, row := range []any{
		&model.ChannelModel{ID: "video-cm", ChannelID: "channel", ModelKey: "seedance-test", Capability: "video", Protocol: model.ChannelInterfaceVolcengineArkVideo, CapabilityConfigJSON: mustEncodeModelCapabilityConfig(t, profile), BillingMode: "per_second", PriceConfigured: true, Enabled: true},
		&model.ChannelModelPriceTier{ID: "video-tier", ChannelModelID: "video-cm", SelectorKey: "{}", SelectorJSON: "{}", BillingMode: "per_second", UnitPriceMicrocredits: 1, PriceConfigured: true, Enabled: true},
	} {
		if err := db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	ctx := context.Background()
	for _, tc := range []struct{ name, operation, request string }{
		{"generate_text", "text.create", `{"model":"cm","messages":[{"role":"user","content":"hello"}],"unknown":"ignored"}`},
		{"generate_image", "image.create", `{"model":"image-cm","prompt":"hello"}`},
		{"generate_video", "video.create", `{"model":"video-cm","prompt":"hello","seconds":6}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			args := json.RawMessage(`{"idempotency_key":"` + tc.name + `","request":` + tc.request + `}`)
			if _, err := s.CallExternalMCP(ctx, p, tc.name, args); err != nil {
				t.Fatal(err)
			}
			receipt, err := s.repo.ExternalRequestForKey(p.UserID, p.APIKeyID, tc.operation, tc.name)
			if err != nil {
				t.Fatal(err)
			}
			if receipt.Source != "mcp" {
				t.Fatalf("source %s", receipt.Source)
			}
			if _, err = s.CallExternalMCP(ctx, p, tc.name, args); err != nil {
				t.Fatal(err)
			}
			idem := tc.name
			switch tc.operation {
			case "text.create":
				_, _, _, err = s.CreateExternalChat(ctx, p, &idem, chatRequest(tc.request))
			case "image.create":
				_, _, err = s.CreateExternalImage(ctx, p, &idem, imageRequest(tc.request))
			case "video.create":
				_, err = s.CreateExternalVideo(ctx, p, &idem, externalVideoTestRequest(tc.request))
			}
			if err != nil {
				t.Fatal(err)
			}
			for _, tool := range []string{"get_task", "get_result"} {
				if _, err = s.CallExternalMCP(ctx, p, tool, json.RawMessage(`{"task_id":"`+receipt.TaskID+`"}`)); err != nil {
					t.Fatal(err)
				}
			}
			if _, err = s.CallExternalMCP(ctx, p, "recover_request", json.RawMessage(`{"operation":"`+tc.operation+`","idempotency_key":"`+idem+`"}`)); err != nil {
				t.Fatal(err)
			}
			var tasks, orders int64
			db.Model(&model.Task{}).Where("id = ?", receipt.TaskID).Count(&tasks)
			db.Model(&model.BillingOrder{}).Where("task_id = ?", receipt.TaskID).Count(&orders)
			if tasks != 1 || orders != 1 {
				t.Fatalf("tasks/orders %d/%d", tasks, orders)
			}
			other, err := s.CreateExternalAPIKey(ctx, "user", CreateExternalAPIKeyRequest{Name: "other", Scopes: []string{"tasks:read"}})
			if err != nil {
				t.Fatal(err)
			}
			otherP, err := s.AuthorizeExternalAPI(ctx, "Bearer "+other.Secret, "tasks:read")
			if err != nil {
				t.Fatal(err)
			}
			if _, err = s.CallExternalMCP(ctx, otherP, "get_task", json.RawMessage(`{"task_id":"`+receipt.TaskID+`"}`)); err == nil {
				t.Fatal("cross-key read accepted")
			}
		})
	}
	if _, err := s.CallExternalMCP(ctx, p, "generate_text", json.RawMessage(`{"request":{"model":"cm"}}`)); err == nil {
		t.Fatal("missing idempotency accepted")
	}
	if _, err := s.CallExternalMCP(ctx, p, "get_balance", nil); err == nil {
		t.Fatal("missing balance scope accepted")
	}
	key, err := s.CreateExternalAPIKey(ctx, "user", CreateExternalAPIKeyRequest{Name: "balance", Scopes: []string{"balance:read"}})
	if err != nil {
		t.Fatal(err)
	}
	balanceP, err := s.AuthenticateExternalAPI(ctx, "Bearer "+key.Secret)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.CallExternalMCP(ctx, balanceP, "get_balance", nil); err != nil {
		t.Fatal(err)
	}
	if _, err = s.CallExternalMCP(ctx, balanceP, "generate_text", json.RawMessage(`{"idempotency_key":"unauthorized","request":{"model":"cm"}}`)); err == nil {
		t.Fatal("balance key generated")
	}
	if err = s.RevokeExternalAPIKey(ctx, "user", p.APIKeyID); err != nil {
		t.Fatal(err)
	}
	if _, err = s.CallExternalMCP(ctx, p, "recover_request", json.RawMessage(`{"operation":"text.create","idempotency_key":"generate_text"}`)); err == nil {
		t.Fatal("revoked principal reused")
	}
}
