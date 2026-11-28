package app

import (
	"context"
	"encoding/json"
	"yingce/backend/internal/model"
)

// All media adapters share the prepared-task storage boundary and atomic
// request/task/reservation write. Reference imports finish before taking the lock.
func (s *Service) submitExternalGeneration(ctx context.Context, p *ExternalAPIPrincipal, operation string, idem *string, effective ExternalEffectiveInput, prepare func() (CreateTaskRequest, error)) (*ExternalRequestStatus, error) {
	locked := false
	defer func() {
		if locked {
			s.storageMu.Unlock()
		}
	}()
	source := "api"
	if ctx.Value(externalMCPSourceKey{}) == true {
		source = "mcp"
	}
	result, _, err := s.SubmitExternalTask(ctx, p, operation, idem, effective, source, func() (*model.Task, *model.BillingOrder, int, error) {
		if err := ctx.Err(); err != nil {
			return nil, nil, 0, err
		}
		req, err := prepare()
		if err != nil {
			return nil, nil, 0, err
		}
		s.storageMu.Lock()
		locked = true
		prepared := &creationTaskPreparation{}
		req.creationPrepare = prepared
		req.callerHoldsStorageMu = true
		task, err := s.CreateTask(p.UserID, req)
		if err != nil {
			return nil, nil, 0, err
		}
		var resolved map[string]any
		if err = json.Unmarshal([]byte(task.InputJSON), &resolved); err != nil {
			return nil, nil, 0, err
		}
		if err = s.protectTaskSecrets(resolved); err != nil {
			return nil, nil, 0, err
		}
		encoded, err := json.Marshal(resolved)
		if err != nil {
			return nil, nil, 0, err
		}
		task.InputJSON = string(encoded)
		if prepared.Order != nil {
			task.BillingOrderID = prepared.Order.ID
		}
		policy, err := s.RuntimePolicy()
		if err != nil {
			return nil, nil, 0, err
		}
		usage, err := s.repo.UserStorageUsage(p.UserID)
		if err != nil {
			return nil, nil, 0, err
		}
		if err = validateTaskStorageQuotaWithPolicy(usage, int64(len(task.Prompt)+len(task.InputJSON)), policy.Resource); err != nil {
			return nil, nil, 0, err
		}
		return task, prepared.Order, policy.Task.ActiveTaskLimit, nil
	})
	return result, err
}
