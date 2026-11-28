package balancemigration

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math"
	"strconv"
	"strings"

	"yingce/backend/internal/model"
)

func ConvertQuota(raw string) (int64, error) {
	quota, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || quota <= 0 || strconv.FormatInt(quota, 10) != raw || quota > math.MaxInt64/200 {
		return 0, errors.New("invalid USD paid quota")
	}
	return quota * 200, nil
}

func Snapshot(s model.BalanceMigrationSnapshot) (string, string, int64, error) {
	amount, err := ConvertQuota(s.PaidQuota)
	if err != nil {
		return "", "", 0, err
	}
	if s.ContractVersion != "1" || s.Currency != "USD" || s.QuotaToMicrocredits != "200" || s.TargetMicrocredits != strconv.FormatInt(amount, 10) || s.SourceRevision == "" || s.SourceReceipt == "" || s.BindingID == "" {
		return "", "", 0, errors.New("invalid migration snapshot")
	}
	raw, err := json.Marshal(s)
	if err != nil {
		return "", "", 0, err
	}
	return string(raw), Digest(raw), amount, nil
}

func Digest(raw []byte) string { sum := sha256.Sum256(raw); return hex.EncodeToString(sum[:]) }

// Separate request/response purpose prevents reflecting a request as a response.
func Sign(secret, purpose, method, path, timestamp, nonce, keyID, sender, receiver string, body []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(strings.Join([]string{"1", purpose, method, path, timestamp, nonce, keyID, sender, receiver, Digest(body)}, "\n")))
	return hex.EncodeToString(mac.Sum(nil))
}
