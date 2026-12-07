package app

import (
	"encoding/json"
	"math"
	"testing"

	"yingce/backend/internal/model"
)

func TestDurationCreditAmountExactArithmetic(t *testing.T) {
	for _, tc := range []struct{ price, millis, multiplier, want int64 }{
		{17_000_000, 12_200, 10_000, 207_400_000},
		{24_500_000, 5_001, 10_000, 122_524_500},
		{1, 1, 5000, 1},
		{0, 1, 10000, 0},
		{math.MaxInt64, 1000, 10000, math.MaxInt64},
	} {
		got, err := durationCreditAmount(tc.price, tc.millis, tc.multiplier)
		if err != nil || got != tc.want {
			t.Fatalf("%+v: %d %v", tc, got, err)
		}
	}
	for _, tc := range [][3]int64{{-1, 1, 1}, {1, 0, 1}, {1, 1, 0}, {math.MaxInt64, 1001, 10000}} {
		if _, err := durationCreditAmount(tc[0], tc[1], tc[2]); err == nil {
			t.Fatalf("accepted invalid %v", tc)
		}
	}
}

func TestExactReferenceDurationQuoteReservationAndSettlement(t *testing.T) {
	svc, db, channel, item, profile := newVideoTokenQuoteFixture(t)
	profile.Video.References.BillingPrecision = "millisecond"
	encoded, _ := json.Marshal(profile)
	if err := db.Model(&model.ChannelModel{}).Where("id = ?", item.ID).Updates(map[string]any{"reference_video_billing": true, "capability_config_json": string(encoded)}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&model.ChannelModelPriceTier{}).Where("channel_model_id = ?", item.ID).Updates(map[string]any{"billing_mode": "per_second", "unit_price_microcredits": 100_000, "output_token_price_microcredits": 0, "reference_video_unit_price_microcredits": 100_000}).Error; err != nil {
		t.Fatal(err)
	}
	intent := ModelRequestIntent{Capability: "video", Inputs: map[string]int{"video": 1}, ReferenceVideoDurationsMs: []int64{7200}, Options: map[string]any{"vquality": "720p", "size": "16:9", "videoSeconds": 5, "videoGenerateAudio": true}}
	quote, err := svc.QuoteChannelModel("quote-user", ChannelModelQuoteRequest{ChannelID: channel.ID, ModelKey: item.ModelKey, Intent: intent})
	if err != nil {
		t.Fatal(err)
	}
	if quote.AmountMicrocredits != 1_220_000 || quote.BilledDurationMillis != 12200 || quote.ReferenceVideo.BilledSeconds != 7.2 || quote.ReferenceVideo.GeneratedSeconds != 5 {
		t.Fatalf("quote: %#v / %#v", quote, quote.ReferenceVideo)
	}
	order, err := perSecondReferenceOrder(t, svc, channel, item, func() (int64, error) { return 7200, nil })
	if err != nil {
		t.Fatal(err)
	}
	if order.AmountMicrocredits != quote.AmountMicrocredits || order.BilledDurationMillis != 12200 {
		t.Fatalf("reservation: %#v", order)
	}
	if err := svc.repo.ReserveBillingOrder(order); err != nil {
		t.Fatal(err)
	}
	if err := svc.repo.SettleBillingOrder(order.ID, "provider-request"); err != nil {
		t.Fatal(err)
	}
	saved, err := svc.repo.BillingOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	if saved.Status != model.BillingStatusSettled || saved.AmountMicrocredits != 1_220_000 || saved.BilledDurationMillis != 12200 {
		t.Fatalf("settlement: %#v", saved)
	}
}

