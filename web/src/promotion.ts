import { http } from "@/services/api/request";
import { installPromotionCollector } from "@/services/promotion-collector";

// This independent entry also serves static public pages without mounting the application.
const dispose = installPromotionCollector(window, (event, signal) =>
    http.post("/promotion/visits", event, {
        session: "public",
        signal,
        timeout: 8000,
        adapter: "fetch",
        fetchOptions: { referrerPolicy: "no-referrer", keepalive: true },
    }),
);
if (import.meta.hot) import.meta.hot.dispose(dispose);
