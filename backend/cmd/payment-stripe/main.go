package main

import (
	"net/http"
	"os"
	"time"
	paymentplugins "yingce/backend/payment-plugins"
)

func main() {
	if err := paymentplugins.RunRPC(paymentplugins.NewStripeProvider(&http.Client{Timeout: 25 * time.Second}), os.Stdin, os.Stdout); err != nil {
		os.Exit(1)
	}
}
