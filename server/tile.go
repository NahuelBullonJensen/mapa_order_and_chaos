package main

import (
	"bytes"
	"container/list"
	"encoding/binary"
	"fmt"
	"math"
	"sync"
	"time"
)

const (
	BaseTileWorld      = 16384.0
	WorldOrigin        = -8192.0
	MaxZoom            = 10
	HvtMagic           = uint32(0x31545648) // "HVT1" little-endian
	MaxRuleTrisPerTile = 48000
)

func TileBounds(z, x, y int) (tx0, ty0, tx1, ty1 float64) {
	size := BaseTileWorld / float64(int(1)<<z)
	tx0 = WorldOrigin + float64(x)*size
	tx1 = tx0 + size
	ty0 = WorldOrigin + float64(y)*size
	ty1 = ty0 + size
	return
}

func StopLevelForTile(level, z int) int {
	if level <= MaxGridLevel {
		return -1
	}
	var stop int
	switch {
	case z >= 8:
		stop = -1
	case z == 7:
		stop = 0
	case z == 6:
		stop = 1
	case z == 4 || z == 5:
		stop = 2
	case z == 3:
		stop = 3
	default:
		stop = 4
	}
	if stop >= level {
		stop = level - 1
	}
	return stop
}

func minGridLevelForZoom(level, z int) int {
	if level <= MaxGridLevel {
		return 0
	}
	switch {
	case z >= 7:
		return 0
	case z == 6:
		return 1
	case z >= 4:
		return 2
	case z == 3:
		return 3
	default:
		return 4
	}
}

type tileRuleBuffer struct {
	RuleID    uint32
	PolyVerts []float32 // 2 floats per vert
	EdgeSegs  []float32 // 5 floats per seg
	MetaIDs   []uint32
	Centroids []float32
	BBoxes    []float32
	ECOffsets []int32
	EC        []float32
}

type tileBuildData struct {
	Level        int
	Z, X, Y      int
	IsLeafMode   bool
	TileInst     []float32
	ProxyVerts   []float32
	GridSegs     [5][]float32
	BaseMetaIDs  []uint32
	BaseMetaCen  []float32
	BaseMetaBox  []float32
	BaseMetaType []uint32
	RuleLayers   []tileRuleBuffer
}

func BuildVectorTile(eng *HatEngine, level, z, x, y int, ruleset *EvaluatedRuleset, visibleRatio float64) ([]byte, uint32) {
	tStart := time.Now()
	if level < 0 {
		level = 0
	}
	if level > MaxLevel {
		level = MaxLevel
	}
	if visibleRatio <= 0 || visibleRatio > 1.0 {
		visibleRatio = 1.0
	}

	tx0, ty0, tx1, ty1 := TileBounds(z, x, y)
	tileSize := tx1 - tx0
	margin := math.Max(2.5, tileSize*0.008)
	qx0, qy0, qx1, qy1 := tx0-margin, ty0-margin, tx1+margin, ty1+margin

	stopLevel := StopLevelForTile(level, z)
	tb := tileBuildData{
		Level:      level,
		Z:          z,
		X:          x,
		Y:          y,
		IsLeafMode: stopLevel < 0,
	}

	if ruleset != nil && len(ruleset.Rules) > 0 {
		tb.RuleLayers = make([]tileRuleBuffer, 0, len(ruleset.Rules))
	}

	if level <= MaxGridLevel {
		eng.fillSmallLevelTile(&tb, level, qx0, qy0, qx1, qy1, ruleset, visibleRatio)
	} else {
		eng.fillLargeLevelTile(&tb, level, z, stopLevel, tx0, ty0, tx1, ty1, qx0, qy0, qx1, qy1, ruleset, visibleRatio)
	}

	buildUs := uint32(time.Since(tStart).Microseconds())
	if buildUs == 0 {
		buildUs = 1
	}
	return encodeHvt1(&tb, buildUs), buildUs
}

