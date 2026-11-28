package storage

import (
	"context"
	"errors"
	"testing"
)

func TestOriginObjectReadHonorsCancelledContext(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	for _, provider := range []string{s3Provider, aliyunOSSProvider, tencentCOSProvider, qiniuKodoProvider} {
		t.Run(provider, func(t *testing.T) {
			_, err := GetOriginObjectRangeContext(ctx, Settings{Provider: provider, Endpoint: "https://storage.example.com", Bucket: "bucket", Region: "us-east-1", AccessKeyID: "test", AccessKeySecret: "test"}, "image.png", "")
			if !errors.Is(err, context.Canceled) {
				t.Fatalf("cancellation lost: %v", err)
			}
		})
	}
}
