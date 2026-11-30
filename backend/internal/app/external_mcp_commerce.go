package app

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"slices"
	"strings"
	"time"

	"yingce/backend/internal/externalapi"
	"yingce/backend/internal/model"
)

func externalMCPCommerceScope(name string) string {
	switch name {
	case "list_models":
		return "models:read"
	case "import_asset":
		return "assets:write"
	case "list_payment_options", "get_payment_order":
		return "payments:read"
	case "create_payment_order":
		return "payments:write"
	}
	return ""
}

func (s *Service) callExternalMCPCommerce(ctx context.Context, p *ExternalAPIPrincipal, name string, raw json.RawMessage) (any, error) {
	if err := externalapi.New(s.repo.WithContext(ctx)).RequireScope(p, externalMCPCommerceScope(name)); err != nil {
		return nil, err
	}
	var args struct {
		Capability     string `json:"capability"`
		URL            string `json:"url"`
		Base64         string `json:"base64"`
		ProductID      string `json:"product_id"`
		ProviderID     string `json:"provider_id"`
		Method         string `json:"method"`
		IdempotencyKey string `json:"idempotency_key"`
		OrderID        string `json:"order_id"`
	}
	if len(raw) == 0 {
		raw = json.RawMessage(`{}`)
	}
	var fields map[string]json.RawMessage
	if json.Unmarshal(raw, &fields) != nil || fields == nil {
		return nil, BadAuthRequest("arguments must be an object")
	}
	allowedFields := map[string][]string{
		"list_models": {"capability"}, "import_asset": {"url", "base64"},
		"create_payment_order": {"product_id", "provider_id", "method", "idempotency_key"},
		"get_payment_order":    {"order_id"},
	}[name]
	for field := range fields {
		if !slices.Contains(allowedFields, field) {
			delete(fields, field)
		}
	}
	filtered, err := json.Marshal(fields)
	if err != nil {
		return nil, err
	}
	if json.Unmarshal(filtered, &args) != nil {
		return nil, BadAuthRequest("invalid tool arguments")
	}
	actor, err := s.repo.WithContext(ctx).User(p.UserID)
	if err != nil {
		return nil, err
	}
	switch name {
	case "list_models":
		if args.Capability != "" && args.Capability != "video" && args.Capability != "image" && args.Capability != "text" {
			return nil, BadAuthRequest("capability must be video, image or text")
		}
		catalog, err := s.ModelCatalogForUser(actor, nil)
		if err != nil {
			return nil, err
		}
		models := []PublicChannelModel{}
		for _, channel := range catalog.Channels {
			for _, m := range channel.Models {
				if (m.Capability == "video" || m.Capability == "image" || m.Capability == "text") && (args.Capability == "" || m.Capability == args.Capability) {
					models = append(models, m)
				}
			}
		}
		return map[string]any{"models": models}, nil
	case "import_asset":
		if (args.URL == "") == (args.Base64 == "") {
			return nil, BadAuthRequest("provide exactly one of url or base64")
		}
		if err := s.RequireStorageWritable(p.UserID); err != nil {
			return nil, err
		}
		allowed, err := s.AllowRequest(ctx, "external-mcp-import:"+p.UserID, 20, time.Minute)
		if err != nil {
			return nil, err
		}
		if !allowed {
			return nil, RateLimited("asset import rate limit reached")
		}
		var data []byte
		if args.URL != "" {
			policy, e := s.RuntimePolicy()
			if e != nil {
				return nil, e
			}
			payload, e := downloadRemoteResourceContext(ctx, args.URL, min(int64(16<<20), megabytes(policy.Resource.ResourceUploadMB)))
			if e != nil {
				return nil, BadAuthRequest("asset download failed")
			}
			data = payload.data
		} else {
			if len(args.Base64) > base64.StdEncoding.EncodedLen(5<<20) {
				return nil, BadAuthRequest("base64 asset exceeds 5 MiB")
			}
			data, err = base64.StdEncoding.DecodeString(args.Base64)
			if err != nil {
				return nil, BadAuthRequest("invalid base64")
			}
			if len(data) > 5<<20 {
				return nil, BadAuthRequest("base64 asset exceeds 5 MiB")
			}
		}
		if len(data) == 0 {
			return nil, BadAuthRequest("asset is empty")
		}
		file := bytes.NewReader(data)
		mime, err := detectUploadedMimeType(file)
		if err != nil {
			return nil, err
		}
		kind := uploadedResourceKind(mime)
		if kind != "image" && kind != "video" && kind != "audio" {
			return nil, BadAuthRequest("only image, video and audio assets are supported")
		}
		// Content addressing makes retries independent of filenames and signed URL changes.
		sum := sha256.Sum256(data)
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		resource, err := s.UploadResourceFile(p.UserID, "mcp-asset", int64(len(data)), kind, 0, 0, 0, file, "mcp-"+hex.EncodeToString(sum[:]))
		if err != nil {
			return nil, err
		}
		return map[string]any{"resource_id": resource.ID, "reference": "resource:" + resource.ID, "kind": resource.Kind, "mime_type": resource.MimeType, "bytes": resource.Size}, nil
	case "list_payment_options":
		products, err := s.TopupProducts(actor)
		if err != nil {
			return nil, err
		}
		providers, err := s.PaymentProviders(actor)
		if err != nil {
			return nil, err
		}
		return map[string]any{"products": products, "providers": providers}, nil
	case "create_payment_order":
		if err := externalapi.ValidateIdempotencyKey(&args.IdempotencyKey, true); err != nil {
			return nil, err
		}
		if strings.TrimSpace(args.ProductID) == "" || strings.TrimSpace(args.ProviderID) == "" {
			return nil, BadAuthRequest("product_id and provider_id are required")
		}
		allowed, err := s.AllowRequest(ctx, "external-mcp-payment:"+p.UserID, 20, time.Hour)
		if err != nil {
			return nil, err
		}
		if !allowed {
			return nil, RateLimited("payment creation rate limit reached")
		}
		// Existing payment orders own their durable idempotency and callback ledger.
		sum := sha256.Sum256([]byte(p.APIKeyID + "\x00" + args.IdempotencyKey))
		order, err := s.CreatePaymentOrder(ctx, actor, CreatePaymentOrderRequest{ProductID: args.ProductID, ProviderID: args.ProviderID, Method: args.Method, IdempotencyKey: "mcp-" + hex.EncodeToString(sum[:])})
		if err != nil {
			return nil, err
		}
		return s.externalMCPPaymentResult(actor, order)
	case "get_payment_order":
		if strings.TrimSpace(args.OrderID) == "" {
			return nil, BadAuthRequest("order_id is required")
		}
		order, err := s.PaymentOrder(actor, args.OrderID)
		if err != nil {
			return nil, err
		}
		return s.externalMCPPaymentResult(actor, order)
	}
	return nil, BadAuthRequest("unknown MCP tool")
}

func (s *Service) externalMCPPaymentResult(actor *model.User, order *PaymentOrderView) (any, error) {
	if order.Checkout.URL != "" {
		// The web checkout route requires a login cookie; MCP returns the same owned
		// order's provider checkout URL, without placing the platform Key in a URL.
		url, err := s.PaymentCheckout(actor, order.ID)
		if err != nil {
			return nil, err
		}
		order.Checkout.URL = url
	}
	return map[string]any{"order": order}, nil
}
