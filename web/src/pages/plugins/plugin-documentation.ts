import { translate as translateStudio } from "@/i18n";
import type { PluginManifest } from "@/lib/plugins/plugin-types";

const permissionLabels: Record<string, string> = {
    "canvas.read": translateStudio("studioCopy.s43677fcc9314"),
    "canvas.write": translateStudio("studioCopy.s90a3fa29afbe"),
    "asset.read": translateStudio("studioCopy.s82af3e722543"),
    "asset.search": translateStudio("studioCopy.se4c3a0ab0b17"),
    "asset.import": translateStudio("studioCopy.s31e6150da2b3"),
    "asset.upload": translateStudio("studioCopy.s493ee58f81f5"),
    "generation.run": translateStudio("studioCopy.s55fcc332aed6"),
    "ai.text": translateStudio("studioCopy.sfb57673f5829"),
    "external.open": translateStudio("studioCopy.sf5740423f2e9"),
    "media.read": translateStudio("studioCopy.s129b7df70fe5"),
};

export function pluginPermissionLabel(permission: string) {
    return permissionLabels[permission] || permission;
}

export function getPluginDocumentation(manifest: PluginManifest) {
    if (manifest.documentation?.trim()) return manifest.documentation.trim();

    const capabilities = (manifest.permissions || []).map(pluginPermissionLabel);
    return [
        `# ${manifest.name}`,
        "",
        manifest.description || translateStudio("studioCopy.sa26f7a1292f4"),
        "",
        translateStudio("studioCopy.s6a1875cedc8f"),
        "",
        translateStudio("studioCopy.s43041b2fe731", { p0: manifest.author || "未声明" }),
        translateStudio("studioCopy.s87cdfd806ed2", { p0: manifest.version }),
        translateStudio("studioCopy.se70e58f25283", { p0: capabilities.join("、") || "未声明" }),
        "",
        manifest.contributes?.providers?.length ? translateStudio("studioCopy.sf5ab0aa89fb8") : translateStudio("studioCopy.s9d70bf75063d"),
    ].join("\n");
}
