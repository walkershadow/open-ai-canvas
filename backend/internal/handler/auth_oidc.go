package handler

import (
	"crypto/subtle"
	"errors"
	"net/http"
	"net/url"
	"time"

	"github.com/gin-gonic/gin"

	"yingce/backend/internal/kernel"
	"yingce/backend/internal/service"
)

const oidcStateCookie = "__Host-yingce-oidc-state"

func registerOIDCRoutes(r *gin.RouterGroup, svc *service.Service) {
	registerOIDCProviderRoutes(r, svc, "oidc")
	registerOIDCProviderRoutes(r, svc, "google")
}

func registerOIDCProviderRoutes(r *gin.RouterGroup, svc *service.Service, provider string) {
	cookieName := oidcStateCookie
	begin, complete := svc.BeginOIDCLogin, svc.CompleteOIDCLogin
	if provider == "google" {
		cookieName = "__Host-yingce-google-state"
		complete = svc.CompleteGoogleLogin
	}
	r.GET("/auth/"+provider+"/start", func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		c.Header("Referrer-Policy", "no-referrer")
		if c.GetHeader("Sec-Fetch-Site") == "cross-site" {
			failService(c, kernel.Forbidden("请从影策登录页发起 OIDC 登录"))
			return
		}
		if !enforceRateLimit(c, provider+"-start:"+c.ClientIP(), 20, 10*time.Minute) {
			return
		}
		var target, state string
		var err error
		if provider == "google" {
			target, state, err = svc.BeginGoogleLogin(c.Request.Context(), c.Query("next"), c.Query("acceptedTerms") == "true", c.Query("referralCode"))
		} else {
			target, state, err = begin(c.Request.Context(), c.Query("next"), c.Query("acceptedTerms") == "true")
		}
		if err != nil {
			failService(c, err)
			return
		}
		setProviderStateCookie(c, cookieName, state, 600)
		c.Redirect(http.StatusFound, target)
	})
	r.GET("/auth/"+provider+"/callback", rejectedLoginAudit(svc, provider), func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		c.Header("Referrer-Policy", "no-referrer")
		if !enforceRateLimit(c, provider+"-callback:"+c.ClientIP(), 30, 10*time.Minute) {
			return
		}
		state := c.Query("state")
		cookie, err := c.Request.Cookie(cookieName)
		if err != nil || state == "" || subtle.ConstantTimeCompare([]byte(cookie.Value), []byte(state)) != 1 {
			failService(c, kernel.BadAuthRequest("OIDC 登录状态与当前浏览器不匹配，请重新登录"))
			return
		}
		setProviderStateCookie(c, cookieName, "", -1)
		c.Set("login_audit_handled", true)
		result, err := complete(c.Request.Context(), state, c.Query("code"), loginRequestContext(c))
		if err != nil {
			message := "OIDC 登录失败，请重试"
			var appErr *kernel.AppError
			if errors.As(err, &appErr) {
				message = appErr.Message
			}
			c.Redirect(http.StatusFound, "/login?oauth_error="+url.QueryEscape(message))
			return
		}
		setSessionCookie(c, result.Session.Session, result.Session.MaxAgeSecs)
		bindPromotionSession(c, svc, result.Session.Session)
		c.Redirect(http.StatusFound, result.Next)
	})
}

// 回调只能使用发起登录的浏览器中保存的状态，避免登录 CSRF。
func setProviderStateCookie(c *gin.Context, name, value string, maxAge int) {
	http.SetCookie(c.Writer, &http.Cookie{
		Name: name, Value: value, Path: "/",
		MaxAge: maxAge, HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode,
	})
}
