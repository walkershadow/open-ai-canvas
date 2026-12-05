export type PromotionCapture = { code: string; source: string; medium: string; campaign: string; content: string; referrerHost: string };

/** Public landing pages and the SPA share a single, allowlisted landing capture. */
export function installPromotionCollector(browser: Window, send: (event: PromotionCapture, signal: AbortSignal) => Promise<unknown>) {
    const lifetime = new AbortController();
    const capture = () => {
        if (browser.document.visibilityState !== "visible") return;
        browser.document.removeEventListener("visibilitychange", capture);
        if (browser.navigator.doNotTrack === "1" || (browser.navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return;
        if (/^\/(admin|api|dev)(\/|$)/.test(browser.location.pathname)) return;
        const params = new URLSearchParams(browser.location.search);
        const label = (key: string) => {
            const value = params.get(key) || "";
            return /^[a-z0-9][a-z0-9_.-]{0,79}$/.test(value) ? value : "";
        };
        let referrerHost = "";
        try {
            const referrer = new URL(browser.document.referrer);
            if (referrer.hostname !== browser.location.hostname) referrerHost = referrer.hostname;
        } catch {
            /* Direct arrivals have no referrer. */
        }
        const event = { code: label("promo"), source: label("utm_source"), medium: label("utm_medium"), campaign: label("utm_campaign"), content: label("utm_content"), referrerHost };
        void send(event, lifetime.signal).catch(() => {
            /* Optional analytics must not block access or authentication. */
        });
    };
    browser.document.addEventListener("visibilitychange", capture);
    capture();
    return () => {
        browser.document.removeEventListener("visibilitychange", capture);
        lifetime.abort();
    };
}
