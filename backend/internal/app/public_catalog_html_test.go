package app

import (
	"strings"
	"testing"
	"time"
	"yingce/backend/internal/model"
)

func TestPublicPriceHTMLSeparatesUnitsAndEscapesCatalog(t *testing.T) {
	c := &ModelCatalogResponse{Channels: []PublicChannelCatalog{{Models: []PublicChannelModel{
		{ModelKey: "video-a", DisplayName: "Family <script>bad</script>", Capability: "video", Available: true, PriceTiers: []PublicChannelModelPriceTier{{BillingMode: "per_second", UnitPriceMicrocredits: 2_000_000, Resolution: "480p"}, {BillingMode: "fixed_request", UnitPriceMicrocredits: 30_000_000, VideoSeconds: 10}}},
		{ModelKey: "video-b", DisplayName: "Family <script>bad</script>", Capability: "video", Available: true, PriceTiers: []PublicChannelModelPriceTier{{BillingMode: "per_second", UnitPriceMicrocredits: 1_500_000}, {BillingMode: "fixed_request", UnitPriceMicrocredits: 25_000_000}}},
		{ModelKey: "hidden", Available: false, PriceTiers: []PublicChannelModelPriceTier{{BillingMode: "fixed_request", UnitPriceMicrocredits: 1}}},
	}}}}
	html, err := renderPublicModelCatalog(c, false, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"From 1.5 credits / generated second", "From 25 credits / request", "&lt;script&gt;", "/pricing#family-"} {
		if !strings.Contains(html, want) {
			t.Fatal("missing", want)
		}
	}
	if strings.Contains(html, "<script>") || strings.Contains(html, "hidden") || strings.Contains(html, "From 30") {
		t.Fatal("unsafe or wrong minimum", html)
	}
	details, err := renderPublicModelCatalog(c, true, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"video-a", "video-b", "480p", "10 seconds", "30 credits / request", "2 credits / generated second"} {
		if !strings.Contains(details, want) {
			t.Fatal("missing detail", want)
		}
	}
}

func TestPublicPriceHTMLPreservesUsageAndReferenceUnits(t *testing.T) {
	token := PublicChannelModelPriceTier{BillingMode: "token", InputTokenPriceMicrocredits: 3_000_000, OutputTokenPriceMicrocredits: 8_000_000}
	if got := publicTierPrice(token, false, false); !strings.Contains(got, "input 3 / output 8") || !strings.Contains(got, "million tokens") {
		t.Fatal(got)
	}
	image := PublicChannelModelPriceTier{BillingMode: "image_usage", ImagePricing: &model.ImagePricing{InputPriceMicrocredits: 500_000, FreeInputImages: 1, OutputTiers: []model.ImagePriceTier{{MaxPixels: 1000000, UnitPriceMicrocredits: 2_000_000}}}}
	if got := publicTierPrice(image, false, false); !strings.Contains(got, "1000000 pixels — 2 credits / image") || !strings.Contains(got, "0.5 credits / image") {
		t.Fatal(got)
	}
	video := PublicChannelModelPriceTier{BillingMode: "per_second", UnitPriceMicrocredits: 1_000_000, ReferenceVideoUnitPriceMicrocredits: 2_000_000}
	if got := publicTierPrice(video, true, false); !strings.Contains(got, "2 credits / billable second (includes reference-video duration)") {
		t.Fatal(got)
	}
	if got := publicTierPrice(video, true, true); !strings.Contains(got, "Without reference video: 1 credits / generated second") || !strings.Contains(got, "With reference video: 2 credits / generated second") || strings.Contains(got, "includes reference") {
		t.Fatal(got)
	}
	html, err := renderPublicModelCatalog(&ModelCatalogResponse{}, true, time.Now())
	if err != nil || !strings.Contains(html, "No public models") {
		t.Fatal(html, err)
	}
}
