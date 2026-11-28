package externalapi

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"yingce/backend/internal/kernel"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

const NormalizationVersion = 1

// EffectiveInput is server-owned: protocol adapters must resolve defaults and
// filter Parameters to the supported model fields before calling Submit.
// Credentials, channel routes and unknown client fields are not effective input.
type EffectiveInput struct {
	Model      string           `json:"model"`
	Prompt     string           `json:"prompt"`
	Parameters map[string]any   `json:"parameters,omitempty"`
	References []InputReference `json:"references,omitempty"`
}
type InputReference struct {
	URL    string `json:"url,omitempty"`
	SHA256 string `json:"sha256,omitempty"`
}

func Fingerprint(input EffectiveInput) (string, error) {
	if strings.TrimSpace(input.Model) == "" {
		return "", kernel.BadAuthRequest("model is required")
	}
	for _, ref := range input.References {
		if (ref.URL == "") == (ref.SHA256 == "") {
			return "", kernel.BadAuthRequest("reference requires URL or content SHA-256")
		}
		if ref.SHA256 != "" {
			b, err := hex.DecodeString(ref.SHA256)
			if err != nil || len(b) != 32 || ref.SHA256 != strings.ToLower(ref.SHA256) {
				return "", kernel.BadAuthRequest("invalid content SHA-256")
			}
		}
	}
	// encoding/json sorts object keys, preserves array order and rejects NaN.
	encoded, err := json.Marshal(input)
	if err != nil {
		return "", kernel.BadAuthRequest("invalid effective input")
	}
	sum := sha256.Sum256(encoded)
	return hex.EncodeToString(sum[:]), nil
}

func ValidateIdempotencyKey(key *string, required bool) error {
	if key == nil {
		if required {
			return kernel.BadAuthRequest("Idempotency-Key is required")
		}
		return nil
	}
	if len(*key) < 1 || len(*key) > 128 || strings.IndexFunc(*key, func(c rune) bool { return c < 0x21 || c > 0x7e }) >= 0 {
		return kernel.BadAuthRequest("invalid Idempotency-Key")
	}
	return nil
}

func OperationScope(operation string, write bool) (string, error) {
	switch operation {
	case "video.create", "image.create", "image.edit", "text.create":
		if write {
			return "tasks:write", nil
		}
		return "tasks:read", nil
	default:
		return "", kernel.BadAuthRequest("unsupported operation")
	}
}

// RequireScope revalidates key ownership and permission before resource access
// or import, including calls from adapters outside HTTP middleware.
func (s *Service) RequireScope(p *Principal, scope string) error {
	if p == nil || p.UserID == "" || p.APIKeyID == "" {
		return kernel.Unauthorized("invalid API key")
	}
	key, err := s.repo.ExternalAPIKeyForUser(p.UserID, p.APIKeyID)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return kernel.Unauthorized("invalid API key")
	}
	if err != nil {
		return err
	}
	if key.RevokedAt != nil || (key.ExpiresAt != nil && !key.ExpiresAt.After(time.Now())) {
		return kernel.Unauthorized("invalid API key")
	}
	if err := s.activeUser(p.UserID); err != nil {
		return err
	}
	if !slices.Contains(key.Scopes, scope) {
		return kernel.Forbidden("API key lacks required scope")
	}
	return nil
}

type RequestStatus struct {
	RequestID string           `json:"request_id"`
	TaskID    string           `json:"task_id"`
	Status    model.TaskStatus `json:"status"`
	ResultURL string           `json:"result_url,omitempty"`
	ErrorCode string           `json:"error_code,omitempty"`
}

func (s *Service) status(receipt *model.ExternalRequest) (*RequestStatus, error) {
	task, err := s.repo.TaskForUser(receipt.UserID, receipt.TaskID)
	if err != nil {
		return nil, err
	}
	code := ""
	if task.Status == model.TaskStatusFailed {
		code = "generation_failed"
	}
	if task.Status == model.TaskStatusCancelled {
		code = "generation_cancelled"
	}
	return &RequestStatus{RequestID: receipt.ID, TaskID: task.ID, Status: task.Status, ErrorCode: code}, nil
}