func (eng *HatEngine) fillSmallLevelTile(
	tb *tileBuildData,
	level int,
	qx0, qy0, qx1, qy1 float64,
	ruleset *EvaluatedRuleset,
	visibleRatio float64,
) {
	sl := eng.SmallLevels[level]
	visCount := int(math.Round(visibleRatio * float64(sl.TileCount)))
	if visCount < 1 {
		visCount = 1
	}
	if visCount > sl.TileCount {
		visCount = sl.TileCount
	}

	// Copy visible tiles whose centroids/bboxes overlap tile bounds (small levels <= 7921 tiles)
	tb.TileInst = make([]float32, visCount*8)
	copy(tb.TileInst, sl.TileInstances[:visCount*8])

	for lv := 0; lv <= MaxGridLevel; lv++ {
		meta := &sl.Metas[lv]
		complete := sortSearchMaxTile(meta.SortedOrder, meta.MaxTileIndex, visCount)
		if complete > 0 {
			// Count total segments for first 'complete' metatiles
			segCount := 0
			for k := 0; k < complete; k++ {
				segCount += int(meta.VertCount[meta.SortedOrder[k]])
			}
			tb.GridSegs[lv] = sl.Metas[lv].GridSegs[:segCount*5]
		}
	}

	M0 := int(sl.Metas[0].Count)
	for i := 0; i < M0; i++ {
		if int(sl.Metas[0].MaxTileIndex[i]) >= visCount {
			continue
		}
		bb := sl.Metas[0].BBoxes[i]
		if float64(bb[1]) < qx0 || float64(bb[0]) > qx1 || float64(bb[3]) < qy0 || float64(bb[2]) > qy1 {
			continue
		}
		tb.BaseMetaIDs = append(tb.BaseMetaIDs, sl.BaseMetaIDs[i])
		tb.BaseMetaCen = append(tb.BaseMetaCen, sl.BaseMetaCentroid[i*2], sl.BaseMetaCentroid[i*2+1])
		tb.BaseMetaBox = append(tb.BaseMetaBox, bb[0], bb[1], bb[2], bb[3])
		tb.BaseMetaType = append(tb.BaseMetaType, sl.BaseMetaTypeCode[i])
	}

	if ruleset != nil && len(ruleset.Rules) > 0 {
		_, geoms := EvaluateSmallLevel(sl, ruleset.Rules, visCount)
		for i, r := range ruleset.Rules {
			if !r.Enabled {
				continue
			}
			g := geoms[i]
			if len(g.PolyVerts) == 0 && len(g.MetaIDs) == 0 {
				continue
			}
			tb.RuleLayers = append(tb.RuleLayers, tileRuleBuffer{
				RuleID:    uint32(r.ID),
				PolyVerts: g.PolyVerts,
				EdgeSegs:  g.EdgeSegs,
				MetaIDs:   g.MetaIDs,
				Centroids: g.Centroids,
				BBoxes:    g.BBoxes,
				ECOffsets: g.ECOffsets,
				EC:        g.EC,
			})
		}
	}
}

func sortSearchMaxTile(order, maxTile []int32, visCount int) int {
	lo, hi := 0, len(order)
	v := int32(visCount)
	for lo < hi {
		mid := (lo + hi) >> 1
		if maxTile[order[mid]] < v {
			lo = mid + 1
		} else {
			hi = mid
		}
	}
	return lo
}

