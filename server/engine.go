package main

import (
	"math"
	"sort"
)

const (
	MaxLevel     = 8
	MaxGridLevel = 4
	HatVertCount = 13
	HR3          = 0.86602540378443864676372317075294 // sqrt(3)/2
)

// LabelCode matches index.html & wasm/hat_engine.cpp
const (
	LabelT  uint8 = 0
	LabelH  uint8 = 1
	LabelH1 uint8 = 2
	LabelF  uint8 = 3
	LabelP  uint8 = 4
)

// MetaTypeCode matches H0, T0, F0, P0 palette codes
const (
	MetaH0 uint8 = 0
	MetaT0 uint8 = 1
	MetaF0 uint8 = 2
	MetaP0 uint8 = 3
)

// KindCode matches rule target/parent kinds
const (
	KindAny uint8 = 0
	KindH   uint8 = 1
	KindT   uint8 = 2
	KindP   uint8 = 3
	KindF   uint8 = 4
)

var KindToMetaType = [5]uint8{0, MetaH0, MetaT0, MetaP0, MetaF0}

type Pt struct {
	X, Y float64
}

type Rect struct {
	MinX float64 `json:"minX"`
	MaxX float64 `json:"maxX"`
	MinY float64 `json:"minY"`
	MaxY float64 `json:"maxY"`
}

type Aff [6]float64

var IdentAff = Aff{1, 0, 0, 0, 1, 0}

func pt(x, y float64) Pt { return Pt{x, y} }
func hexPt(x, y float64) Pt {
	return Pt{x + 0.5*y, HR3 * y}
}
func padd(p, q Pt) Pt { return Pt{p.X + q.X, p.Y + q.Y} }
func psub(p, q Pt) Pt { return Pt{p.X - q.X, p.Y - q.Y} }

func affMul(A, B Aff) Aff {
	return Aff{
		A[0]*B[0] + A[1]*B[3],
		A[0]*B[1] + A[1]*B[4],
		A[0]*B[2] + A[1]*B[5] + A[2],
		A[3]*B[0] + A[4]*B[3],
		A[3]*B[1] + A[4]*B[4],
		A[3]*B[2] + A[4]*B[5] + A[5],
	}
}

func affInv(T Aff) Aff {
	det := T[0]*T[4] - T[1]*T[3]
	return Aff{
		T[4] / det,
		-T[1] / det,
		(T[1]*T[5] - T[2]*T[4]) / det,
		-T[3] / det,
		T[0] / det,
		(T[2]*T[3] - T[0]*T[5]) / det,
	}
}

func affTrans(tx, ty float64) Aff { return Aff{1, 0, tx, 0, 1, ty} }
func affRotCS(c, s float64) Aff   { return Aff{c, -s, 0, s, c, 0} }
func affRotAbout(p Pt, c, s float64) Aff {
	return affMul(affTrans(p.X, p.Y), affMul(affRotCS(c, s), affTrans(-p.X, -p.Y)))
}
func transPt(M Aff, P Pt) Pt {
	return Pt{M[0]*P.X + M[1]*P.Y + M[2], M[3]*P.X + M[4]*P.Y + M[5]}
}
func matchSeg(p, q Pt) Aff {
	return Aff{q.X - p.X, p.Y - q.Y, p.X, q.Y - p.Y, q.X - p.X, p.Y}
}
func matchTwo(p1, q1, p2, q2 Pt) Aff {
	return affMul(matchSeg(p2, q2), affInv(matchSeg(p1, q1)))
}
func intersectLines(p1, q1, p2, q2 Pt) Pt {
	d := (q2.Y-p2.Y)*(q1.X-p1.X) - (q2.X-p2.X)*(q1.Y-p1.Y)
	uA := ((q2.X-p2.X)*(p1.Y-p2.Y) - (q2.Y-p2.Y)*(p1.X-p2.X)) / d
	return Pt{p1.X + uA*(q1.X-p1.X), p1.Y + uA*(q1.Y-p1.Y)}
}

func affScale(M Aff) float64 {
	s1 := math.Hypot(M[0], M[3])
	s2 := math.Hypot(M[1], M[4])
	if s2 > s1 {
		return s2
	}
	return s1
}

type DAGChild struct {
	T    Aff
	Node *DAGNode
}

type DAGNode struct {
	IsLeaf       bool
	LabelCode    uint8
	MetaTypeCode uint8
	MetaLevel    int8
	MetaKindCode uint8
	Shape        []Pt
	Children     []DAGChild

	BoundCenter    Pt
	BoundRadius    float64
	SubTiles       int64
	SubMetaCounts  [5]int64
	SubMeta0ByKind [4]int64 // [H0, T0, P0, F0]
	SubMeta4ByKind [4]int64 // [H4, T4, P4, F4]
}

func (n *DAGNode) evalChild(idx, vert int) Pt {
	ch := n.Children[idx]
	return transPt(ch.T, ch.Node.Shape[vert])
}

