package model

import (
	"math"
	"sort"
	"strconv"
	"strings"
)

// VideoResolutionRank compares display tiers without rewriting provider values.
func VideoResolutionRank(value string) int {
	value = strings.ToLower(strings.TrimSpace(value))
	switch value {
	case "2k":
		return 1440
	case "4k":
		return 2160
	case "8k":
		return 4320
	}
	n, err := strconv.Atoi(strings.TrimSuffix(value, "p"))
	if err == nil && n > 0 {
		return n
	}
	return math.MaxInt
}

func SortPerSecondPriceTiers(tiers []ChannelModelPriceTier) {
	var slots []int
	var ordered []ChannelModelPriceTier
	for i, tier := range tiers {
		if tier.BillingMode == "per_second" {
			slots = append(slots, i)
			ordered = append(ordered, tier)
		}
	}
	rank := func(t ChannelModelPriceTier) int {
		for _, key := range []string{"vquality", "resolution"} {
			if v := t.Selector[key]; v != "" && v != "*" {
				return VideoResolutionRank(v)
			}
		}
		return VideoResolutionRank(t.Resolution)
	}
	sort.SliceStable(ordered, func(i, j int) bool { return rank(ordered[i]) < rank(ordered[j]) })
	for i, slot := range slots {
		tiers[slot] = ordered[i]
	}
}
