package main

import (
	"container/list"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"math"
	"sort"
	"strings"
	"sync"
)

type RuleInput struct {
	ID          int     `json:"id"`
	Layer       int     `json:"layer"`
	ZOrder      float64 `json:"zOrder"`
	Enabled     bool    `json:"enabled"`
	TargetKind  string  `json:"targetKind"`
	TargetLevel int     `json:"targetLevel"`
	ParentLevel *int    `json:"parentLevel"`
	ParentKind  *string `json:"parentKind"`
	FillColor   string  `json:"fillColor"`
	FillOpacity float64 `json:"fillOpacity"`
	LabelText   string  `json:"labelText"`
	TextColor   string  `json:"textColor"`
}

type NormalizedRule struct {
	ID             int
	Layer          int
	ZOrder         float64
	OrigIdx        int
	Enabled        bool
	TargetKindCode uint8
	TargetLevel    int
	ParentLevel    int // -1 if none
	ParentKindCode uint8
	WantPoly       bool
	WantText       bool
}

type RuleCounts struct {
	RawCount           int64
	EffectiveCount     int64
	EffectiveTileCount int64
}

type RuleEvalEntry struct {
	RuleID             int   `json:"ruleId"`
	RawCount           int64 `json:"rawCount"`
	EffectiveCount     int64 `json:"effectiveCount"`
	CoveredCount       int64 `json:"coveredCount"`
	EffectiveTileCount int64 `json:"effectiveTileCount"`
}

type TemplateRuleHit struct {
	RuleIdx     int
	TargetLevel int
	LocalMetaID uint32
	Verts       [6]Pt
	VertCount   int
	Center      Pt
	Radius      float64
}

type EvaluatedRuleset struct {
	Hash              string
	Rules             []NormalizedRule
	TemplateStats     [4][]RuleCounts        // [kind4][ruleIdx]
	TemplateHits      [4][][]TemplateRuleHit // [kind4][ruleIdx][]hit
	TemplateHasAnyHit [4]bool
}

func parseKindStr(s string) uint8 {
	switch strings.ToUpper(strings.TrimSpace(s)) {
	case "H":
		return KindH
	case "T":
		return KindT
	case "P":
		return KindP
	case "F":
		return KindF
	default:
		return KindAny
	}
}

func normalizeRules(rules []RuleInput) []NormalizedRule {
	out := make([]NormalizedRule, len(rules))
	for i, r := range rules {
		pLv := -1
		pKind := KindAny
		if r.ParentLevel != nil && *r.ParentLevel > r.TargetLevel && *r.ParentLevel <= MaxGridLevel {
			pLv = *r.ParentLevel
			if r.ParentKind != nil {
				pKind = parseKindStr(*r.ParentKind)
			}
		}
		lbl := strings.TrimSpace(strings.ToUpper(r.LabelText))
		out[i] = NormalizedRule{
			ID:             r.ID,
			Layer:          r.Layer,
			ZOrder:         r.ZOrder,
			OrigIdx:        i,
			Enabled:        r.Enabled,
			TargetKindCode: parseKindStr(r.TargetKind),
			TargetLevel:    r.TargetLevel,
			ParentLevel:    pLv,
			ParentKindCode: pKind,
			WantPoly:       r.FillOpacity > 0,
			WantText:       lbl != "",
		}
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if a.Layer != b.Layer {
			return a.Layer < b.Layer
		}
		if a.ZOrder != b.ZOrder {
			return a.ZOrder < b.ZOrder
		}
		return a.OrigIdx < b.OrigIdx
	})
	return out
}

func RulesHash(rules []RuleInput) string {
	norm := normalizeRules(rules)
	anyEnabled := false
	for _, r := range norm {
		if r.Enabled {
			anyEnabled = true
			break
		}
	}
	if !anyEnabled {
		return "none"
	}
	type canonicalRule struct {
		ID  int  `json:"id"`
		En  bool `json:"en"`
		TK  uint8 `json:"tk"`
		TL  int  `json:"tl"`
		PL  int  `json:"pl"`
		PK  uint8 `json:"pk"`
		WP  bool `json:"wp"`
		WT  bool `json:"wt"`
	}
	canon := make([]canonicalRule, len(norm))
	for i, r := range norm {
		canon[i] = canonicalRule{
			ID: r.ID, En: r.Enabled, TK: r.TargetKindCode, TL: r.TargetLevel,
			PL: r.ParentLevel, PK: r.ParentKindCode, WP: r.WantPoly, WT: r.WantText,
		}
	}
	b, _ := json.Marshal(canon)
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:8])
}

