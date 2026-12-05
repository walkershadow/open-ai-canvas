package handler

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"yingce/backend/internal/auth"
	"yingce/backend/internal/model"
)

func TestPromotionHTTPOriginCookieAndRegistrationIdentity(t *testing.T) {
	r, db := siteTrafficHandlerFixture(t)
	if err := db.AutoMigrate(&model.PromotionLink{}, &model.PromotionVisit{}, &model.PromotionVisitor{}, &model.PromotionAttribution{}); err != nil {
		t.Fatal(err)
	}
	RegisterPromotionRoutes(r.Group("/api"), runtimeService)
	post := func(origin, privacy string, cookies ...*http.Cookie) *httptest.ResponseRecorder {
		req := httptest.NewRequest("POST", "https://traffic.example.test/api/promotion/visits", strings.NewReader(`{"source":"reddit","medium":"social","userId":"forged"}`))
		req.Header.Set("Origin", origin)
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("DNT", privacy)
		for _, cookie := range cookies {
			req.AddCookie(cookie)
		}
		res := httptest.NewRecorder()
		r.ServeHTTP(res, req)
		return res
	}
	if res := post("https://evil.test", ""); res.Code != 403 {
		t.Fatal("cross-origin accepted", res.Code)
	}
	res := post("https://traffic.example.test", "")
	if res.Code != 200 {
		t.Fatal(res.Code, res.Body.String())
	}
	cookies := res.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatal("cookie missing", cookies)
	}
	cookie := cookies[0]
	if cookie.Name != promotionCookie || !cookie.HttpOnly || !cookie.Secure || cookie.SameSite != http.SameSiteLaxMode || cookie.MaxAge != 30*24*3600 {
		t.Fatal("unsafe cookie", cookie)
	}
	var count int64
	db.Model(&model.PromotionAttribution{}).Count(&count)
	if count != 0 {
		t.Fatal("anonymous request forged registration")
	}
	user := model.User{ID: "fresh", Username: "fresh", Role: model.UserRoleUser, Status: model.UserStatusActive, CreatedAt: time.Now().UTC()}
	if err := db.Create(&user).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&model.AuthSession{ID: "fresh", UserID: user.ID, TokenHash: auth.HashToken("token"), ExpiresAt: time.Now().Add(time.Hour)}).Error; err != nil {
		t.Fatal(err)
	}
	session := &http.Cookie{Name: auth.SessionCookieName, Value: "fresh.token"}
	if res := post("https://traffic.example.test", "1", cookie, session); res.Code != 200 {
		t.Fatal(res.Code)
	}
	db.Model(&model.PromotionAttribution{}).Count(&count)
	if count != 0 {
		t.Fatal("DNT request attributed")
	}
	if res := post("https://traffic.example.test", "", cookie, session); res.Code != 200 {
		t.Fatal(res.Code, res.Body.String())
	}
	var a model.PromotionAttribution
	if err := db.First(&a).Error; err != nil {
		t.Fatal(err)
	}
	if a.UserID != user.ID {
		t.Fatal("wrong registration identity", a)
	}
	if res := siteTrafficRequest(r, "GET", "/admin/promotions", "", "", "", "user"); res.Code != 403 {
		t.Fatal("user read admin links", res.Code)
	}
	if res := siteTrafficRequest(r, "GET", "/admin/promotions", "", "", "", "admin"); res.Code != 200 {
		t.Fatal("admin links failed", res.Code, res.Body.String())
	}
}
