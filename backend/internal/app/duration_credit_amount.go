package app

import (
	"errors"
	"math/big"
)

// Round once at the final microcredit boundary, never round reference seconds.
func durationCreditAmount(unitPrice, durationMillis, multiplierBPS int64) (int64, error) {
	if unitPrice < 0 || durationMillis <= 0 || multiplierBPS <= 0 {
		return 0, errors.New("积分计费参数无效")
	}
	amount := new(big.Int).Mul(big.NewInt(unitPrice), big.NewInt(durationMillis))
	amount.Mul(amount, big.NewInt(multiplierBPS))
	const divisor = 1000 * 10000
	amount.Add(amount, big.NewInt(divisor-1))
	amount.Quo(amount, big.NewInt(divisor))
	if !amount.IsInt64() {
		return 0, errors.New("积分计费金额溢出")
	}
	return amount.Int64(), nil
}