func BuildEvaluatedRuleset(eng *HatEngine, rules []RuleInput) *EvaluatedRuleset {
	hash := RulesHash(rules)
	norm := normalizeRules(rules)
	rs := &EvaluatedRuleset{
		Hash:  hash,
		Rules: norm,
	}
	nRules := len(norm)
	if nRules == 0 || hash == "none" {
		return rs
	}

	for k4 := 0; k4 < 4; k4++ {
		t4 := eng.Templates4[k4]
		stats := make([]RuleCounts, nRules)
		hits := make([][]TemplateRuleHit, nRules)

		var topRule [5][]int32
		var effWon [5][]bool
		for lv := 0; lv <= MaxGridLevel; lv++ {
			mCount := len(t4.Metas[lv])
			topRule[lv] = make([]int32, mCount)
			effWon[lv] = make([]bool, mCount)
			for i := range topRule[lv] {
				topRule[lv][i] = -1
			}
		}

		// 1) Match metatiles per rule in ascending render order
		for rIdx, r := range norm {
			if !r.Enabled || r.TargetLevel < 0 || r.TargetLevel > MaxGridLevel {
				continue
			}
			metas := t4.Metas[r.TargetLevel]
			hasParent := r.ParentLevel >= 0 && r.ParentLevel <= MaxGridLevel
			for mID, meta := range metas {
				if r.TargetKindCode != KindAny && meta.Kind != r.TargetKindCode {
					continue
				}
				if hasParent {
					ak := meta.AncKinds[r.ParentLevel]
					if ak == 0 {
						continue
					}
					if r.ParentKindCode != KindAny && ak != r.ParentKindCode {
						continue
					}
				}
				stats[rIdx].RawCount++
				topRule[r.TargetLevel][mID] = int32(rIdx)
			}
		}

		// 2) Single pass over template tiles for strict layer precedence
		for tIdx := 0; tIdx < t4.TileCount; tIdx++ {
			anc := t4.TileAncestors[tIdx]
			bestR := int32(-1)
			for lv := 0; lv <= MaxGridLevel; lv++ {
				mid := anc[lv]
				if mid >= 0 {
					rIdx := topRule[lv][mid]
					if rIdx > bestR {
						bestR = rIdx
					}
				}
			}
			if bestR >= 0 {
				stats[bestR].EffectiveTileCount++
				winLv := norm[bestR].TargetLevel
				winMid := anc[winLv]
				if winMid >= 0 && !effWon[winLv][winMid] {
					effWon[winLv][winMid] = true
					stats[bestR].EffectiveCount++
				}
			}
		}

		// 3) Collect winning hits per rule for fast spatial lookup in BuildVectorTile
		anyHit := false
		for lv := 0; lv <= MaxGridLevel; lv++ {
			metas := t4.Metas[lv]
			won := effWon[lv]
			tops := topRule[lv]
			for mID, ok := range won {
				if !ok {
					continue
				}
				rIdx := tops[mID]
				if rIdx >= 0 {
					anyHit = true
					meta := metas[mID]
					hits[rIdx] = append(hits[rIdx], TemplateRuleHit{
						RuleIdx:     int(rIdx),
						TargetLevel: lv,
						LocalMetaID: meta.LocalID,
						Verts:       meta.Verts,
						VertCount:   meta.VertLen,
						Center:      meta.Centroid,
						Radius:      meta.Radius,
					})
				}
			}
		}

		rs.TemplateStats[k4] = stats
		rs.TemplateHits[k4] = hits
		rs.TemplateHasAnyHit[k4] = anyHit
	}

	return rs
}

type SmallLevelRuleGeom struct {
	RuleIdx   int
	RuleID    int
	PolyVerts []float32
	EdgeSegs  []float32
	MetaIDs   []uint32
	Centroids []float32
	BBoxes    []float32
	EC        []float32
	ECOffsets []int32
}

