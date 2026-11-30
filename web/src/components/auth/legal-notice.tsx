import { useTranslation } from "react-i18next";

export function LegalNotice() {
    const { i18n } = useTranslation();
    const chinese = i18n.language.startsWith("zh");
    return (
        <p className="auth-form-legal">
            {chinese ? "点击登录或注册，即表示你同意" : "By clicking sign in or sign up, you agree to our "}
            <a className="auth-form-link is-strong" href="/terms" target="_blank" rel="noopener noreferrer">
                {chinese ? "服务条款" : "Terms of Service"}
            </a>
            {chinese ? "，并已阅读" : " and acknowledge our "}
            <a className="auth-form-link is-strong" href="/privacy" target="_blank" rel="noopener noreferrer">
                {chinese ? "隐私政策" : "Privacy Policy"}
            </a>
            {chinese ? "。" : "."}
        </p>
    );
}
