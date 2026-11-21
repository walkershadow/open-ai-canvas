package inspirations

import (
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"regexp"
	"strings"
	"yingce/backend/internal/model"
)

//go:embed data/english.json
var englishTranslationData []byte

type englishTranslation struct {
	SourceHash  string `json:"sourceHash"`
	Title       string `json:"title"`
	Description string `json:"description"`
	Prompt      string `json:"prompt"`
}

var englishTranslations = func() map[string]englishTranslation {
	var records map[string]englishTranslation
	if err := json.Unmarshal(englishTranslationData, &records); err != nil {
		panic(err)
	}
	return records
}()

func translatedEnglish(entry model.InspirationFeedEntry) model.InspirationFeedEntry {
	record, ok := englishTranslations[entry.ID]
	source := entry.OriginalPrompt
	if source == "" {
		source = entry.Prompt
	}
	hash := sha256.Sum256([]byte(source))
	if !ok || record.SourceHash != hex.EncodeToString(hash[:]) || record.Prompt == "" {
		return entry
	}
	entry.OriginalPrompt = source
	if entry.English == nil {
		entry.English = &model.InspirationEnglish{Title: record.Title, Description: record.Description, Prompt: record.Prompt, Provenance: "translated"}
	} else if hasHan(entry.English.Title) {
		copy := *entry.English
		copy.Title, copy.Description = record.Title, record.Description
		entry.English = &copy
	}
	return entry
}

var englishPrompt = regexp.MustCompile("#### 📝 Prompt\\s*\\n+```[^\\n]*\\n([\\s\\S]*?)\\n```")
var englishDescription = regexp.MustCompile(`#### 📖 Description\s*\n+([\s\S]*?)\n+#### 📝 Prompt`)

func parseEnglishYoumind(markdown string) map[string]model.InspirationEnglish {
	result := map[string]model.InspirationEnglish{}
	for _, block := range youmindBlockSplit.Split(markdown, -1)[1:] {
		id := firstSubmatch(youmindID, block)
		prompt := strings.TrimSpace(firstSubmatch(englishPrompt, block))
		title, _, _ := strings.Cut(block, "\n")
		if id == "" || prompt == "" || chineseText(prompt) {
			continue
		}
		result["youmind:"+id] = model.InspirationEnglish{Title: strings.TrimSpace(title), Description: strings.TrimSpace(firstSubmatch(englishDescription, block)), Prompt: prompt, Provenance: "upstream"}
	}
	return result
}
