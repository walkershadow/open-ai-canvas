import { readFileSync, type PathLike } from "node:fs";
import { studioCopy } from "../../src/i18n/studio-copy";
import { studioMessages } from "../../src/i18n/studio-messages";
import { moduleGroupSource } from "./module-group-source";

// Wiring tests inspect code around labels, not the spelling of translation calls.
// Resolve only literal, argument-free keys against the real Chinese catalog.
// Interpolated calls stay untouched and must be checked explicitly by their tests.
export function withChineseSourceText(source: string): string {
    const catalogs: Record<string, Record<string, string>> = { studioCopy: studioCopy["zh-CN"], studio: studioMessages["zh-CN"] };
    return source
        .replace(/(?:translateStudio|translate)\("(studioCopy|studio)\.([^"]+)"\)/g, (_, catalog: string, key: string) => {
            const value = catalogs[catalog][key];
            if (value === undefined) throw new Error(`Missing translation: ${catalog}.${key}`);
            return JSON.stringify(value);
        })
        .replace(/=\{("(?:\\.|[^"\\])*")\}/g, "=$1")
        .replace(/\{("(?:\\.|[^"\\])*")\}/g, (_, value: string) => JSON.parse(value));
}

export function readLocalizedSource(path: PathLike, _encoding: "utf8"): string {
    return withChineseSourceText(readFileSync(path, "utf8"));
}

export function localizedModuleGroupSource(path: string): string {
    return withChineseSourceText(moduleGroupSource(path));
}
