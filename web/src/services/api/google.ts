import { http } from "./request";

export type GoogleSetting = { enabled: boolean; clientId: string; hasClientSecret: boolean; redirectUrl: string; updatedAt?: string };
export type GoogleSettingDraft = { enabled: boolean; clientId: string; clientSecret: string; redirectUrl: string };
export const getAdminGoogleSetting = () => http.get<{ setting: GoogleSetting }>("/admin/settings/google");
export const updateAdminGoogleSetting = (input: GoogleSettingDraft) => http.patch<{ setting: GoogleSetting }>("/admin/settings/google", input);