func TestReferenceTariffBillsOnlyOutputAndPreservesOldSnapshot(t *testing.T) {
	svc, db, channel, item, profile := newVideoTokenQuoteFixture(t)
	profile.Video.References.BillingPrecision = "millisecond"
	encoded, _ := json.Marshal(profile)
	if err := db.Model(&model.ChannelModel{}).Where("id = ?", item.ID).Updates(map[string]any{"reference_video_billing": true, "capability_config_json": string(encoded)}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&model.ChannelModelPriceTier{}).Where("channel_model_id = ?", item.ID).Updates(map[string]any{"billing_mode": "per_second", "unit_price_microcredits": 17_000_000, "output_token_price_microcredits": 0, "reference_video_unit_price_microcredits": 17_000_000}).Error; err != nil {
		t.Fatal(err)
	}
	old, err := perSecondReferenceOrder(t, svc, channel, item, func() (int64, error) { return 1250, nil })
	if err != nil {
		t.Fatal(err)
	}
	if old.AmountMicrocredits != 106_250_000 {
		t.Fatalf("old amount: %d", old.AmountMicrocredits)
	}
	if err := db.Model(&model.CreditAccount{}).Where("user_id = ?", "quote-user").Update("available_microcredits", 1_000_000_000).Error; err != nil {
		t.Fatal(err)
	}
	if err := svc.repo.ReserveBillingOrder(old); err != nil {
		t.Fatal(err)
	}
	profile.Video.References.BillingMode = "output_seconds_by_reference"
	profile.Video.References.LimitTotalDurationToOutput = true
	encoded, _ = json.Marshal(profile)
	if err := db.Model(&model.ChannelModel{}).Where("id = ?", item.ID).Update("capability_config_json", string(encoded)).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&model.ChannelModelPriceTier{}).Where("channel_model_id = ?", item.ID).Update("reference_video_unit_price_microcredits", 34_000_000).Error; err != nil {
		t.Fatal(err)
	}
	for _, millis := range []int64{0, 1250, 2001} {
		intent := ModelRequestIntent{Capability: "video", Options: map[string]any{"vquality": "720p", "size": "16:9", "videoSeconds": 5, "videoGenerateAudio": true}}
		want := int64(85_000_000)
		if millis > 0 {
			intent.Inputs = map[string]int{"video": 1}
			intent.ReferenceVideoDurationsMs = []int64{millis}
			want = 170_000_000
		}
		q, err := svc.QuoteChannelModel("quote-user", ChannelModelQuoteRequest{ChannelID: channel.ID, ModelKey: item.ModelKey, Intent: intent})
		if err != nil {
			t.Fatal(err)
		}
		if q.AmountMicrocredits != want || q.Quantity != 5 || q.BilledDurationMillis != 5000 || q.Estimated {
			t.Fatalf("quote: %+v", q)
		}
		if millis > 0 && (q.ReferenceVideo.BilledSeconds != 0 || q.ReferenceVideo.GeneratedSeconds != 5 || q.ReferenceVideo.BillingMode != "output_seconds_by_reference") {
			t.Fatalf("detail: %+v", q.ReferenceVideo)
		}
	}
	order, err := perSecondReferenceOrder(t, svc, channel, item, func() (int64, error) { return 2001, nil })
	if err != nil {
		t.Fatal(err)
	}
	if order.AmountMicrocredits != 170_000_000 || order.Quantity != 5 || order.BilledDurationMillis != 5000 || order.ReferenceVideoMillis != 2001 || order.ReferenceVideoBillingMode != "output_seconds_by_reference" {
		t.Fatalf("new order: %+v", order)
	}
	order.IdempotencyKey, order.TaskID = "revision-2", "task-revision-2"
	if err := svc.repo.ReserveBillingOrder(order); err != nil {
		t.Fatal(err)
	}
	if err := svc.repo.SettleBillingOrder(order.ID, "new-provider"); err != nil {
		t.Fatal(err)
	}
	current, err := svc.repo.BillingOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	if current.AmountMicrocredits != 170_000_000 || current.ReferenceVideoBillingMode != "output_seconds_by_reference" || current.Status != model.BillingStatusSettled {
		t.Fatalf("new settlement: %+v", current)
	}
	if err := svc.repo.SettleBillingOrder(old.ID, "legacy-provider"); err != nil {
		t.Fatal(err)
	}
	saved, err := svc.repo.BillingOrder(old.ID)
	if err != nil {
		t.Fatal(err)
	}
	if saved.AmountMicrocredits != 106_250_000 || saved.BilledDurationMillis != 6250 || saved.ReferenceVideoBillingMode != "" {
		t.Fatalf("old snapshot changed: %+v", saved)
	}
}
