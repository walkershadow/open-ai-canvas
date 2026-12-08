package app

import (
	"bytes"
	"fmt"
	"html/template"
	"sort"
	"strconv"
	"strings"
	"time"
)

type publicPriceRow struct{ Spec, Price string }
type publicPricedModel struct {
	ID, Name, Description string
	Rows                  []publicPriceRow
}
type publicPriceFamily struct {
	Name, Capability, Anchor string
	Starting                 []string
	Models                   []publicPricedModel
}
type publicPricePage struct {
	Detailed bool
	Updated  string
	Families []publicPriceFamily
}

var publicPriceTemplate = template.Must(template.New("catalog").Parse(`
<section aria-label="Public model prices"><p class="price-note">Public default-group prices in credits, retrieved <time>{{.Updated}}</time>. Credits are not USD. Account-specific discounts may differ. Prices can change; confirm the final quote before generating.</p>
{{if not .Detailed}}<p>Starting prices compare standard rates without reference-video billing across enabled specifications within each family, separately by billing unit. They are not interchangeable: per-second rates are not the total video price. Reference inputs, output size and duration may change the charge.</p><div class="grid">{{end}}
{{range .Families}}<article class="price-family" id="{{.Anchor}}"><h2>{{.Name}}</h2><p class="price-kind">{{.Capability}}</p>
{{if $.Detailed}}{{range .Models}}<section class="price-model"><h3>{{.ID}}</h3>{{if .Description}}<p>{{.Description}}</p>{{end}}<div class="price-table-scroll" tabindex="0" role="region" aria-label="Model specification prices"><table><caption>{{.Name}} — {{.ID}}</caption><thead><tr><th scope="col">Specification</th><th scope="col">Public price (credits)</th></tr></thead><tbody>{{range .Rows}}<tr><td>{{.Spec}}</td><td>{{.Price}}</td></tr>{{end}}</tbody></table></div></section>{{end}}
{{else}}<ul class="price-starting">{{range .Starting}}<li>{{.}}</li>{{else}}<li>Usage-based pricing — see all specifications</li>{{end}}</ul><a href="/pricing#{{.Anchor}}">View models and all specifications</a>{{end}}</article>{{else}}<p>No public models are currently available. Please check again later.</p>{{end}}
{{if not .Detailed}}</div>{{end}}</section>`))

// Public HTML uses the same guest projection as the API, never the caller's cookie or account group.
func (s *Service) PublicModelCatalogHTML(detailed bool) (string, error) {
	catalog, err := s.ModelCatalogForGuest()
	if err != nil {
		return "", err
	}
	return renderPublicModelCatalog(catalog, detailed, time.Now().UTC())
}

func publicCredits(value int64) string {
	return strconv.FormatFloat(float64(value)/1_000_000, 'f', -1, 64)
}

func publicTierSpec(t PublicChannelModelPriceTier) string {
	keys := make([]string, 0, len(t.Selector))
	for k, v := range t.Selector {
		if v != "" && v != "*" {
			keys = append(keys, k)
		}
	}
	sort.Strings(keys)
	parts := []string{}
	for _, k := range keys {
		parts = append(parts, k+"="+t.Selector[k])
	}
	if t.Resolution != "" && t.Resolution != "*" && t.Selector["resolution"] == "" && t.Selector["vquality"] == "" {
		parts = append(parts, t.Resolution)
	}
	if t.VideoSeconds > 0 {
		parts = append(parts, fmt.Sprintf("%d seconds", t.VideoSeconds))
	}
	if len(parts) == 0 {
		return "All supported specifications"
	}
	return strings.Join(parts, " · ")
}