func (n *DAGNode) recentre() {
	if len(n.Shape) == 0 {
		return
	}
	var cx, cy float64
	for _, p := range n.Shape {
		cx += p.X
		cy += p.Y
	}
	invN := 1.0 / float64(len(n.Shape))
	cx *= invN
	cy *= invN
	for i := range n.Shape {
		n.Shape[i].X -= cx
		n.Shape[i].Y -= cy
	}
	tr := affTrans(-cx, -cy)
	for i := range n.Children {
		n.Children[i].T = affMul(tr, n.Children[i].T)
	}
}

type SmallMetaLevel struct {
	Count        int32
	Kind         []uint8
	AncKinds     [][5]uint8
	Verts        [][6]Pt
	VertCount    []uint8
	Centroids    [][2]float32
	BBoxes       [][4]float32
	EC           [][]float32
	MaxTileIndex []int32
	SortedOrder  []int32
	GridSegs     []float32 // 5 floats per seg: ax, ay, bx, by, metaCode
}

type SmallLevel struct {
	Level            int
	TileCount        int
	TileInstances    []float32 // 8 floats per tile: m0..m5, labelCode, metaTypeCode
	TileAncestors    [][5]int32
	TileMetaPrefix   [][4]int32
	BoundsPrefix     []float32 // (N+1)*4: minX, maxX, minY, maxY
	Metas            [5]SmallMetaLevel
	BaseMetaIDs      []uint32
	BaseMetaCentroid []float32
	BaseMetaBBoxes   []float32
	BaseMetaTypeCode []uint32
}

type Template4Meta struct {
	LocalID  uint32
	Kind     uint8
	AncKinds [5]uint8
	Verts    [6]Pt
	VertLen  int
	BBox     [4]float32
	Centroid Pt
	Radius   float64
	EC       []float32 // VertLen * 3 floats
}

type Template4 struct {
	KindCode      uint8
	TileCount     int
	TileAncestors [][5]int32
	Metas         [5][]Template4Meta
}

type LevelMeta struct {
	Level           int      `json:"level"`
	TileCount       int64    `json:"tileCount"`
	TileMetaTotals  [4]int64 `json:"tileMetaTotals"` // H0, T0, F0, P0 tile counts
	GridCounts      [5]int64 `json:"gridCounts"`     // metatile counts for levels 0..4
	Bounds          Rect     `json:"bounds"`
	EffectiveRadius float64  `json:"effectiveRadius"`
	Lv4Counts       [4]int64 `json:"-"` // H4, T4, P4, F4
}

type HatEngine struct {
	HatOutline     [HatVertCount]Pt
	HatCx          float64
	HatCy          float64
	HatBoundRadius float64
	LevelRoots     [MaxLevel + 1][4]*DAGNode // [H, T, P, F]
	LevelMetas     [MaxLevel + 1]LevelMeta
	SmallLevels    [MaxGridLevel + 1]*SmallLevel
	Templates4     [4]*Template4 // [H4, T4, P4, F4]
}

func kindCodeToIndex(kc uint8) int {
	switch kc {
	case KindH:
		return 0
	case KindT:
		return 1
	case KindP:
		return 2
	case KindF:
		return 3
	default:
		return -1
	}
}

// WriteConvexTextGeom computes area centroid and half-plane edge constraints (|nx|, |ny|, dist).
func WriteConvexTextGeom(verts []Pt) (float32, float32, []float32) {
	nv := len(verts)
	var area2, cx, cy float64
	for i := 0; i < nv; i++ {
		j := (i + 1) % nv
		x0, y0 := verts[i].X, verts[i].Y
		x1, y1 := verts[j].X, verts[j].Y
		cross := x0*y1 - x1*y0
		area2 += cross
		cx += (x0 + x1) * cross
		cy += (y0 + y1) * cross
	}
	if math.Abs(area2) > 1e-9 {
		cx /= 3.0 * area2
		cy /= 3.0 * area2
	} else {
		cx, cy = 0, 0
		for _, p := range verts {
			cx += p.X
			cy += p.Y
		}
		cx /= float64(nv)
		cy /= float64(nv)
	}

	ec := make([]float32, nv*3)
	for i := 0; i < nv; i++ {
		j := (i + 1) % nv
		x0, y0 := verts[i].X, verts[i].Y
		dx, dy := verts[j].X-x0, verts[j].Y-y0
		length := math.Hypot(dx, dy)
		p := i * 3
		if length < 1e-9 {
			ec[p] = 0
			ec[p+1] = 0
			ec[p+2] = 1e30
		} else {
			nx := -dy / length
			ny := dx / length
			ec[p] = float32(math.Abs(nx))
			ec[p+1] = float32(math.Abs(ny))
			ec[p+2] = float32(math.Abs((cx-x0)*nx + (cy-y0)*ny))
		}
	}
	return float32(cx), float32(cy), ec
}