func (eng *HatEngine) fillLargeLevelTile(
	tb *tileBuildData,
	level, z, stopLevel int,
	tx0, ty0, tx1, ty1 float64,
	qx0, qy0, qx1, qy1 float64,
	ruleset *EvaluatedRuleset,
	visibleRatio float64,
) {
	root := eng.LevelRoots[level][0]
	minGridLv := minGridLevelForZoom(level, z)
	partial := visibleRatio < 0.9999
	cutoffR := eng.LevelMetas[level].EffectiveRadius * math.Sqrt(visibleRatio)
	tileSize := tx1 - tx0
	minHitDiam := tileSize * 0.0005

	var ruleLayers []tileRuleBuffer
	if ruleset != nil && len(ruleset.Rules) > 0 {
		ruleLayers = make([]tileRuleBuffer, len(ruleset.Rules))
		for i, r := range ruleset.Rules {
			ruleLayers[i].RuleID = uint32(r.ID)
			ruleLayers[i].ECOffsets = []int32{0}
		}
	}

	var sv [8]Pt
	var metaBase [5]uint32

	var visit func(node *DAGNode, M Aff)
	visit = func(node *DAGNode, M Aff) {
		scale := affScale(M) * 1.000001
		bc := transPt(M, node.BoundCenter)
		rad := node.BoundRadius * scale

		if bc.X+rad < qx0 || bc.X-rad > qx1 || bc.Y+rad < qy0 || bc.Y-rad > qy1 {
			for lv := 0; lv <= MaxGridLevel; lv++ {
				metaBase[lv] += uint32(node.SubMetaCounts[lv])
			}
			return
		}
		if partial && math.Hypot(bc.X, bc.Y)-rad > cutoffR {
			for lv := 0; lv <= MaxGridLevel; lv++ {
				metaBase[lv] += uint32(node.SubMetaCounts[lv])
			}
			return
		}

		if node.IsLeaf {
			if tb.IsLeafMode {
				minX, maxX := math.Inf(1), math.Inf(-1)
				minY, maxY := math.Inf(1), math.Inf(-1)
				for _, p := range eng.HatOutline {
					vx := M[0]*p.X + M[1]*p.Y + M[2]
					vy := M[3]*p.X + M[4]*p.Y + M[5]
					if vx < minX {
						minX = vx
					}
					if vx > maxX {
						maxX = vx
					}
					if vy < minY {
						minY = vy
					}
					if vy > maxY {
						maxY = vy
					}
				}
				if maxX >= qx0 && minX <= qx1 && maxY >= qy0 && minY <= qy1 {
					tb.TileInst = append(tb.TileInst,
						float32(M[0]), float32(M[1]), float32(M[2]),
						float32(M[3]), float32(M[4]), float32(M[5]),
						float32(node.LabelCode), float32(node.MetaTypeCode),
					)
				}
			}
			return
		}

		lv := int(node.MetaLevel)

		// Rules fast spatial emission at Level 4
		if lv == 4 && ruleset != nil && len(ruleLayers) > 0 {
			k4 := kindCodeToIndex(node.MetaKindCode)
			if k4 >= 0 && ruleset.TemplateHasAnyHit[k4] {
				for rIdx, r := range ruleset.Rules {
					if !r.Enabled {
						continue
					}
					hits := ruleset.TemplateHits[k4][rIdx]
					if len(hits) == 0 {
						continue
					}
					buf := &ruleLayers[rIdx]
					if len(buf.PolyVerts)/6 >= MaxRuleTrisPerTile {
						continue
					}
					for hi := range hits {
						hit := &hits[hi]
						hc := transPt(M, hit.Center)
						hr := hit.Radius * scale
						if hr*2.0 < minHitDiam {
							continue
						}
						if hc.X+hr < qx0 || hc.X-hr > qx1 || hc.Y+hr < qy0 || hc.Y-hr > qy1 {
							continue
						}
						if partial && math.Hypot(hc.X, hc.Y) > cutoffR {
							continue
						}
						nv := hit.VertCount
						hMinX, hMaxX := math.Inf(1), math.Inf(-1)
						hMinY, hMaxY := math.Inf(1), math.Inf(-1)
						for i := 0; i < nv; i++ {
							tp := transPt(M, hit.Verts[i])
							sv[i] = tp
							if tp.X < hMinX {
								hMinX = tp.X
							}
							if tp.X > hMaxX {
								hMaxX = tp.X
							}
							if tp.Y < hMinY {
								hMinY = tp.Y
							}
							if tp.Y > hMaxY {
								hMaxY = tp.Y
							}
						}
						if hMaxX < qx0 || hMinX > qx1 || hMaxY < qy0 || hMinY > qy1 {
							continue
						}
						if r.WantPoly && nv >= 3 && len(buf.PolyVerts)/6 < MaxRuleTrisPerTile {
							x0, y0 := float32(sv[0].X), float32(sv[0].Y)
							for k := 1; k+1 < nv; k++ {
								buf.PolyVerts = append(buf.PolyVerts,
									x0, y0,
									float32(sv[k].X), float32(sv[k].Y),
									float32(sv[k+1].X), float32(sv[k+1].Y),
								)
							}
							for e := 0; e < nv; e++ {
								ne := (e + 1) % nv
								buf.EdgeSegs = append(buf.EdgeSegs,
									float32(sv[e].X), float32(sv[e].Y),
									float32(sv[ne].X), float32(sv[ne].Y),
									0,
								)
							}
						}
						if r.WantText {
							globalMetaID := metaBase[hit.TargetLevel] + hit.LocalMetaID
							cx, cy, ec := WriteConvexTextGeom(sv[:nv])
							buf.MetaIDs = append(buf.MetaIDs, globalMetaID)
							buf.Centroids = append(buf.Centroids, cx, cy)
							buf.BBoxes = append(buf.BBoxes, float32(hMinX), float32(hMaxX), float32(hMinY), float32(hMaxY))
							buf.EC = append(buf.EC, ec...)
							prevOff := buf.ECOffsets[len(buf.ECOffsets)-1]
							buf.ECOffsets = append(buf.ECOffsets, prevOff+int32(nv))
						}
					}
				}
			}
		}

		// Compute transformed shape if needed by Grid, BaseMeta, or Proxy
		needShape := lv >= 0 && lv <= MaxGridLevel && len(node.Shape) > 0 &&
			(lv >= minGridLv || (stopLevel < 0 && lv == 0) || (stopLevel >= 0 && lv == stopLevel))

		if needShape {
			nv := len(node.Shape)
			sMinX, sMaxX := math.Inf(1), math.Inf(-1)
			sMinY, sMaxY := math.Inf(1), math.Inf(-1)
			for i, p := range node.Shape {
				tp := transPt(M, p)
				sv[i] = tp
				if tp.X < sMinX {
					sMinX = tp.X
				}
				if tp.X > sMaxX {
					sMaxX = tp.X
				}
				if tp.Y < sMinY {
					sMinY = tp.Y
				}
				if tp.Y > sMaxY {
					sMaxY = tp.Y
				}
			}
			inTile := sMaxX >= qx0 && sMinX <= qx1 && sMaxY >= qy0 && sMinY <= qy1
			if inTile && lv >= minGridLv {
				mcode := float32(0)
				if lv == 0 {
					mcode = float32(KindToMetaType[node.MetaKindCode])
				}
				for e := 0; e < nv; e++ {
					ne := (e + 1) % nv
					tb.GridSegs[lv] = append(tb.GridSegs[lv],
						float32(sv[e].X), float32(sv[e].Y),
						float32(sv[ne].X), float32(sv[ne].Y),
						mcode,
					)
				}
			}
			if inTile && stopLevel < 0 && lv == 0 {
				cx, cy, _ := WriteConvexTextGeom(sv[:nv])
				tb.BaseMetaIDs = append(tb.BaseMetaIDs, metaBase[0])
				tb.BaseMetaCen = append(tb.BaseMetaCen, cx, cy)
				tb.BaseMetaBox = append(tb.BaseMetaBox, float32(sMinX), float32(sMaxX), float32(sMinY), float32(sMaxY))
				tb.BaseMetaType = append(tb.BaseMetaType, uint32(KindToMetaType[node.MetaKindCode]))
			}
			if stopLevel >= 0 && lv == stopLevel {
				if inTile && nv >= 3 {
					encodedKind := float32(KindToMetaType[node.MetaKindCode])
					if stopLevel > 0 {
						encodedKind += 4.0
					}
					x0, y0 := float32(sv[0].X), float32(sv[0].Y)
					for k := 1; k+1 < nv; k++ {
						tb.ProxyVerts = append(tb.ProxyVerts,
							x0, y0, encodedKind,
							float32(sv[k].X), float32(sv[k].Y), encodedKind,
							float32(sv[k+1].X), float32(sv[k+1].Y), encodedKind,
						)
					}
				}
				for k := 0; k <= MaxGridLevel; k++ {
					metaBase[k] += uint32(node.SubMetaCounts[k])
				}
				return
			}
		}

		// Account for self before descending children
		if lv >= 0 && lv <= MaxGridLevel && len(node.Shape) > 0 {
			metaBase[lv]++
		}
		for _, ch := range node.Children {
			visit(ch.Node, affMul(M, ch.T))
		}
	}

	visit(root, IdentAff)

	for i := range ruleLayers {
		rl := &ruleLayers[i]
		if len(rl.PolyVerts) > 0 || len(rl.MetaIDs) > 0 {
			tb.RuleLayers = append(tb.RuleLayers, *rl)
		}
	}
}