func publicTierPrice(t PublicChannelModelPriceTier, reference bool, outputOnly bool) string {
	var value string
	switch t.BillingMode {
	case "per_second":
		value = publicCredits(t.UnitPriceMicrocredits) + " credits / generated second"
	case "fixed_request":
		value = publicCredits(t.UnitPriceMicrocredits) + " credits / request"
	case "token":
		value = fmt.Sprintf("Per million tokens: input %s / output %s / cache read %s / cache write %s credits", publicCredits(t.InputTokenPriceMicrocredits), publicCredits(t.OutputTokenPriceMicrocredits), publicCredits(t.CachedTokenPriceMicrocredits), publicCredits(t.CacheWriteTokenPriceMicrocredits))
		if len(t.TokenPriceRules) > 0 {
			value += ". Context/time-dependent pricing applies; check the live marketplace and final quote."
		}
	case "image_usage":
		if t.ImagePricing == nil {
			return "Usage-based — request a quote before generating"
		}
		p := t.ImagePricing
		value = fmt.Sprintf("Input: %s credits / image after %d free input images. Output:", publicCredits(p.InputPriceMicrocredits), p.FreeInputImages)
		for _, tier := range p.OutputTiers {
			bound := fmt.Sprintf("up to %d pixels", tier.MaxPixels)
			if tier.MaxPixels == 0 {
				bound = "remaining supported sizes"
			}
			value += fmt.Sprintf(" %s — %s credits / image;", bound, publicCredits(tier.UnitPriceMicrocredits))
		}
	default:
		return "Usage-based — request a quote before generating"
	}
	if reference && (t.BillingMode == "per_second" || t.BillingMode == "fixed_request") {
		unit := "request"
		if t.BillingMode == "per_second" {
			unit = "billable second (includes reference-video duration)"
			if outputOnly {
				unit = "generated second"
				value = "Without reference video: " + value
			}
		}
		value += ". With reference video: " + publicCredits(t.ReferenceVideoUnitPriceMicrocredits) + " credits / " + unit
	}
	return value
}

func renderPublicModelCatalog(catalog *ModelCatalogResponse, detailed bool, now time.Time) (string, error) {
	page := publicPricePage{Detailed: detailed, Updated: now.Format("2006-01-02 15:04 UTC")}
	groups := map[string]int{}
	minimums := []map[string]int64{}
	for _, channel := range catalog.Channels {
		for _, m := range channel.Models {
			if !m.Available || len(m.PriceTiers) == 0 {
				continue
			}
			name := m.DisplayName
			if name == "" {
				name = m.ModelKey
			}
			key := m.Capability + ":" + name
			index, ok := groups[key]
			if !ok {
				index = len(page.Families)
				groups[key] = index
				page.Families = append(page.Families, publicPriceFamily{Name: name, Capability: m.Capability, Anchor: "family-" + fmt.Sprintf("%x", []byte(key))})
				minimums = append(minimums, map[string]int64{})
			}
			item := publicPricedModel{ID: m.ModelKey, Name: name, Description: m.Description}
			video, _ := m.CapabilityConfig["video"].(map[string]any)
			references, _ := video["references"].(map[string]any)
			for _, tier := range m.PriceTiers {
				item.Rows = append(item.Rows, publicPriceRow{Spec: publicTierSpec(tier), Price: publicTierPrice(tier, m.ReferenceVideoBilling, references["billingMode"] == "output_seconds_by_reference")})
				for _, rule := range tier.TokenPriceRules {
					if rule.Enabled {
						upper := strconv.FormatInt(rule.MaxInputTokens, 10)
						if rule.MaxInputTokens == 0 {
							upper = "unlimited"
						}
						spec := fmt.Sprintf("%s · Conditional rule: weekdays %v (Mon=1), %s–%s UTC+08:00; input tokens [%d, %s). First matching rule applies.", publicTierSpec(tier), rule.Weekdays, rule.Start, rule.End, rule.MinInputTokens, upper)
						price := fmt.Sprintf("Per million tokens: input %s / output %s / cache read %s / cache write %s credits", publicCredits(rule.InputTokenPriceMicrocredits), publicCredits(rule.OutputTokenPriceMicrocredits), publicCredits(rule.CachedTokenPriceMicrocredits), publicCredits(rule.CacheWriteTokenPriceMicrocredits))
						item.Rows = append(item.Rows, publicPriceRow{Spec: spec, Price: price})
					}
				}
				// Only like-for-like units are ranked; usage/token rates are not flattened into a request price.
				if tier.BillingMode == "per_second" || tier.BillingMode == "fixed_request" {
					if old, ok := minimums[index][tier.BillingMode]; !ok || tier.UnitPriceMicrocredits < old {
						minimums[index][tier.BillingMode] = tier.UnitPriceMicrocredits
					}
				}
			}
			page.Families[index].Models = append(page.Families[index].Models, item)
		}
	}
	for i := range page.Families {
		for _, mode := range []string{"per_second", "fixed_request"} {
			if price, ok := minimums[i][mode]; ok {
				unit := "request"
				if mode == "per_second" {
					unit = "generated second"
				}
				page.Families[i].Starting = append(page.Families[i].Starting, "From "+publicCredits(price)+" credits / "+unit)
			}
		}
	}
	var output bytes.Buffer
	err := publicPriceTemplate.Execute(&output, page)
	return output.String(), err
}
