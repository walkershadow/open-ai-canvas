package model

import (
	"reflect"
	"testing"
)

func TestPerSecondResolutionOrder(t *testing.T) {
	values := []string{"1080p", "4k", "480p", "720p", "2K", "2160p", "8K", "custom"}
	tiers := []ChannelModelPriceTier{{ID: "fixed", BillingMode: "fixed_request", Resolution: "1080p"}}
	for _, v := range values {
		tiers = append(tiers, ChannelModelPriceTier{ID: v, BillingMode: "per_second", Resolution: v})
	}
	SortPerSecondPriceTiers(tiers)
	got := []string{}
	for _, tier := range tiers {
		got = append(got, tier.ID)
	}
	want := []string{"fixed", "480p", "720p", "1080p", "2K", "4k", "2160p", "8K", "custom"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("%v", got)
	}
}
