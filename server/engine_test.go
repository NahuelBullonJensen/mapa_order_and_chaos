package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func intPtr(v int) *int       { return &v }
func strPtr(v string) *string { return &v }

func exampleRules() []RuleInput {
	return []RuleInput{
		{
			ID: 1, Layer: 1, ZOrder: 1, Enabled: true,
			TargetKind: "T", TargetLevel: 3,
			FillColor: "#1d4ed8", FillOpacity: 0.45,
			LabelText: "CAOS", TextColor: "#e2e8f0",
		},
		{
			ID: 2, Layer: 2, ZOrder: 2, Enabled: true,
			TargetKind: "H", TargetLevel: 1,
			ParentLevel: intPtr(3), ParentKind: strPtr("T"),
			FillColor: "#ef4444", FillOpacity: 0.78,
			LabelText: "ORDEN", TextColor: "#ffffff",
		},
	}
}

func TestExactTileAndMetaCountsLevels0To8(t *testing.T) {
	eng := NewHatEngine()

	expectedTiles := []int64{
		4, 25, 169, 1156, 7921, 54289, 372100, 2550409, 17480761,
	}
	for lv := 0; lv <= MaxLevel; lv++ {
		lm := eng.LevelMetas[lv]
		if lm.TileCount != expectedTiles[lv] {
			t.Fatalf("Level %d tile count mismatch: got %d, want %d", lv, lm.TileCount, expectedTiles[lv])
		}
		metaSum := lm.TileMetaTotals[0] + lm.TileMetaTotals[1] + lm.TileMetaTotals[2] + lm.TileMetaTotals[3]
		if metaSum != lm.TileCount {
			t.Fatalf("Level %d TileMetaTotals sum mismatch: got %d, want %d", lv, metaSum, lm.TileCount)
		}
		t.Logf("Level %d: %d tiles, grids=%v, bounds=[%.1f..%.1f, %.1f..%.1f]",
			lv, lm.TileCount, lm.GridCounts, lm.Bounds.MinX, lm.Bounds.MaxX, lm.Bounds.MinY, lm.Bounds.MaxY)
	}

	// Verify Level 7 & Level 8 grid counts
	wantGrid7 := [5]int64{974170, 142129, 20737, 3025, 442}
	if eng.LevelMetas[7].GridCounts != wantGrid7 {
		t.Fatalf("Level 7 grid counts mismatch: got %v, want %v", eng.LevelMetas[7].GridCounts, wantGrid7)
	}
	wantGrid8 := [5]int64{6677056, 974170, 142129, 20737, 3025}
	if eng.LevelMetas[8].GridCounts != wantGrid8 {
		t.Fatalf("Level 8 grid counts mismatch: got %v, want %v", eng.LevelMetas[8].GridCounts, wantGrid8)
	}

	// Ensure Level 8 bounds fit comfortably inside quadtree root [-8192, +8192]
	b8 := eng.LevelMetas[8].Bounds
	if b8.MinX < WorldOrigin || b8.MaxX > WorldOrigin+BaseTileWorld ||
		b8.MinY < WorldOrigin || b8.MaxY > WorldOrigin+BaseTileWorld {
		t.Fatalf("Level 8 bounds %+v exceed quadtree root [%f, %f]", b8, WorldOrigin, WorldOrigin+BaseTileWorld)
	}
}

func TestExactRuleEvaluationsLevels4To8(t *testing.T) {
	eng := NewHatEngine()
	rs := BuildEvaluatedRuleset(eng, exampleRules())

	cases := []struct {
		lv          int
		wantT3Eff   int64
		wantT3Tiles int64
		wantH1Eff   int64
		wantH1Tiles int64
	}{
		{4, 1, 94, 3, 75},
		{6, 22, 2068, 66, 1650},
		{7, 147, 13818, 441, 11025},
		{8, 1009, 94846, 3027, 75675},
	}

	for _, tc := range cases {
		entries := EvaluateRulesForLevel(eng, rs, tc.lv, eng.LevelMetas[tc.lv].TileCount)
		if len(entries) != 2 {
			t.Fatalf("Level %d expected 2 entries, got %d", tc.lv, len(entries))
		}
		if entries[0].EffectiveCount != tc.wantT3Eff || entries[0].EffectiveTileCount != tc.wantT3Tiles {
			t.Fatalf("Level %d T3 mismatch: got (%d / %d), want (%d / %d)",
				tc.lv, entries[0].EffectiveCount, entries[0].EffectiveTileCount, tc.wantT3Eff, tc.wantT3Tiles)
		}
		if entries[1].EffectiveCount != tc.wantH1Eff || entries[1].EffectiveTileCount != tc.wantH1Tiles {
			t.Fatalf("Level %d H1 mismatch: got (%d / %d), want (%d / %d)",
				tc.lv, entries[1].EffectiveCount, entries[1].EffectiveTileCount, tc.wantH1Eff, tc.wantH1Tiles)
		}
	}
}