func encodeHvt1(tb *tileBuildData, buildUs uint32) []byte {
	var buf bytes.Buffer
	writeU32 := func(v uint32) {
		var b [4]byte
		binary.LittleEndian.PutUint32(b[:], v)
		buf.Write(b[:])
	}
	writeF32Slice := func(s []float32) {
		for _, f := range s {
			writeU32(math.Float32bits(f))
		}
	}
	writeU32Slice := func(s []uint32) {
		for _, v := range s {
			writeU32(v)
		}
	}
	writeI32Slice := func(s []int32) {
		for _, v := range s {
			writeU32(uint32(v))
		}
	}

	var flags uint32
	if tb.IsLeafMode {
		flags |= 1
	}

	// 16 * u32 = 64 byte header
	writeU32(HvtMagic)
	writeU32(flags)
	writeU32(uint32(tb.Level))
	writeU32(uint32(tb.Z))
	writeU32(uint32(int32(tb.X)))
	writeU32(uint32(int32(tb.Y)))
	writeU32(uint32(len(tb.TileInst) / 8))
	writeU32(uint32(len(tb.ProxyVerts) / 3))
	for lv := 0; lv <= MaxGridLevel; lv++ {
		writeU32(uint32(len(tb.GridSegs[lv]) / 5))
	}
	writeU32(uint32(len(tb.RuleLayers)))
	writeU32(uint32(len(tb.BaseMetaIDs)))
	writeU32(buildUs)

	if tb.IsLeafMode {
		writeF32Slice(tb.TileInst)
	} else {
		writeF32Slice(tb.ProxyVerts)
	}

	for lv := 0; lv <= MaxGridLevel; lv++ {
		writeF32Slice(tb.GridSegs[lv])
	}

	if len(tb.BaseMetaIDs) > 0 {
		writeU32Slice(tb.BaseMetaIDs)
		writeF32Slice(tb.BaseMetaCen)
		writeF32Slice(tb.BaseMetaBox)
		writeU32Slice(tb.BaseMetaType)
	}

	for i := range tb.RuleLayers {
		rl := &tb.RuleLayers[i]
		polyVertCount := uint32(len(rl.PolyVerts) / 2)
		edgeSegCount := uint32(len(rl.EdgeSegs) / 5)
		textCount := uint32(len(rl.MetaIDs))
		totalEcVerts := uint32(len(rl.EC) / 3)

		writeU32(rl.RuleID)
		writeU32(polyVertCount)
		writeU32(edgeSegCount)
		writeU32(textCount)
		writeU32(totalEcVerts)
		writeU32(0)

		writeF32Slice(rl.PolyVerts)
		writeF32Slice(rl.EdgeSegs)
		if textCount > 0 {
			writeU32Slice(rl.MetaIDs)
			writeF32Slice(rl.Centroids)
			writeF32Slice(rl.BBoxes)
			writeI32Slice(rl.ECOffsets)
			writeF32Slice(rl.EC)
		}
	}

	return buf.Bytes()
}