func NewHatEngine() *HatEngine {
	eng := &HatEngine{}

	hx := [HatVertCount]int{0, -1, 0, 2, 2, 4, 5, 4, 3, 2, 0, 0, -1}
	hy := [HatVertCount]int{0, -1, -2, -2, -1, -2, -1, 0, 0, 2, 3, 2, 2}
	var sumX, sumY float64
	for i := 0; i < HatVertCount; i++ {
		p := hexPt(float64(hx[i]), float64(hy[i]))
		eng.HatOutline[i] = p
		sumX += p.X
		sumY += p.Y
	}
	eng.HatCx = sumX / HatVertCount
	eng.HatCy = sumY / HatVertCount
	var maxR float64
	for _, p := range eng.HatOutline {
		r := math.Hypot(p.X-eng.HatCx, p.Y-eng.HatCy)
		if r > maxR {
			maxR = r
		}
	}
	eng.HatBoundRadius = maxR + 0.05

	// Base leaves & Level 0
	makeLeaf := func(lc, mt uint8) *DAGNode {
		return &DAGNode{
			IsLeaf:       true,
			LabelCode:    lc,
			MetaTypeCode: mt,
			MetaLevel:    -1,
			BoundCenter:  Pt{eng.HatCx, eng.HatCy},
			BoundRadius:  eng.HatBoundRadius,
			SubTiles:     1,
		}
	}
	h1Hat := makeLeaf(LabelH1, MetaH0)
	hHat := makeLeaf(LabelH, MetaH0)
	tHat := makeLeaf(LabelT, MetaT0)
	pHat := makeLeaf(LabelP, MetaP0)
	fHat := makeLeaf(LabelF, MetaF0)

	H0 := &DAGNode{
		MetaLevel: 0, MetaKindCode: KindH,
		Shape: []Pt{pt(0, 0), pt(4, 0), pt(4.5, HR3), pt(2.5, 5*HR3), pt(1.5, 5*HR3), pt(-0.5, HR3)},
	}
	H0.Children = []DAGChild{
		{T: matchTwo(eng.HatOutline[5], eng.HatOutline[7], H0.Shape[5], H0.Shape[0]), Node: hHat},
		{T: matchTwo(eng.HatOutline[9], eng.HatOutline[11], H0.Shape[1], H0.Shape[2]), Node: hHat},
		{T: matchTwo(eng.HatOutline[5], eng.HatOutline[7], H0.Shape[3], H0.Shape[4]), Node: hHat},
		{T: affMul(affTrans(2.5, HR3), affMul(Aff{-0.5, -HR3, 0, HR3, -0.5, 0}, Aff{0.5, 0, 0, 0, -0.5, 0})), Node: h1Hat},
	}
	H0.recentre()

	T0 := &DAGNode{
		MetaLevel: 0, MetaKindCode: KindT,
		Shape: []Pt{pt(0, 0), pt(3, 0), pt(1.5, 3*HR3)},
	}
	T0.Children = []DAGChild{{T: Aff{0.5, 0, 0.5, 0, 0.5, HR3}, Node: tHat}}
	T0.recentre()

	P0 := &DAGNode{
		MetaLevel: 0, MetaKindCode: KindP,
		Shape: []Pt{pt(0, 0), pt(4, 0), pt(3, 2*HR3), pt(-1, 2*HR3)},
	}
	P0.Children = []DAGChild{
		{T: Aff{0.5, 0, 1.5, 0, 0.5, HR3}, Node: pHat},
		{T: affMul(affTrans(0, 2*HR3), affMul(Aff{0.5, HR3, 0, -HR3, 0.5, 0}, Aff{0.5, 0, 0, 0, 0.5, 0})), Node: pHat},
	}
	P0.recentre()

	F0 := &DAGNode{
		MetaLevel: 0, MetaKindCode: KindF,
		Shape: []Pt{pt(0, 0), pt(3, 0), pt(3.5, HR3), pt(3, 2*HR3), pt(-1, 2*HR3)},
	}
	F0.Children = []DAGChild{
		{T: Aff{0.5, 0, 1.5, 0, 0.5, HR3}, Node: fHat},
		{T: affMul(affTrans(0, 2*HR3), affMul(Aff{0.5, HR3, 0, -HR3, 0.5, 0}, Aff{0.5, 0, 0, 0, 0.5, 0})), Node: fHat},
	}
	F0.recentre()

	eng.LevelRoots[0] = [4]*DAGNode{H0, T0, P0, F0}

	type patchRule struct {
		n                int
		a, b, c, d, e, f int
	}
	patchRules := [29]patchRule{
		{n: 1, a: 0},
		{n: 4, a: 0, b: 0, c: 2, d: 2},
		{n: 4, a: 1, b: 0, c: 0, d: 2},
		{n: 4, a: 2, b: 0, c: 2, d: 2},
		{n: 4, a: 3, b: 0, c: 0, d: 2},
		{n: 4, a: 4, b: 4, c: 2, d: 2},
		{n: 4, a: 0, b: 4, c: 3, d: 3},
		{n: 4, a: 2, b: 4, c: 3, d: 3},
		{n: 6, a: 4, b: 1, c: 3, d: 2, e: 3, f: 0},
		{n: 4, a: 8, b: 3, c: 0, d: 0},
		{n: 4, a: 9, b: 2, c: 2, d: 0},
		{n: 4, a: 10, b: 2, c: 0, d: 0},
		{n: 4, a: 11, b: 4, c: 2, d: 2},
		{n: 4, a: 12, b: 0, c: 0, d: 2},
		{n: 4, a: 13, b: 0, c: 3, d: 3},
		{n: 4, a: 14, b: 2, c: 3, d: 1},
		{n: 4, a: 15, b: 3, c: 0, d: 4},
		{n: 4, a: 8, b: 2, c: 3, d: 1},
		{n: 4, a: 17, b: 3, c: 0, d: 0},
		{n: 4, a: 18, b: 2, c: 2, d: 0},
		{n: 4, a: 19, b: 2, c: 0, d: 2},
		{n: 4, a: 20, b: 4, c: 3, d: 3},
		{n: 4, a: 20, b: 0, c: 2, d: 2},
		{n: 4, a: 22, b: 0, c: 0, d: 2},
		{n: 4, a: 23, b: 4, c: 3, d: 3},
		{n: 4, a: 23, b: 0, c: 3, d: 3},
		{n: 4, a: 16, b: 0, c: 2, d: 2},
		{n: 6, a: 9, b: 4, c: 0, d: 2, e: 1, f: 2},
		{n: 4, a: 4, b: 0, c: 3, d: 3},
	}

	hIdx := [10]int{0, 9, 16, 27, 26, 6, 1, 8, 10, 15}
	pIdx := [5]int{7, 2, 3, 4, 28}
	fIdx := [6]int{21, 20, 22, 23, 24, 25}

	for lv := 1; lv <= MaxLevel; lv++ {
		prev := eng.LevelRoots[lv-1]
		patch := &DAGNode{Children: make([]DAGChild, 0, 29)}
		for _, r := range patchRules {
			if r.n == 1 {
				patch.Children = append(patch.Children, DAGChild{T: IdentAff, Node: prev[r.a]})
			} else if r.n == 4 {
				ch := patch.Children[r.a]
				chGeom := ch.Node.Shape
				Ppt := transPt(ch.T, chGeom[(r.b+1)%len(chGeom)])
				Qpt := transPt(ch.T, chGeom[r.b])
				nshp := prev[r.c]
				npoly := nshp.Shape
				T := matchTwo(npoly[r.d], npoly[(r.d+1)%len(npoly)], Ppt, Qpt)
				patch.Children = append(patch.Children, DAGChild{T: T, Node: nshp})
			} else {
				chP := patch.Children[r.a]
				chQ := patch.Children[r.c]
				Ppt := transPt(chQ.T, chQ.Node.Shape[r.d])
				Qpt := transPt(chP.T, chP.Node.Shape[r.b])
				nshp := prev[r.e]
				npoly := nshp.Shape
				T := matchTwo(npoly[r.f], npoly[(r.f+1)%len(npoly)], Ppt, Qpt)
				patch.Children = append(patch.Children, DAGChild{T: T, Node: nshp})
			}
		}

		bps1 := patch.evalChild(8, 2)
		bps2 := patch.evalChild(21, 2)
		rbps := transPt(affRotAbout(bps1, -0.5, -HR3), bps2)
		p72 := patch.evalChild(7, 2)
		p252 := patch.evalChild(25, 2)
		llc := intersectLines(bps1, rbps, patch.evalChild(6, 2), p72)
		w := psub(patch.evalChild(6, 2), llc)

		hShape := make([]Pt, 6)
		hShape[0] = llc
		hShape[1] = bps1
		w = transPt(affRotCS(0.5, -HR3), w)
		hShape[2] = padd(hShape[1], w)
		hShape[3] = patch.evalChild(14, 2)
		w = transPt(affRotCS(0.5, -HR3), w)
		hShape[4] = psub(hShape[3], w)
		hShape[5] = patch.evalChild(6, 2)

		newH := &DAGNode{MetaLevel: int8(lv), MetaKindCode: KindH, Shape: hShape, Children: make([]DAGChild, 10)}
		for k, id := range hIdx {
			newH.Children[k] = patch.Children[id]
		}

		newP := &DAGNode{
			MetaLevel: int8(lv), MetaKindCode: KindP,
			Shape:    []Pt{p72, padd(p72, psub(bps1, llc)), bps1, llc},
			Children: make([]DAGChild, 5),
		}
		for k, id := range pIdx {
			newP.Children[k] = patch.Children[id]
		}

		newF := &DAGNode{
			MetaLevel: int8(lv), MetaKindCode: KindF,
			Shape: []Pt{
				bps2,
				patch.evalChild(24, 2),
				patch.evalChild(25, 0),
				p252,
				padd(p252, psub(llc, bps1)),
			},
			Children: make([]DAGChild, 6),
		}
		for k, id := range fIdx {
			newF.Children[k] = patch.Children[id]
		}

		// IMPORTANT: compute AAA/BBB/CCC from un-recentered newH.Shape before recentre(), matching JS!
		AAA := hShape[2]
		BBB := padd(hShape[1], psub(hShape[4], hShape[5]))
		CCC := transPt(affRotAbout(BBB, 0.5, -HR3), AAA)
		newT := &DAGNode{
			MetaLevel: int8(lv), MetaKindCode: KindT,
			Shape:    []Pt{BBB, CCC, AAA},
			Children: []DAGChild{patch.Children[11]},
		}

		newH.recentre()
		newP.recentre()
		newF.recentre()
		newT.recentre()

		eng.LevelRoots[lv] = [4]*DAGNode{newH, newT, newP, newF}
	}

	// Precompute DAG node metrics bottom-up
	visited := make(map[*DAGNode]bool)
	var computeMetrics func(n *DAGNode)
	computeMetrics = func(n *DAGNode) {
		if visited[n] {
			return
		}
		visited[n] = true
		if n.IsLeaf {
			return
		}
		n.BoundCenter = Pt{0, 0}
		var maxR float64
		for _, p := range n.Shape {
			r := math.Hypot(p.X, p.Y)
			if r > maxR {
				maxR = r
			}
		}

		if n.MetaLevel >= 0 && n.MetaLevel <= MaxGridLevel && len(n.Shape) > 0 {
			n.SubMetaCounts[n.MetaLevel]++
		}
		if n.MetaLevel == 0 {
			if ki := kindCodeToIndex(n.MetaKindCode); ki >= 0 {
				n.SubMeta0ByKind[ki]++
			}
		}
		if n.MetaLevel == 4 {
			if ki := kindCodeToIndex(n.MetaKindCode); ki >= 0 {
				n.SubMeta4ByKind[ki]++
			}
		}

		for _, ch := range n.Children {
			computeMetrics(ch.Node)
			cPos := transPt(ch.T, ch.Node.BoundCenter)
			cScale := affScale(ch.T) * 1.000001
			cr := math.Hypot(cPos.X, cPos.Y) + cScale*ch.Node.BoundRadius
			if cr > maxR {
				maxR = cr
			}
			n.SubTiles += ch.Node.SubTiles
			for k := 0; k < 5; k++ {
				n.SubMetaCounts[k] += ch.Node.SubMetaCounts[k]
			}
			for k := 0; k < 4; k++ {
				n.SubMeta0ByKind[k] += ch.Node.SubMeta0ByKind[k]
				n.SubMeta4ByKind[k] += ch.Node.SubMeta4ByKind[k]
			}
		}
		n.BoundRadius = maxR + 1e-4
	}
	for lv := 0; lv <= MaxLevel; lv++ {
		for k := 0; k < 4; k++ {
			computeMetrics(eng.LevelRoots[lv][k])
		}
	}

	// Build exact SmallLevels for Levels 0..4
	for lv := 0; lv <= MaxGridLevel; lv++ {
		eng.SmallLevels[lv] = eng.buildSmallLevel(lv)
	}

	// Build 4 canonical Level-4 Templates [H4, T4, P4, F4]
	for k := 0; k < 4; k++ {
		eng.Templates4[k] = eng.buildTemplate4(eng.LevelRoots[4][k])
	}

	// Populate LevelMetas 0..8
	for lv := 0; lv <= MaxLevel; lv++ {
		root := eng.LevelRoots[lv][0]
		lm := LevelMeta{
			Level:     lv,
			TileCount: root.SubTiles,
			GridCounts: [5]int64{
				root.SubMetaCounts[0],
				root.SubMetaCounts[1],
				root.SubMetaCounts[2],
				root.SubMetaCounts[3],
				root.SubMetaCounts[4],
			},
			// Palette order: H0, T0, F0, P0; SubMeta0ByKind is [H, T, P, F]
			TileMetaTotals: [4]int64{
				root.SubMeta0ByKind[0] * 4,
				root.SubMeta0ByKind[1] * 1,
				root.SubMeta0ByKind[3] * 2,
				root.SubMeta0ByKind[2] * 2,
			},
			Lv4Counts: root.SubMeta4ByKind,
		}
		if lv <= MaxGridLevel {
			sl := eng.SmallLevels[lv]
			off := sl.TileCount * 4
			lm.Bounds = Rect{
				MinX: float64(sl.BoundsPrefix[off+0]),
				MaxX: float64(sl.BoundsPrefix[off+1]),
				MinY: float64(sl.BoundsPrefix[off+2]),
				MaxY: float64(sl.BoundsPrefix[off+3]),
			}
		} else {
			minX, maxX := math.Inf(1), math.Inf(-1)
			minY, maxY := math.Inf(1), math.Inf(-1)
			for _, p := range root.Shape {
				if p.X < minX {
					minX = p.X
				}
				if p.X > maxX {
					maxX = p.X
				}
				if p.Y < minY {
					minY = p.Y
				}
				if p.Y > maxY {
					maxY = p.Y
				}
			}
			// Expand for protruding Hat leaves along metatile edges
			pad := 14.0
			lm.Bounds = Rect{MinX: minX - pad, MaxX: maxX + pad, MinY: minY - pad, MaxY: maxY + pad}
		}
		bw := lm.Bounds.MaxX - lm.Bounds.MinX
		bh := lm.Bounds.MaxY - lm.Bounds.MinY
		lm.EffectiveRadius = math.Sqrt((bw * bh) / math.Pi)
		eng.LevelMetas[lv] = lm
	}

	return eng
}

