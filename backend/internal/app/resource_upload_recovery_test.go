package app

import (
	"testing"
	"yingce/backend/internal/model"
)

func TestResourceUploadRecoveryOwnerAndReplay(t *testing.T) {
	s := newResourceTestService(t)
	key := "reference-v1:synthetic"
	first, err := s.UploadResource("user", contentUploadHeader(t, []byte("synthetic upload")), "file", 0, 0, 0, key)
	if err != nil {
		t.Fatal(err)
	}
	recovered, err := s.ResourceUploadStatus("user", key)
	if err != nil || recovered == nil || recovered.ID != first.ID || recovered.Status != model.ResourceStatusReady {
		t.Fatalf("recovery: %v %v", recovered, err)
	}
	other, err := s.ResourceUploadStatus("other", key)
	if err != nil || other != nil {
		t.Fatalf("cross-owner leak: %v %v", other, err)
	}
	replay, err := s.UploadResource("user", contentUploadHeader(t, []byte("synthetic upload")), "file", 0, 0, 0, key)
	if err != nil || replay.ID != first.ID {
		t.Fatalf("duplicate upload: %v %v", replay, err)
	}
	if _, err = s.ResourceUploadStatus("user", ""); err == nil {
		t.Fatal("empty identity accepted")
	}
	first.Status = model.ResourceStatusPending
	if err = s.repo.SaveResource(first); err != nil {
		t.Fatal(err)
	}
	pending, err := s.ResourceUploadStatus("user", key)
	if err != nil || pending.Status != model.ResourceStatusPending {
		t.Fatal("pending status lost")
	}
	if _, err = s.UploadResource("user", contentUploadHeader(t, []byte("synthetic upload")), "file", 0, 0, 0, key); err == nil {
		t.Fatal("pending upload duplicated")
	}
}
