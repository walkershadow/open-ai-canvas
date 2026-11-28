package balancemigration

import (
	"encoding/json"
	"math"
	"os"
	"strconv"
	"testing"
	"yingce/backend/internal/model"
)

func TestBalanceMigrationSharedContractVector(t *testing.T) {
	raw, err := os.ReadFile("testdata/contract-v1.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		Secret     string
		Snapshot   model.BalanceMigrationSnapshot
		Canonical  string `json:"canonical_snapshot"`
		Hash       string `json:"snapshot_hash"`
		Signatures []struct {
			Purpose, Method, Path, Body, Sender, Receiver, Signature, Timestamp, Nonce string
			KeyID                                                                      string `json:"key_id"`
		}
	}
	if err := json.Unmarshal(raw, &fixture); err != nil {
		t.Fatal(err)
	}
	canonical, hash, amount, err := Snapshot(fixture.Snapshot)
	if err != nil || canonical != fixture.Canonical || hash != fixture.Hash || amount != 100000200 {
		t.Fatalf("snapshot vector mismatch: %q %s %d %v", canonical, hash, amount, err)
	}
	for _, v := range fixture.Signatures {
		if got := Sign(fixture.Secret, v.Purpose, v.Method, v.Path, v.Timestamp, v.Nonce, v.KeyID, v.Sender, v.Receiver, []byte(v.Body)); got != v.Signature {
			t.Fatalf("%s %s: got %s want %s", v.Purpose, v.Method, got, v.Signature)
		}
	}
	for _, currency := range []string{"CNY", "usd", ""} {
		snapshot := fixture.Snapshot
		snapshot.Currency = currency
		if _, _, _, err := Snapshot(snapshot); err == nil {
			t.Fatalf("accepted currency %q", currency)
		}
	}
}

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