func (eng *HatEngine) buildSmallLevel(level int) *SmallLevel {
	root := eng.LevelRoots[level][0]
	N := int(root.SubTiles)
	sl := &SmallLevel{
		Level:         level,
		TileCount:     N,
		TileInstances: make([]float32, N*8),
		TileAncestors: make([][5]int32, N),
		TileMetaPrefix: make([][4]int32, N+1),
		BoundsPrefix:  make([]float32, (N+1)*4),
	}
	for lv := 0; lv <= MaxGridLevel; lv++ {
		M := int(root.SubMetaCounts[lv])
		sl.Metas[lv] = SmallMetaLevel{
			Count:        int32(M),
			Kind:         make([]uint8, M),
			AncKinds:     make([][5]uint8, M),
			Verts:        make([][6]Pt, M),
			VertCount:    make([]uint8, M),
			Centroids:    make([][2]float32, M),
			BBoxes:       make([][4]float32, M),
			EC:           make([][]float32, M),
			MaxTileIndex: make([]int32, M),
		}
		for i := range sl.Metas[lv].MaxTileIndex {
			sl.Metas[lv].MaxTileIndex[i] = -1
		}
	}

	rawMat := make([][6]float32, N)
	rawCx := make([]float64, N)
	rawCy := make([]float64, N)
	rawBBox := make([][4]float32, N)
	rawLabel := make([]uint8, N)
	rawMetaType := make([]uint8, N)
	rawAnc := make([][5]int32, N)

	tileCursor := 0
	var metaCursors [5]int
	ancMetaIDs := [5]int32{-1, -1, -1, -1, -1}
	var ancKinds [MaxLevel + 1]uint8

	var collect func(node *DAGNode, M Aff)
	collect = func(node *DAGNode, M Aff) {
		if node.IsLeaf {
			t := tileCursor
			tileCursor++
			rawMat[t] = [6]float32{
				float32(M[0]), float32(M[1]), float32(M[2]),
				float32(M[3]), float32(M[4]), float32(M[5]),
			}
			rawCx[t] = M[0]*eng.HatCx + M[1]*eng.HatCy + M[2]
			rawCy[t] = M[3]*eng.HatCx + M[4]*eng.HatCy + M[5]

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
			rawBBox[t] = [4]float32{float32(minX), float32(maxX), float32(minY), float32(maxY)}
			rawLabel[t] = node.LabelCode
			rawMetaType[t] = node.MetaTypeCode
			rawAnc[t] = ancMetaIDs
			return
		}

		lv := int(node.MetaLevel)
		addedMeta := false
		addedKind := false
		if lv >= 0 && lv <= MaxLevel && node.MetaKindCode != 0 {
			ancKinds[lv] = node.MetaKindCode
			addedKind = true
		}
		if lv >= 0 && lv <= MaxGridLevel && len(node.Shape) > 0 {
			meta := &sl.Metas[lv]
			mIdx := metaCursors[lv]
			metaCursors[lv]++
			nv := len(node.Shape)
			meta.Kind[mIdx] = node.MetaKindCode
			for k := 0; k < 5; k++ {
				meta.AncKinds[mIdx][k] = ancKinds[k]
			}
			meta.VertCount[mIdx] = uint8(nv)
			minX, maxX := math.Inf(1), math.Inf(-1)
			minY, maxY := math.Inf(1), math.Inf(-1)
			for i, p := range node.Shape {
				tp := transPt(M, p)
				meta.Verts[mIdx][i] = tp
				if tp.X < minX {
					minX = tp.X
				}
				if tp.X > maxX {
					maxX = tp.X
				}
				if tp.Y < minY {
					minY = tp.Y
				}
				if tp.Y > maxY {
					maxY = tp.Y
				}
			}
			meta.BBoxes[mIdx] = [4]float32{float32(minX), float32(maxX), float32(minY), float32(maxY)}
			cx, cy, ec := WriteConvexTextGeom(meta.Verts[mIdx][:nv])
			meta.Centroids[mIdx] = [2]float32{cx, cy}
			meta.EC[mIdx] = ec

			ancMetaIDs[lv] = int32(mIdx)
			addedMeta = true
		}
		for _, ch := range node.Children {
			collect(ch.Node, affMul(M, ch.T))
		}
		if addedMeta {
			ancMetaIDs[lv] = -1
		}
		if addedKind {
			ancKinds[lv] = 0
		}
	}
	collect(root, IdentAff)

	var gcx, gcy float64
	for i := 0; i < N; i++ {
		gcx += rawCx[i]
		gcy += rawCy[i]
	}
	gcx /= float64(N)
	gcy /= float64(N)

	dist := make([]float64, N)
	ang := make([]float64, N)
	perm := make([]int, N)
	for i := 0; i < N; i++ {
		dx := rawCx[i] - gcx
		dy := rawCy[i] - gcy
		dist[i] = math.Hypot(dx, dy)
		ang[i] = math.Atan2(dy, dx)
		perm[i] = i
	}
	sort.Slice(perm, func(i, j int) bool {
		a, b := perm[i], perm[j]
		diff := dist[a] - dist[b]
		if diff < -1e-4 {
			return true
		}
		if diff > 1e-4 {
			return false
		}
		return ang[a] < ang[b]
	})

	ax := float32(rawCx[perm[0]])
	ay := float32(rawCy[perm[0]])

	sl.BoundsPrefix[0] = 1e30
	sl.BoundsPrefix[1] = -1e30
	sl.BoundsPrefix[2] = 1e30
	sl.BoundsPrefix[3] = -1e30

	for idx, src := range perm {
		io := idx * 8
		mat := rawMat[src]
		sl.TileInstances[io+0] = mat[0]
		sl.TileInstances[io+1] = mat[1]
		sl.TileInstances[io+2] = mat[2] - ax
		sl.TileInstances[io+3] = mat[3]
		sl.TileInstances[io+4] = mat[4]
		sl.TileInstances[io+5] = mat[5] - ay
		sl.TileInstances[io+6] = float32(rawLabel[src])
		sl.TileInstances[io+7] = float32(rawMetaType[src])

		for lv := 0; lv <= MaxGridLevel; lv++ {
			mid := rawAnc[src][lv]
			sl.TileAncestors[idx][lv] = mid
			if mid >= 0 {
				sl.Metas[lv].MaxTileIndex[mid] = int32(idx)
			}
		}

		sl.TileMetaPrefix[idx+1] = sl.TileMetaPrefix[idx]
		sl.TileMetaPrefix[idx+1][rawMetaType[src]]++

		bx0 := rawBBox[src][0] - ax
		bx1 := rawBBox[src][1] - ax
		by0 := rawBBox[src][2] - ay
		by1 := rawBBox[src][3] - ay
		pp := idx * 4
		pn := (idx + 1) * 4
		sl.BoundsPrefix[pn+0] = minF32(sl.BoundsPrefix[pp+0], bx0)
		sl.BoundsPrefix[pn+1] = maxF32(sl.BoundsPrefix[pp+1], bx1)
		sl.BoundsPrefix[pn+2] = minF32(sl.BoundsPrefix[pp+2], by0)
		sl.BoundsPrefix[pn+3] = maxF32(sl.BoundsPrefix[pp+3], by1)
	}

	// Shift metas by (-ax, -ay) and prebuild grid segments per level
	ax64, ay64 := float64(ax), float64(ay)
	for lv := 0; lv <= MaxGridLevel; lv++ {
		meta := &sl.Metas[lv]
		M := int(meta.Count)
		totalEdges := 0
		for i := 0; i < M; i++ {
			meta.Centroids[i][0] -= ax
			meta.Centroids[i][1] -= ay
			meta.BBoxes[i][0] -= ax
			meta.BBoxes[i][1] -= ax
			meta.BBoxes[i][2] -= ay
			meta.BBoxes[i][3] -= ay
			nv := int(meta.VertCount[i])
			totalEdges += nv
			for k := 0; k < nv; k++ {
				meta.Verts[i][k].X -= ax64
				meta.Verts[i][k].Y -= ay64
			}
		}
		meta.SortedOrder = make([]int32, M)
		for i := 0; i < M; i++ {
			meta.SortedOrder[i] = int32(i)
		}
		sort.Slice(meta.SortedOrder, func(a, b int) bool {
			ia, ib := meta.SortedOrder[a], meta.SortedOrder[b]
			if meta.MaxTileIndex[ia] != meta.MaxTileIndex[ib] {
				return meta.MaxTileIndex[ia] < meta.MaxTileIndex[ib]
			}
			return ia < ib
		})

		segs := make([]float32, 0, totalEdges*5)
		for _, mID := range meta.SortedOrder {
			nv := int(meta.VertCount[mID])
			mcode := float32(0)
			if lv == 0 {
				mcode = float32(KindToMetaType[meta.Kind[mID]])
			}
			for e := 0; e < nv; e++ {
				ne := (e + 1) % nv
				p0 := meta.Verts[mID][e]
				p1 := meta.Verts[mID][ne]
				segs = append(segs, float32(p0.X), float32(p0.Y), float32(p1.X), float32(p1.Y), mcode)
			}
		}
		meta.GridSegs = segs
	}

	M0 := int(sl.Metas[0].Count)
	sl.BaseMetaIDs = make([]uint32, M0)
	sl.BaseMetaCentroid = make([]float32, M0*2)
	sl.BaseMetaBBoxes = make([]float32, M0*4)
	sl.BaseMetaTypeCode = make([]uint32, M0)
	for i := 0; i < M0; i++ {
		sl.BaseMetaIDs[i] = uint32(i)
		sl.BaseMetaCentroid[i*2] = sl.Metas[0].Centroids[i][0]
		sl.BaseMetaCentroid[i*2+1] = sl.Metas[0].Centroids[i][1]
		sl.BaseMetaBBoxes[i*4+0] = sl.Metas[0].BBoxes[i][0]
		sl.BaseMetaBBoxes[i*4+1] = sl.Metas[0].BBoxes[i][1]
		sl.BaseMetaBBoxes[i*4+2] = sl.Metas[0].BBoxes[i][2]
		sl.BaseMetaBBoxes[i*4+3] = sl.Metas[0].BBoxes[i][3]
		sl.BaseMetaTypeCode[i] = uint32(KindToMetaType[sl.Metas[0].Kind[i]])
	}

	return sl
}

