package repository

import (
	"errors"
	"time"

	"gorm.io/gorm"
	"yingce/backend/internal/imagebilling"
	"yingce/backend/internal/model"
)

// Pricing uses the same immutable snapshots and calculators as ordinary orders.
// Only the funding movement differs; status CAS and the ledger stay shared.
func settleFundedBillingOrder(tx *gorm.DB, order model.BillingOrder, providerRequestID string, durationMs *int64) error {
	now := time.Now().UTC()
	actual := order.AmountMicrocredits
	updates := map[string]any{"status": model.BillingStatusSettled, "settled_at": now, "updated_at": now}
	uncapped := actual
	switch {
	case order.BillingMode == imagebilling.Mode:
		amount, err := imagebilling.Amount(order.ImagePricing, order.ImageUsage, order.MultiplierBasisPoints)
		if err != nil {
			return err
		}
		actual = amount
		uncapped = actual
		if actual > order.AmountMicrocredits || int64(len(order.ImageUsage.Outputs)) > order.ImageMaxOutputImages || order.ImageUsage.InputImages > order.ImageInputImages {
			return errors.New("image usage exceeds reservation")
		}
		updates["quantity"] = len(order.ImageUsage.Outputs)
	case order.BillingMode == "token" && !zeroPricedTokenOrder(order):
		usage, source, err := tokenSettlementUsage(tx, order)
		if err != nil {
			return err
		}
		amount, rule, err := tokenUsageAmount(order, usage)
		if err != nil {
			return err
		}
		actual = amount
		uncapped = actual
		if billingChargeLimitApplies(order) && actual > order.ChargeLimitMicrocredits {
			actual = order.ChargeLimitMicrocredits
		}
		updates["input_tokens"] = usage.InputTokens
		updates["output_tokens"] = usage.OutputTokens
		updates["cached_tokens"] = usage.CachedTokens
		updates["cache_write_tokens"] = usage.CacheWriteTokens
		updates["usage_available"] = source == billingUsageSourceProvider
		updates["usage_source"] = source
		updates["token_price_rule"] = rule
	case order.BillingMode == "per_second" && (order.Capability == "audio" || (order.Capability == "video" && durationMs != nil)):
		if durationMs == nil || *durationMs <= 0 {
			return errors.New("actual duration unavailable")
		}
		quantity := (*durationMs + 999) / 1000
		if order.Capability == "video" && order.ReferenceVideoBilled {
			quantity += (order.ReferenceVideoMillis + 999) / 1000
		}
		amount, err := audioBillingAmount(order.UnitPriceMicrocredits, quantity, order.MultiplierBasisPoints)
		if err != nil {
			return err
		}
		actual = amount
		uncapped = actual
		updates["quantity"] = quantity
		if order.CostBillingMode == "per_second" {
			updates["cost_quantity"] = quantity
		}
	}
	if err := validateBillingChargeLimit(order, actual); err != nil {
		return err
	}
	if actual < 0 {
		return errFundingInconsistent
	}
	if order.BillingMode == "per_second" && actual > order.AmountMicrocredits {
		var account model.CreditAccount
		if err := lockFundingAccount(tx, order); err != nil {
			return err
		}
		if err := billingAccountQuery(tx, order).First(&account).Error; err != nil {
			return err
		}
		if account.AvailableMicrocredits < actual-order.AmountMicrocredits {
			return ErrInsufficientCredits
		}
	}
	movement, err := settleGrantFunding(tx, order, actual)
	if err != nil {
		return err
	}
	updates["actual_amount_microcredits"] = actual
	updates["image_actual_microcredits"] = movement.ImageActual
	updates["video_actual_microcredits"] = movement.VideoActual
	updates["uncapped_amount_microcredits"] = uncapped
	updates["refunded_amount_microcredits"] = max(order.AmountMicrocredits-actual, 0)
	if providerRequestID != "" {
		updates["provider_request_id"] = providerRequestID
	}
	if err := updateBillingOrderState(tx, order, updates); err != nil {
		return err
	}
	return writeFundingLedger(tx, order, movement, false, "按原资金来源结算；受限额度明细见来源分配")
}