func parseHvt1ForTest(t *testing.T, data []byte) (flags uint32, instCnt, proxyCnt uint32, gridCnts [5]uint32, ruleCnt, baseMetaCnt, buildUs uint32) {
	t.Helper()
	if len(data) < 64 {
		t.Fatalf("HVT1 packet too small: %d bytes", len(data))
	}
	readU32 := func(off int) uint32 {
		return binary.LittleEndian.Uint32(data[off : off+4])
	}
	magic := readU32(0)
	if magic != HvtMagic {
		t.Fatalf("bad magic: got 0x%x, want 0x%x", magic, HvtMagic)
	}
	flags = readU32(4)
	instCnt = readU32(24)
	proxyCnt = readU32(28)
	for i := 0; i < 5; i++ {
		gridCnts[i] = readU32(32 + i*4)
	}
	ruleCnt = readU32(52)
	baseMetaCnt = readU32(56)
	buildUs = readU32(60)

	cursor := 64
	if (flags & 1) != 0 {
		cursor += int(instCnt) * 8 * 4
	} else {
		cursor += int(proxyCnt) * 3 * 4
	}
	for i := 0; i < 5; i++ {
		cursor += int(gridCnts[i]) * 5 * 4
	}
	if baseMetaCnt > 0 {
		cursor += int(baseMetaCnt) * (1 + 2 + 4 + 1) * 4
	}
	for r := 0; r < int(ruleCnt); r++ {
		if cursor+24 > len(data) {
			t.Fatalf("truncated rule header %d", r)
		}
		polyVerts := readU32(cursor + 4)
		edgeSegs := readU32(cursor + 8)
		textCnt := readU32(cursor + 12)
		totalEc := readU32(cursor + 16)
		cursor += 24
		cursor += int(polyVerts)*2*4 + int(edgeSegs)*5*4
		if textCnt > 0 {
			cursor += int(textCnt)*4 + int(textCnt)*2*4 + int(textCnt)*4*4 + (int(textCnt)+1)*4 + int(totalEc)*3*4
		}
	}
	if cursor != len(data) {
		t.Fatalf("HVT1 length mismatch: parsed %d, actual %d", cursor, len(data))
	}
	return
}

func TestVectorTilesLevel8OverviewAndLeaf(t *testing.T) {
	eng := NewHatEngine()
	rs := BuildEvaluatedRuleset(eng, exampleRules())

	// Center tile across zoom levels z=1..9 at Level 8
	for z := 1; z <= 9; z++ {
		cx := (1<<z)/2 - 1
		cy := (1<<z)/2 - 1
		b, us := BuildVectorTile(eng, 8, z, cx, cy, rs, 1.0)
		f, ic, pc, gc, rc, bc, _ := parseHvt1ForTest(t, b)
		if len(b) >= 750*1024 {
			t.Fatalf("Level 8 z=%d tile too large: %d bytes", z, len(b))
		}
		if z >= 8 && ((f&1) == 0 || ic == 0 || bc == 0) {
			t.Fatalf("expected leaf mode with hats & baseMetas at Lv8 z=%d", z)
		}
		if z < 8 && ((f&1) != 0 || pc == 0 || rc != 2) {
			t.Fatalf("expected proxy mode & 2 rules at Lv8 z=%d (flags=%d proxy=%d rules=%d)", z, f, pc, rc)
		}
		t.Logf("Level 8 z=%d (%d,%d): %d bytes, hats=%d, proxyVerts=%d, grids=%v, build=%d us",
			z, cx, cy, len(b), ic, pc, gc, us)
	}
}

func TestHTTPAPI(t *testing.T) {
	srv := NewServer("..")
	ts := httptest.NewServer(srv)
	defer ts.Close()

	// 1) /api/info
	res, err := http.Get(ts.URL + "/api/info")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		t.Fatalf("/api/info status %d", res.StatusCode)
	}
	var info struct {
		OK       bool        `json:"ok"`
		MaxLevel int         `json:"maxLevel"`
		Levels   []LevelMeta `json:"levels"`
	}
	if err := json.NewDecoder(res.Body).Decode(&info); err != nil {
		t.Fatal(err)
	}
	if !info.OK || info.MaxLevel != 8 || len(info.Levels) != 9 || info.Levels[8].TileCount != 17480761 {
		t.Fatalf("bad /api/info response: %+v", info.MaxLevel)
	}

	// 2) /api/rules
	body, _ := json.Marshal(map[string]any{
		"level":        8,
		"visibleCount": 17480761,
		"rules":        exampleRules(),
	})
	res2, err := http.Post(ts.URL+"/api/rules", "application/json", bytes.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	defer res2.Body.Close()
	var ruleResp struct {
		RulesHash string          `json:"rulesHash"`
		Entries   []RuleEvalEntry `json:"entries"`
	}
	if err := json.NewDecoder(res2.Body).Decode(&ruleResp); err != nil {
		t.Fatal(err)
	}
	if ruleResp.RulesHash == "" || ruleResp.RulesHash == "none" || len(ruleResp.Entries) != 2 ||
		ruleResp.Entries[0].EffectiveCount != 1009 || ruleResp.Entries[1].EffectiveCount != 3027 {
		t.Fatalf("unexpected /api/rules response: %+v", ruleResp)
	}

	// 3) /api/tile (miss then hit)
	tileURL := ts.URL + "/api/tile?level=8&z=8&x=127&y=127&rulesHash=" + ruleResp.RulesHash + "&ratio=1"
	res3, err := http.Get(tileURL)
	if err != nil {
		t.Fatal(err)
	}
	if res3.StatusCode != 200 || res3.Header.Get("X-Tile-Cache") != "MISS" {
		t.Fatalf("expected 200 MISS, got %d %s", res3.StatusCode, res3.Header.Get("X-Tile-Cache"))
	}
	res3.Body.Close()

	res4, err := http.Get(tileURL)
	if err != nil {
		t.Fatal(err)
	}
	if res4.StatusCode != 200 || res4.Header.Get("X-Tile-Cache") != "HIT" {
		t.Fatalf("expected 200 HIT, got %d %s", res4.StatusCode, res4.Header.Get("X-Tile-Cache"))
	}
	res4.Body.Close()

	// 4) /favicon.ico -> 204
	resFav, err := http.Get(ts.URL + "/favicon.ico")
	if err != nil {
		t.Fatal(err)
	}
	resFav.Body.Close()
	if resFav.StatusCode != 204 {
		t.Fatalf("expected 204 for favicon, got %d", resFav.StatusCode)
	}
}