// EvaluateSmallLevel runs exact rule evaluation on SmallLevels[0..4] up to visibleCount.
func EvaluateSmallLevel(sl *SmallLevel, norm []NormalizedRule, visibleCount int) ([]RuleEvalEntry, []SmallLevelRuleGeom) {
	nRules := len(norm)
	entries := make([]RuleEvalEntry, nRules)
	geoms := make([]SmallLevelRuleGeom, nRules)
	for i, r := range norm {
		entries[i].RuleID = r.ID
		geoms[i].RuleIdx = i
		geoms[i].RuleID = r.ID
		geoms[i].ECOffsets = []int32{0}
	}
	if nRules == 0 {
		return entries, geoms
	}

	count := visibleCount
	if count > sl.TileCount {
		count = sl.TileCount
	}
	if count < 0 {
		count = 0
	}

	var topRule [5][]int32
	var effWon [5][]bool
	for lv := 0; lv <= MaxGridLevel; lv++ {
		mCount := int(sl.Metas[lv].Count)
		topRule[lv] = make([]int32, mCount)
		effWon[lv] = make([]bool, mCount)
		for i := range topRule[lv] {
			topRule[lv][i] = -1
		}
	}

	for rIdx, r := range norm {
		if !r.Enabled || r.TargetLevel < 0 || r.TargetLevel > MaxGridLevel {
			continue
		}
		meta := &sl.Metas[r.TargetLevel]
		M := int(meta.Count)
		hasParent := r.ParentLevel >= 0 && r.ParentLevel <= MaxGridLevel
		for mID := 0; mID < M; mID++ {
			if int(meta.MaxTileIndex[mID]) >= count {
				continue
			}
			if r.TargetKindCode != KindAny && meta.Kind[mID] != r.TargetKindCode {
				continue
			}
			if hasParent {
				ak := meta.AncKinds[mID][r.ParentLevel]
				if ak == 0 {
					continue
				}
				if r.ParentKindCode != KindAny && ak != r.ParentKindCode {
					continue
				}
			}
			entries[rIdx].RawCount++
			topRule[r.TargetLevel][mID] = int32(rIdx)
		}
	}

	for tIdx := 0; tIdx < count; tIdx++ {
		anc := sl.TileAncestors[tIdx]
		bestR := int32(-1)
		for lv := 0; lv <= MaxGridLevel; lv++ {
			mid := anc[lv]
			if mid >= 0 {
				rIdx := topRule[lv][mid]
				if rIdx > bestR {
					bestR = rIdx
				}
			}
		}
		if bestR >= 0 {
			entries[bestR].EffectiveTileCount++
			winLv := norm[bestR].TargetLevel
			winMid := anc[winLv]
			if winMid >= 0 && !effWon[winLv][winMid] {
				effWon[winLv][winMid] = true
				entries[bestR].EffectiveCount++
			}
		}
	}

	for i := range entries {
		if entries[i].RawCount > entries[i].EffectiveCount {
			entries[i].CoveredCount = entries[i].RawCount - entries[i].EffectiveCount
		}
	}

	for lv := 0; lv <= MaxGridLevel; lv++ {
		meta := &sl.Metas[lv]
		M := int(meta.Count)
		won := effWon[lv]
		tops := topRule[lv]
		for mID := 0; mID < M; mID++ {
			if !won[mID] {
				continue
			}
			rIdx := int(tops[mID])
			if rIdx < 0 {
				continue
			}
			r := norm[rIdx]
			g := &geoms[rIdx]
			nv := int(meta.VertCount[mID])
			if r.WantPoly && nv >= 3 {
				x0 := float32(meta.Verts[mID][0].X)
				y0 := float32(meta.Verts[mID][0].Y)
				for k := 1; k+1 < nv; k++ {
					g.PolyVerts = append(g.PolyVerts,
						x0, y0,
						float32(meta.Verts[mID][k].X), float32(meta.Verts[mID][k].Y),
						float32(meta.Verts[mID][k+1].X), float32(meta.Verts[mID][k+1].Y),
					)
				}
				for e := 0; e < nv; e++ {
					ne := (e + 1) % nv
					g.EdgeSegs = append(g.EdgeSegs,
						float32(meta.Verts[mID][e].X), float32(meta.Verts[mID][e].Y),
						float32(meta.Verts[mID][ne].X), float32(meta.Verts[mID][ne].Y),
						0,
					)
				}
			}
			if r.WantText {
				g.MetaIDs = append(g.MetaIDs, uint32(mID))
				g.Centroids = append(g.Centroids, meta.Centroids[mID][0], meta.Centroids[mID][1])
				bb := meta.BBoxes[mID]
				g.BBoxes = append(g.BBoxes, bb[0], bb[1], bb[2], bb[3])
				g.EC = append(g.EC, meta.EC[mID]...)
				prevOff := g.ECOffsets[len(g.ECOffsets)-1]
				g.ECOffsets = append(g.ECOffsets, prevOff+int32(nv))
			}
		}
	}

	return entries, geoms
}

