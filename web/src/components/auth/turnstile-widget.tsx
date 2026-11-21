import { translate as translateStudio } from "@/i18n";
import { useEffect, useRef, useState } from "react";

type TurnstileWidget = {
    render: (container: HTMLElement, options: Record<string, unknown>) => string | number;
    reset: (widgetId?: string | number) => void;
    remove?: (widgetId: string | number) => void;
};

declare global {
    interface Window {
        turnstile?: TurnstileWidget;
    }
}

const TURNSTILE_SCRIPT_ID = "cloudflare-turnstile-api";
const TURNSTILE_SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const TURNSTILE_LOAD_TIMEOUT_MS = 10000;

let scriptPromise: Promise<TurnstileWidget> | null = null;

function loadTurnstile(): Promise<TurnstileWidget> {
    if (typeof window === "undefined") return Promise.reject(new Error(translateStudio("studioCopy.s89e42640e410")));
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (scriptPromise) return scriptPromise;

    scriptPromise = new Promise<TurnstileWidget>((resolve, reject) => {
        const existing = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
        const script = existing || document.createElement("script");
        let settled = false;
        const finish = (error?: Error) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timeout);
            script.removeEventListener("load", onLoad);
            script.removeEventListener("error", onError);
            if (error) {
                // A failed script cannot emit another load event when reused.
                script.remove();
                reject(error);
            } else resolve(window.turnstile!);
        };
        const onLoad = () => {
            finish(window.turnstile ? undefined : new Error(translateStudio("studioCopy.s755e48ab581d")));
        };
        const onError = () => finish(new Error(translateStudio("studioCopy.sdd5a4f7e83b1")));
        const timeout = window.setTimeout(() => finish(new Error(translateStudio("studioCopy.s6e3f33d3a071"))), TURNSTILE_LOAD_TIMEOUT_MS);
        script.addEventListener("load", onLoad, { once: true });
        script.addEventListener("error", onError, { once: true });
        if (!existing) {
            script.id = TURNSTILE_SCRIPT_ID;
            script.src = TURNSTILE_SCRIPT_SRC;
            script.async = true;
            script.defer = true;
            document.head.appendChild(script);
        }
    }).finally(() => {
        scriptPromise = null;
    });
    return scriptPromise;
}

export function TurnstileWidget({ siteKey, onToken, resetKey = 0 }: { siteKey: string; onToken: (token: string) => void; resetKey?: number }) {
    const containerRef = useRef<HTMLDivElement>(null);
    const widgetIDRef = useRef<string | number | undefined>(undefined);
    const onTokenRef = useRef(onToken);
    const [error, setError] = useState("");
    const [retryKey, setRetryKey] = useState(0);
    onTokenRef.current = onToken;

    useEffect(() => {
        if (!siteKey || !containerRef.current) return;
        let disposed = false;
        const container = containerRef.current;
        const size = container.clientWidth < 300 ? "compact" : "flexible";
        container.replaceChildren();
        onTokenRef.current("");
        setError("");
        const resizeObserver = new window.ResizeObserver(() => {
            const width = container.clientWidth;
            if (disposed || width === 0 || (width < 300 ? "compact" : "flexible") === size) return;
            // Flexible widgets cannot shrink below 300px. Invalidate this instance
            // immediately so a late token cannot survive the size change.
            disposed = true;
            onTokenRef.current("");
            setRetryKey((value) => value + 1);
        });
        resizeObserver.observe(container);
        const fail = (message: string) => {
            if (disposed) return;
            onTokenRef.current("");
            setError(message);
        };
        void loadTurnstile()
            .then((turnstile) => {
                if (disposed || !containerRef.current) return;
                widgetIDRef.current = turnstile.render(container, {
                    sitekey: siteKey,
                    size,
                    callback: (token: string) => {
                        if (disposed) return;
                        setError("");
                        onTokenRef.current(token);
                    },
                    "expired-callback": () => fail(translateStudio("studioCopy.s1c23dc825b1d")),
                    "error-callback": () => fail(translateStudio("studioCopy.sfaabccd7e7ad")),
                    "timeout-callback": () => fail(translateStudio("studioCopy.s99e73fb3b188")),
                });
            })
            .catch((cause) => fail(cause instanceof Error ? cause.message : translateStudio("studioCopy.s755e48ab581d")));
        return () => {
            disposed = true;
            resizeObserver.disconnect();
            if (widgetIDRef.current !== undefined) {
                window.turnstile?.remove?.(widgetIDRef.current);
                widgetIDRef.current = undefined;
            }
            container.replaceChildren();
        };
    }, [siteKey, resetKey, retryKey]);

    if (!siteKey) return null;
    return (
        <div className="auth-turnstile-status">
            <div ref={containerRef} className="auth-turnstile" aria-label={translateStudio("studioCopy.s1a52e3feec4f")} />
            {error ? (
                <div role="status">
                    {error}{" "}
                    <button type="button" className="auth-form-link" onClick={() => setRetryKey((value) => value + 1)}>
                        {translateStudio("studioCopy.s41a11ff9752f")}
                    </button>
                </div>
            ) : null}
        </div>
    );
}
