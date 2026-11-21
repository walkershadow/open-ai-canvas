import { createHash } from "node:crypto";

export const promptHash = (text) => createHash("sha256").update(text).digest("hex");

/** Upstream English is preferred. Translations are tied to the exact source text. */
export function englishVersion(entry, upstream, translations = {}) {
    const { english: previousEnglish, ...base } = entry;
    const originalPrompt = upstream?.prompt || entry.originalPrompt || entry.prompt;
    const translated = translations[entry.id];
    const matchingTranslation = translated?.sourceHash === promptHash(originalPrompt) ? translated : undefined;
    if (upstream?.prompt && !isChinesePrompt(upstream.prompt)) {
        const translatedMetadata = /[\u3400-\u9fff]/.test(upstream.title) && matchingTranslation;
        return { ...base, originalPrompt, english: { title: translatedMetadata?.title || upstream.title, description: translatedMetadata?.description || upstream.description || "", prompt: upstream.prompt, provenance: "upstream" } };
    }
    if (translated && translated.sourceHash === promptHash(originalPrompt) && translated.prompt?.trim()) {
        return { ...base, originalPrompt, english: { title: translated.title, description: translated.description || "", prompt: translated.prompt, provenance: "translated" } };
    }
    return { ...base, originalPrompt };
}

export function isChinesePrompt(text) {
    const han = (text.match(/[\u3400-\u9fff]/g) || []).length;
    const latin = (text.match(/[a-z]/gi) || []).length;
    return han >= 8 && han / (han + latin) > 0.3;
}

export function parseEnglishYoumind(markdown) {
    const entries = new Map();
    for (const block of markdown.split(/\n### No\. \d+:/).slice(1)) {
        const id = block.match(/youmind\.com\/[^)]*\?id=(\d+)/)?.[1];
        const prompt = block.match(/#### 📝 Prompt\s*\n+```[^\n]*\n([\s\S]*?)\n```/)?.[1]?.trim();
        if (!id || !prompt) continue;
        entries.set(`youmind:${id}`, {
            title: block.split("\n")[0].trim(),
            description: block.match(/#### 📖 Description\s*\n+([\s\S]*?)\n+#### 📝 Prompt/)?.[1]?.trim() || "",
            prompt,
        });
    }
    return entries;
}
