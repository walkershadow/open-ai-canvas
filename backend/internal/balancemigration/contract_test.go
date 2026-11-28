package balancemigration

import (
	"math"
	"strconv"
	"testing"
)

func TestBalanceMigrationUSDConversion(t *testing.T) {
	for raw, want := range map[string]int64{"1": 200, "500000": 100000000, "6250000": 1250000000} {
		got, err := ConvertQuota(raw)
		if err != nil || got != want {
			t.Fatal(raw, got, err)
		}
	}
	for _, raw := range []string{"0", "-1", "1.5", "+1", "01", " 1", strconv.FormatInt(math.MaxInt64/200+1, 10)} {
		if _, err := ConvertQuota(raw); err == nil {
			t.Fatal("invalid amount", raw)
		}
	}
	base := Sign("secret", "request", "POST", "/reserve", "1", "nonce", "key", "old", "new", []byte(`{}`))
	if base == Sign("secret", "response:200", "POST", "/reserve", "1", "nonce", "key", "old", "new", []byte(`{}`)) || base == Sign("secret", "request", "POST", "/commit", "1", "nonce", "key", "old", "new", []byte(`{}`)) {
		t.Fatal("signature does not bind purpose/path")
	}
}
