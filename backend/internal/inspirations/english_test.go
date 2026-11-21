package inspirations

import (
	"crypto/sha256"
	"encoding/hex"
	"testing"
	"yingce/backend/internal/model"
)

func TestTranslationRequiresExactSourceAndPreservesUpstream(t *testing.T) {
	entry := model.InspirationFeedEntry{ID: "test:translation", Prompt: "原始中文提示词"}
	hash := sha256.Sum256([]byte(entry.Prompt))
	englishTranslations[entry.ID] = englishTranslation{SourceHash: hex.EncodeToString(hash[:]), Title: "Example", Prompt: "Original Chinese prompt"}
	t.Cleanup(func() { delete(englishTranslations, entry.ID) })
	translated := translatedEnglish(entry)
	if translated.English == nil || translated.English.Provenance != "translated" || translated.Prompt != entry.Prompt || translated.OriginalPrompt != entry.Prompt {
		t.Fatal("translation or original lost")
	}
	entry.Prompt += " changed"
	if translatedEnglish(entry).English != nil {
		t.Fatal("stale translation reused")
	}
	entry.Prompt = translated.Prompt
	entry.English = &model.InspirationEnglish{Title: "Upstream", Prompt: "Upstream prompt", Provenance: "upstream"}
	if translatedEnglish(entry).English.Prompt != "Upstream prompt" {
		t.Fatal("upstream overwritten")
	}
}

func TestSeedancePreservesEnglishAndOriginal(t *testing.T) {
	batch, err := buildSeedanceBatch([]seedanceCase{{Slug: "sample", Title: "示例", TitleEn: "Example", SummaryEn: "A camera move", PosterURL: "https://example.com/a.jpg", PromptFull: "Slow tracking shot, 16:9, ten seconds."}}, nil)
	if err != nil || len(batch.entries) != 1 {
		t.Fatalf("batch=%+v err=%v", batch, err)
	}
	e := batch.entries[0]
	if e.English == nil || e.English.Title != "Example" || e.OriginalPrompt != e.Prompt || e.English.Prompt != e.Prompt {
		t.Fatalf("lost source: %+v", e)
	}
	changed := e
	changed.English = &model.InspirationEnglish{Title: "Changed", Prompt: e.Prompt, Provenance: "upstream"}
	if withContentHash(changed).ContentHash == e.ContentHash {
		t.Fatal("English changes must invalidate content hash")
	}
}

func TestYoumindEnglishKeepsStableIdentity(t *testing.T) {
	markdown := "\n### No. 1: Example\n\n#### 📖 Description\n\nA scene.\n\n#### 📝 Prompt\n\n```\nA slow tracking shot.\n```\n<img src=\"https://example.com/a.jpg\">\n[View](https://youmind.com/prompts?id=123)\n- **Author:** [Author](https://example.com)\n- **Source:** [Post](https://example.com/post)\n"
	e := parseEnglishYoumind(markdown)["youmind:123"]
	if e.Title != "Example" || e.Prompt != "A slow tracking shot." || e.Provenance != "upstream" {
		t.Fatalf("bad English: %+v", e)
	}
	batch := parseYoumindReadme(markdown)
	if len(batch.entries) != 1 || batch.entries[0].ID != "youmind:123" || batch.entries[0].SourceURL != "https://example.com/post" {
		t.Fatalf("bad entry: %+v", batch)
	}
}