type TileKey struct {
	Level      int
	Z, X, Y    int
	RulesHash  string
	RatioMilli int
}

func (k TileKey) String() string {
	return fmt.Sprintf("%d:%d:%d:%d:%s:%d", k.Level, k.Z, k.X, k.Y, k.RulesHash, k.RatioMilli)
}

type tileCacheEntry struct {
	key     string
	data    []byte
	buildUs uint32
}

type TileLRU struct {
	mu       sync.Mutex
	maxCount int
	maxBytes int64
	curBytes int64
	entries  map[string]*list.Element
	order    *list.List
}

func NewTileLRU(maxCount int, maxBytes int64) *TileLRU {
	return &TileLRU{
		maxCount: maxCount,
		maxBytes: maxBytes,
		entries:  make(map[string]*list.Element),
		order:    list.New(),
	}
}

func (c *TileLRU) Get(key string) ([]byte, uint32, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.entries[key]; ok {
		c.order.MoveToFront(el)
		e := el.Value.(*tileCacheEntry)
		return e.data, e.buildUs, true
	}
	return nil, 0, false
}

func (c *TileLRU) Put(key string, data []byte, buildUs uint32) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.entries[key]; ok {
		c.order.MoveToFront(el)
		return
	}
	sz := int64(len(data))
	el := c.order.PushFront(&tileCacheEntry{key: key, data: data, buildUs: buildUs})
	c.entries[key] = el
	c.curBytes += sz

	for (c.order.Len() > c.maxCount || c.curBytes > c.maxBytes) && c.order.Len() > 1 {
		oldest := c.order.Back()
		if oldest == nil {
			break
		}
		c.order.Remove(oldest)
		item := oldest.Value.(*tileCacheEntry)
		delete(c.entries, item.key)
		c.curBytes -= int64(len(item.data))
	}
}

func (c *TileLRU) Stats() (entries int, bytes int64) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.order.Len(), c.curBytes
}
