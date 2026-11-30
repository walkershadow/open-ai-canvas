import { http } from "./request";

export const externalAPIKeyScopes = ["models:read", "tasks:read", "tasks:write", "assets:write", "balance:read", "payments:read", "payments:write"] as const;
export type ExternalAPIKeyScope = (typeof externalAPIKeyScopes)[number];
export interface ExternalAPIKey {
    id: string;
    name: string;
    prefix: string;
    scopes: ExternalAPIKeyScope[];
    expiresAt: string | null;
    revokedAt: string | null;
    lastUsedAt: string | null;
    createdAt: string;
}
export interface CreateExternalAPIKeyRequest {
    name: string;
    scopes: ExternalAPIKeyScope[];
    expiresAt: string | null;
}
export const listExternalAPIKeys = (signal?: AbortSignal) => http.get<ExternalAPIKey[]>("/external-api-keys", { signal });
export const createExternalAPIKey = (input: CreateExternalAPIKeyRequest) => http.post<{ key: ExternalAPIKey; secret: string }>("/external-api-keys", input);
export const revokeExternalAPIKey = (id: string) => http.delete<{ revoked: boolean }>(`/external-api-keys/${encodeURIComponent(id)}`);
export const updateExternalAPIKeyScopes = (id: string, scopes: ExternalAPIKeyScope[]) => http.patch<{ updated: boolean }>(`/external-api-keys/${encodeURIComponent(id)}`, { scopes });
