import { translate as translateStudio } from "@/i18n";
import { mediaSettingIssues } from "@/lib/media-settings";
import { parseImageParameters } from "@/lib/image-parameters";
import type { AiConfig } from "@/stores/use-config-store";

export function MediaSettingsNotice({ config, capability, onChange }: { config: AiConfig; capability: "image" | "video"; onChange: (field: string, value: string) => void }) {
    const issues = mediaSettingIssues(config, capability);
    if (!issues.length) return null;
    return (
        <div role="alert" className="space-y-2 rounded-md border border-[var(--border)] p-2 text-xs">
            <p>{translateStudio("studioCopy.s6c1cf7dfd27b")}</p>
            {issues.map((item) => (
                <div key={`${item.extension ? "extension:" : ""}${item.field}`} className="space-y-1">
                    <p>{item.message}</p>
                    {item.extension ? (
                        <button
                            type="button"
                            className="underline"
                            onClick={() => {
                                const next = { ...parseImageParameters(config.imageParameters) };
                                delete next[item.field];
                                onChange("imageParameters", JSON.stringify(next));
                            }}
                        >
                            {translateStudio("studioCopy.s6135d4159e89")} {item.label} {translateStudio("studioCopy.sa2f2ec93ebc8")}
                        </button>
                    ) : item.suggested !== undefined ? (
                        <button type="button" className="underline" onClick={() => onChange(item.field, item.suggested!)}>
                            {item.suggested ? translateStudio("studioCopy.s56cb21668c0f", { p0: item.suggested }) : translateStudio("studioCopy.s21b9c5bfeab2")}
                        </button>
                    ) : null}
                </div>
            ))}
        </div>
    );
}
