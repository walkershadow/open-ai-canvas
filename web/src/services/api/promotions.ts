import { http } from "./request";

export interface PromotionLink {
    code: string;
    name: string;
    source: string;
    medium: string;
    campaign: string;
    content: string;
    landing: string;
    enabled: boolean;
    createdAt?: string;
}
export interface PromotionMetric {
    linkCode: string;
    source: string;
    medium: string;
    campaign: string;
    content: string;
    visits: number;
    visitors: number;
    registrations: number;
    payers: number;
    orders: number;
    revenue: { currency: string; amount: string }[];
}
export interface PromotionOverview {
    rows: PromotionMetric[];
    migrations: { sourceSite: string; users: number; transfers: number; microcredits: string }[];
    asOf: string;
}
export const listPromotionLinks = (signal?: AbortSignal) => http.get<PromotionLink[]>("/admin/promotions", { signal });
export const createPromotionLink = (link: PromotionLink) => http.post<PromotionLink>("/admin/promotions", link);
export const updatePromotionLink = (code: string, name: string, enabled: boolean) => http.patch("/admin/promotions/" + encodeURIComponent(code), { name, enabled });
export const getPromotionOverview = (params: { from: string; to: string; attribution: "first" | "signup" }, signal?: AbortSignal) => http.get<PromotionOverview>("/admin/promotions/overview", { params, signal });

export function promotionURL(link: PromotionLink, origin: string) {
    const url = new URL(link.landing, origin);
    url.searchParams.set("promo", link.code);
    return url.href;
}