func EvaluateRulesForLevel(eng *HatEngine, rs *EvaluatedRuleset, level int, visibleCount int64) []RuleEvalEntry {
	if level < 0 {
		level = 0
	}
	if level > MaxLevel {
		level = MaxLevel
	}
	nRules := len(rs.Rules)
	if nRules == 0 {
		return []RuleEvalEntry{}
	}
	totalTiles := eng.LevelMetas[level].TileCount
	if visibleCount <= 0 || visibleCount > totalTiles {
		visibleCount = totalTiles
	}

	if level <= MaxGridLevel {
		entries, _ := EvaluateSmallLevel(eng.SmallLevels[level], rs.Rules, int(visibleCount))
		return entries
	}

	// Exact counts from canonical Level-4 templates summed over LevelMetas[level].Lv4Counts
	entries := make([]RuleEvalEntry, nRules)
	ratio := float64(visibleCount) / float64(totalTiles)
	partial := visibleCount < totalTiles
	lv4Counts := eng.LevelMetas[level].Lv4Counts

	for rIdx, r := range rs.Rules {
		entries[rIdx].RuleID = r.ID
		var raw, eff, effTiles int64
		for k4 := 0; k4 < 4; k4++ {
			cnt := lv4Counts[k4]
			if cnt == 0 || len(rs.TemplateStats[k4]) == 0 {
				continue
			}
			st := rs.TemplateStats[k4][rIdx]
			raw += cnt * st.RawCount
			eff += cnt * st.EffectiveCount
			effTiles += cnt * st.EffectiveTileCount
		}
		if partial {
			raw = int64(math.Round(float64(raw) * ratio))
			eff = int64(math.Round(float64(eff) * ratio))
			effTiles = int64(math.Round(float64(effTiles) * ratio))
			if eff > raw {
				eff = raw
			}
		}
		entries[rIdx].RawCount = raw
		entries[rIdx].EffectiveCount = eff
		if raw > eff {
			entries[rIdx].CoveredCount = raw - eff
		}
		entries[rIdx].EffectiveTileCount = effTiles
	}
	return entries
}

// RulesCache stores compiled EvaluatedRuleset entries keyed by RulesHash.
type RulesCache struct {
	mu      sync.RWMutex
	cap     int
	entries map[string]*list.Element
	order   *list.List
}

type rulesCacheItem struct {
	hash string
	val  *EvaluatedRuleset
}

func NewRulesCache(capacity int) *RulesCache {
	return &RulesCache{
		cap:     capacity,
		entries: make(map[string]*list.Element),
		order:   list.New(),
	}
}

func (c *RulesCache) Get(hash string) *EvaluatedRuleset {
	if hash == "" || hash == "none" {
		return nil
	}
	c.mu.RLock()
	el, ok := c.entries[hash]
	c.mu.RUnlock()
	if !ok {
		return nil
	}
	c.mu.Lock()
	c.order.MoveToFront(el)
	c.mu.Unlock()
	return el.Value.(*rulesCacheItem).val
}

func (c *RulesCache) PutOrGet(eng *HatEngine, rules []RuleInput) *EvaluatedRuleset {
	hash := RulesHash(rules)
	if hash == "none" {
		return &EvaluatedRuleset{Hash: "none"}
	}
	if existing := c.Get(hash); existing != nil {
		return existing
	}
	built := BuildEvaluatedRuleset(eng, rules)
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.entries[hash]; ok {
		c.order.MoveToFront(el)
		return el.Value.(*rulesCacheItem).val
	}
	el := c.order.PushFront(&rulesCacheItem{hash: hash, val: built})
	c.entries[hash] = el
	for c.order.Len() > c.cap {
		oldest := c.order.Back()
		if oldest == nil {
			break
		}
		c.order.Remove(oldest)
		delete(c.entries, oldest.Value.(*rulesCacheItem).hash)
	}
	return built
}
