import { http } from "./request";

export const previewMigrationHandoff = (intent: string) => http.post<{ migrationId: string; sourceLabel: string; sourceUserId: string; destinationUserId: string; expiresAt: string }>("/wallet/migration-handoff/preview", { intent });
export const confirmMigrationHandoff = (intent: string) => http.post<{ migrationId: string; code: string; expiresAt: string }>("/wallet/migration-handoff/confirm", { intent });

export interface BalanceMigration {
    id: string;
    status: string;
    paidQuota?: string;
    targetMicrocredits: string;
    ledgerId?: string;
    syncStatus?: string;
}
export interface BalanceMigrationState {
    enabled: boolean;
    eligibility: { authorizationVersion: number; consumedVersion: number; successfulCount: number; activeMigrationId: string; version: number };
    migrations: BalanceMigration[];
}
export const getBalanceMigrations = () => http.get<BalanceMigrationState>("/wallet/migrations");
export const beginBalanceMigration = () => http.post<{ migration: BalanceMigration; state: string; authorizationUrl: string }>("/wallet/migrations", {});
export const actOnBalanceMigration = (id: string, action: "authorize" | "resume" | "cancel", body: { state?: string; code?: string } = {}) => http.post<BalanceMigration>(`/wallet/migrations/${encodeURIComponent(id)}/${action}`, body, { timeout: 110000 });
export const getAdminBalanceMigrations = (id: string) => http.get<BalanceMigrationState>(`/admin/users/${encodeURIComponent(id)}/balance-migrations`);
export const allowBalanceMigrationAgain = (id: string, version: number, allowed: boolean, reason: string) => http.patch(`/admin/users/${encodeURIComponent(id)}/balance-migrations`, { version, allowed, reason });
