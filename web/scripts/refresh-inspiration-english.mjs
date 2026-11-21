/** Restore upstream English without replacing local thumbnails, IDs or Chinese copy.
 * bun scripts/refresh-inspiration-english.mjs <download-cache-directory>
 * The cache contains seedance-cases.json, haohaoxue.html and youmind-*-*.md.
 */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { englishVersion, parseEnglishYoumind } from "./inspiration-english.mjs";

const cache = resolve(process.argv[2]);
const root = resolve(import.meta.dir, "..", "public", "inspirations");
const raw = JSON.parse(readFileSync(join(cache, "seedance-cases.json"), "utf8"));
const upstream = new Map((Array.isArray(raw) ? raw : raw.cases).map((x) => [`seedance:${x.slug}`, { title: x.titleEn || x.title, description: x.summaryEn || x.summary, prompt: x.promptFull }]));
for (const file of readdirSync(cache)
    .filter((x) => /^youmind-.*(?:en|pinned)\.md$/.test(x))
    .sort()) {
    for (const [id, entry] of parseEnglishYoumind(readFileSync(join(cache, file), "utf8"))) upstream.set(id, entry);
}
const walk = (x) => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== "object") return;
    if (x.id && x.prompt) upstream.set(`haohaoxue:${x.id}`, { title: x.title || x.id, description: x.description || "", prompt: x.prompt });
    Object.values(x).forEach(walk);
};
for (const block of readFileSync(join(cache, "haohaoxue.html"), "utf8").matchAll(/<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)) walk(JSON.parse(block[1]));
const translations = JSON.parse(readFileSync(resolve(import.meta.dir, "data/inspiration-prompts-en.json"), "utf8"));
writeFileSync(resolve(import.meta.dir, "../../backend/internal/inspirations/data/english.json"), JSON.stringify(Object.fromEntries(Object.entries(translations).filter(([id]) => /^(seedance|youmind):/.test(id))), null, 2) + "\n");
const all = new Map();
const missing = [];
for (const source of ["seedance", "youmind", "haohaoxue"]) {
    const file = join(root, `${source}.json`);
    const pack = JSON.parse(readFileSync(file, "utf8"));
    pack.entries = pack.entries.map((entry) => {
        const result = englishVersion(entry, upstream.get(entry.id), translations);
        if (!result.english) missing.push(result);
        all.set(result.id, result);
        return result;
    });
    writeFileSync(file, JSON.stringify(pack, null, 2) + "\n");
}
const file = join(root, "gallery-pool.json");
const gallery = JSON.parse(readFileSync(file, "utf8"));
gallery.entries = gallery.entries.map((x) => all.get(x.id) || x);
writeFileSync(file, JSON.stringify(gallery, null, 2) + "\n");
writeFileSync(join(cache, "missing-english.json"), JSON.stringify(missing, null, 2));
console.log(`${all.size - missing.length}/${all.size} entries have English; ${missing.length} need translation.`);