func (eng *HatEngine) buildTemplate4(root4 *DAGNode) *Template4 {
	t4 := &Template4{
		KindCode:      root4.MetaKindCode,
		TileCount:     int(root4.SubTiles),
		TileAncestors: make([][5]int32, int(root4.SubTiles)),
	}
	for lv := 0; lv <= MaxGridLevel; lv++ {
		t4.Metas[lv] = make([]Template4Meta, 0, int(root4.SubMetaCounts[lv]))
	}

	tileCursor := 0
	ancMetaIDs := [5]int32{-1, -1, -1, -1, -1}
	var ancKinds [5]uint8

	var collect func(node *DAGNode, M Aff)
	collect = func(node *DAGNode, M Aff) {
		if node.IsLeaf {
			t4.TileAncestors[tileCursor] = ancMetaIDs
			tileCursor++
			return
		}
		lv := int(node.MetaLevel)
		addedMeta := false
		addedKind := false
		if lv >= 0 && lv <= MaxGridLevel && node.MetaKindCode != 0 {
			ancKinds[lv] = node.MetaKindCode
			addedKind = true
		}
		if lv >= 0 && lv <= MaxGridLevel && len(node.Shape) > 0 {
			mIdx := len(t4.Metas[lv])
			tm := Template4Meta{
				LocalID:  uint32(mIdx),
				Kind:     node.MetaKindCode,
				AncKinds: ancKinds,
				VertLen:  len(node.Shape),
			}
			minX, maxX := math.Inf(1), math.Inf(-1)
			minY, maxY := math.Inf(1), math.Inf(-1)
			for i, p := range node.Shape {
				tp := transPt(M, p)
				tm.Verts[i] = tp
				if tp.X < minX {
					minX = tp.X
				}
				if tp.X > maxX {
					maxX = tp.X
				}
				if tp.Y < minY {
					minY = tp.Y
				}
				if tp.Y > maxY {
					maxY = tp.Y
				}
			}
			tm.BBox = [4]float32{float32(minX), float32(maxX), float32(minY), float32(maxY)}
			cx, cy, ec := WriteConvexTextGeom(tm.Verts[:tm.VertLen])
			tm.Centroid = Pt{float64(cx), float64(cy)}
			tm.EC = ec
			var maxR float64
			for i := 0; i < tm.VertLen; i++ {
				r := math.Hypot(tm.Verts[i].X-tm.Centroid.X, tm.Verts[i].Y-tm.Centroid.Y)
				if r > maxR {
					maxR = r
				}
			}
			tm.Radius = maxR + 1e-4

			t4.Metas[lv] = append(t4.Metas[lv], tm)
			ancMetaIDs[lv] = int32(mIdx)
			addedMeta = true
		}
		for _, ch := range node.Children {
			collect(ch.Node, affMul(M, ch.T))
		}
		if addedMeta {
			ancMetaIDs[lv] = -1
		}
		if addedKind {
			ancKinds[lv] = 0
		}
	}
	collect(root4, IdentAff)
	return t4
}

func minF32(a, b float32) float32 {
	if a < b {
		return a
	}
	return b
}

func maxF32(a, b float32) float32 {
	if a > b {
		return a
	}
	return b
}