// PrepareTask must perform existing model, resource, admission and pricing
// validation without inserting a task or contacting a generation provider.
type PrepareTask func() (*model.Task, *model.BillingOrder, int, error)

// Submit is shared by future HTTP/MCP adapters. The callback is not invoked on
// replay; acceptance persists the receipt, task, reservation and audit together.
func (s *Service) Submit(p *Principal, operation string, idem *string, input EffectiveInput, source string, prepare PrepareTask) (*RequestStatus, bool, error) {
	scope, err := OperationScope(operation, true)
	if err != nil {
		return nil, false, err
	}
	if err := s.RequireScope(p, scope); err != nil {
		return nil, false, err
	}
	if err := ValidateIdempotencyKey(idem, false); err != nil {
		return nil, false, err
	}
	if source != "api" && source != "mcp" {
		return nil, false, kernel.BadAuthRequest("invalid request source")
	}
	hash, err := Fingerprint(input)
	if err != nil {
		return nil, false, err
	}
	if idem != nil {
		receipt, err := s.repo.ExternalRequestForKey(p.UserID, p.APIKeyID, operation, *idem)
		if err == nil {
			if receipt.NormalizedHash != hash || receipt.NormalizationVersion != NormalizationVersion {
				return nil, false, s.conflict(receipt)
			}
			if err := s.repo.AppendExternalRequestAudit(receipt, "replayed", ""); err != nil {
				return nil, false, err
			}
			result, err := s.status(receipt)
			return result, false, err
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, false, err
		}
	}
	if prepare == nil {
		return nil, false, kernel.NewAppError(500, "task preparation unavailable")
	}
	task, order, limit, err := prepare()
	if err != nil {
		return nil, false, err
	}
	receipt := &model.ExternalRequest{ID: uuid.NewString(), UserID: p.UserID, APIKeyID: p.APIKeyID, Operation: operation, IdempotencyKey: idem, NormalizedHash: hash, NormalizationVersion: NormalizationVersion, Source: source}
	saved, created, err := s.repo.CreateExternalTask(receipt, task, order, limit)
	if errors.Is(err, repository.ErrInsufficientCredits) {
		return nil, false, kernel.NewAppError(429, "insufficient credits")
	}
	if errors.Is(err, repository.ErrActiveTaskLimit) {
		return nil, false, kernel.NewAppError(429, "active task limit reached")
	}
	if errors.Is(err, repository.ErrExternalRequestConflict) {
		original, lookupErr := s.repo.ExternalRequestForKey(p.UserID, p.APIKeyID, operation, *idem)
		if lookupErr != nil {
			return nil, false, lookupErr
		}
		return nil, false, s.conflict(original)
	}
	if err != nil {
		return nil, false, err
	}
	result, err := s.status(saved)
	return result, created, err
}

func (s *Service) conflict(receipt *model.ExternalRequest) error {
	if err := s.repo.AppendExternalRequestAudit(receipt, "conflict", "idempotency_conflict"); err != nil {
		return err
	}
	return kernel.NewAppError(409, "idempotency key already used with different effective input")
}

func (s *Service) Recover(p *Principal, operation, idem string) (*RequestStatus, error) {
	scope, err := OperationScope(operation, false)
	if err != nil {
		return nil, err
	}
	if err := s.RequireScope(p, scope); err != nil {
		return nil, err
	}
	if err := ValidateIdempotencyKey(&idem, true); err != nil {
		return nil, err
	}
	receipt, err := s.repo.ExternalRequestForKey(p.UserID, p.APIKeyID, operation, idem)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, kernel.NotFound("request not found")
	}
	if err != nil {
		return nil, err
	}
	result, err := s.status(receipt)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, kernel.NotFound("task no longer available")
	}
	if err != nil {
		return nil, err
	}
	if err := s.repo.AppendExternalRequestAudit(receipt, "recovered", ""); err != nil {
		return nil, err
	}
	return result, nil
}
