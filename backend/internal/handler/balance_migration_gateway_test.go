package handler

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// Run separately from TwoSiteHTTP: each opt-in suite installs its own test CA.
func TestBalanceMigrationGatewayAndRotation(t *testing.T) {
	if os.Getenv("CANVAS_TEST_MIGRATION_NGINX_IMAGE") == "" {
		t.Skip("requires an explicitly selected local Nginx image and isolated endpoints")
	}
	runBalanceMigrationTwoSiteHTTP(t, true)
}

// Only delivery is changed: source handlers, signatures and database transactions
// remain real. Nginx generates 502/504 itself, rather than a mocked JSON response.
func migrationNginxProxy(t *testing.T, relay http.Handler, unavailable func(string) bool) *httptest.Server {
	t.Helper()
	backend := httptest.NewServer(relay)
	t.Cleanup(backend.Close)
	u, _ := url.Parse(backend.URL)
	name := fmt.Sprintf("canvas-p5-gateway-%d", time.Now().UnixNano())
	docker := func(args ...string) string {
		t.Helper()
		out, err := exec.Command("docker", args...).CombinedOutput()
		if err != nil {
			t.Fatalf("docker %s: %v %s", args[0], err, out)
		}
		return strings.TrimSpace(string(out))
	}
	config := fmt.Sprintf(`events {}
http {
  access_log /dev/stdout;
  error_log /dev/stderr;
  upstream migration_live { server host.docker.internal:%s; }
  upstream migration_down { server 127.0.0.1:1; }
  map $http_x_test_gateway_unavailable $migration_upstream {
    default migration_live;
    "1" migration_down;
  }
  server {
    listen 8080;
    location / {
      proxy_pass http://$migration_upstream;
      proxy_http_version 1.1;
      proxy_set_header Host $host;
      proxy_set_header Connection "";
      proxy_set_header X-Real-IP $remote_addr;
      proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
      proxy_set_header X-Forwarded-Proto https;
      proxy_connect_timeout 1s;
      proxy_read_timeout 1s;
      proxy_next_upstream off;
    }
  }
}
`, u.Port())
	configFile := filepath.Join(t.TempDir(), "nginx.conf")
	if err := os.WriteFile(configFile, []byte(config), 0600); err != nil {
		t.Fatal(err)
	}
	docker("create", "--name", name, "--add-host=host.docker.internal:host-gateway", "--publish", "127.0.0.1::8080", "--entrypoint", "nginx", os.Getenv("CANVAS_TEST_MIGRATION_NGINX_IMAGE"), "-g", "daemon off;")
	t.Cleanup(func() {
		logs, _ := exec.Command("docker", "logs", name).CombinedOutput()
		if t.Failed() {
			t.Logf("isolated nginx log: %s", logs)
		}
		if out, err := exec.Command("docker", "rm", "-f", name).CombinedOutput(); err != nil {
			t.Errorf("remove test gateway: %v %s", err, out)
		}
	})
	docker("cp", configFile, name+":/etc/nginx/nginx.conf")
	docker("start", name)
	base := "http://" + docker("port", name, "8080/tcp")
	client := &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	ready := false
	for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); {
		res, err := client.Get(base + "/__test/ready")
		if err == nil {
			_ = res.Body.Close()
			if res.StatusCode != 502 && res.StatusCode != 504 {
				ready = true
				break
			}
		}
		time.Sleep(100 * time.Millisecond)
	}
	if !ready {
		t.Fatal("Nginx cannot reach isolated relay")
	}
	var mu sync.Mutex
	statuses := map[int]int{}
	t.Cleanup(func() {
		mu.Lock()
		defer mu.Unlock()
		if statuses[502] < 3 || statuses[504] < 2 {
			t.Errorf("missing actual nginx failures: %v", statuses)
		}
		t.Logf("actual nginx responses: 502=%d 504=%d", statuses[502], statuses[504])
	})
	return httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		req, err := http.NewRequestWithContext(r.Context(), r.Method, base+r.URL.RequestURI(), r.Body)
		if err != nil {
			t.Error(err)
			return
		}
		req.Header = r.Header.Clone()
		if unavailable(r.URL.Path) {
			req.Header.Set("X-Test-Gateway-Unavailable", "1")
		}
		res, err := client.Do(req)
		if err != nil {
			t.Error(err)
			w.WriteHeader(502)
			return
		}
		defer res.Body.Close()
		mu.Lock()
		statuses[res.StatusCode]++
		mu.Unlock()
		for key, values := range res.Header {
			for _, value := range values {
				w.Header().Add(key, value)
			}
		}
		w.WriteHeader(res.StatusCode)
		_, _ = io.Copy(w, res.Body)
	}))
}
