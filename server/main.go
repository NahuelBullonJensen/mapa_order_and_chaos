package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type Server struct {
	Engine     *HatEngine
	RulesCache *RulesCache
	TileCache  *TileLRU
	StaticRoot string
	Mux        *http.ServeMux
}

func NewServer(staticRoot string) *Server {
	t0 := time.Now()
	eng := NewHatEngine()
	log.Printf("[HatServer] DAG Niveles 0..%d + Plantillas Lv4 inicializados en %v", MaxLevel, time.Since(t0))

	s := &Server{
		Engine:     eng,
		RulesCache: NewRulesCache(64),
		TileCache:  NewTileLRU(512, 96*1024*1024),
		StaticRoot: staticRoot,
		Mux:        http.NewServeMux(),
	}
	s.registerRoutes()
	return s
}

func (s *Server) registerRoutes() {
	s.Mux.HandleFunc("/api/info", s.handleInfo)
	s.Mux.HandleFunc("/api/rules", s.handleRules)
	s.Mux.HandleFunc("/api/tile", s.handleTile)
	s.Mux.HandleFunc("/favicon.ico", s.handleFavicon)
	s.Mux.HandleFunc("/", s.handleStatic)
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.Mux.ServeHTTP(w, r)
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func (s *Server) handleFavicon(w http.ResponseWriter, r *http.Request) {
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleInfo(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	entries, cacheBytes := s.TileCache.Stats()
	levels := make([]LevelMeta, MaxLevel+1)
	for i := 0; i <= MaxLevel; i++ {
		levels[i] = s.Engine.LevelMetas[i]
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":            true,
		"serverMode":    true,
		"maxLevel":      MaxLevel,
		"maxGridLevel":  MaxGridLevel,
		"baseTileWorld": BaseTileWorld,
		"worldOrigin":   WorldOrigin,
		"maxZoom":       MaxZoom,
		"levels":        levels,
		"cache": map[string]any{
			"entries": entries,
			"bytes":   cacheBytes,
		},
	})
}

func (s *Server) handleRules(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	t0 := time.Now()
	var req struct {
		Level        int         `json:"level"`
		VisibleCount int64       `json:"visibleCount"`
		Rules        []RuleInput `json:"rules"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid json: "+err.Error(), http.StatusBadRequest)
		return
	}
	if req.Level < 0 || req.Level > MaxLevel {
		http.Error(w, "level out of range", http.StatusBadRequest)
		return
	}

	rs := s.RulesCache.PutOrGet(s.Engine, req.Rules)
	entries := EvaluateRulesForLevel(s.Engine, rs, req.Level, req.VisibleCount)
	evalMs := float64(time.Since(t0).Microseconds()) / 1000.0

	writeJSON(w, http.StatusOK, map[string]any{
		"rulesHash": rs.Hash,
		"level":     req.Level,
		"evalMs":    evalMs,
		"entries":   entries,
	})
}

func (s *Server) handleTile(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	q := r.URL.Query()
	parseIntParam := func(name string, def int) (int, error) {
		raw := q.Get(name)
		if raw == "" {
			return def, nil
		}
		return strconv.Atoi(raw)
	}

	level, err := parseIntParam("level", 2)
	if err != nil || level < 0 || level > MaxLevel {
		http.Error(w, "invalid level", http.StatusBadRequest)
		return
	}
	z, err := parseIntParam("z", 0)
	if err != nil || z < 0 || z > MaxZoom {
		http.Error(w, "invalid z", http.StatusBadRequest)
		return
	}
	x, err := parseIntParam("x", 0)
	if err != nil {
		http.Error(w, "invalid x", http.StatusBadRequest)
		return
	}
	y, err := parseIntParam("y", 0)
	if err != nil {
		http.Error(w, "invalid y", http.StatusBadRequest)
		return
	}

	ratio := 1.0
	if rawR := q.Get("ratio"); rawR != "" {
		if parsed, err := strconv.ParseFloat(rawR, 64); err == nil && parsed > 0 && parsed <= 1.0 {
			ratio = parsed
		}
	}
	ratioMilli := int(ratio*10000.0 + 0.5)
	if ratioMilli < 1 {
		ratioMilli = 1
	}
	if ratioMilli > 10000 {
		ratioMilli = 10000
	}

	rulesHash := strings.TrimSpace(q.Get("rulesHash"))
	if rulesHash == "" {
		rulesHash = "none"
	}
	var rs *EvaluatedRuleset
	if rulesHash != "none" {
		rs = s.RulesCache.Get(rulesHash)
		if rs == nil {
			// Fall back gracefully if rules cache doesn't contain this hash yet
			rulesHash = "none"
		}
	}

	key := TileKey{
		Level:      level,
		Z:          z,
		X:          x,
		Y:          y,
		RulesHash:  rulesHash,
		RatioMilli: ratioMilli,
	}.String()

	if cached, buildUs, ok := s.TileCache.Get(key); ok {
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Tile-Cache", "HIT")
		w.Header().Set("X-Tile-Build-Us", strconv.FormatUint(uint64(buildUs), 10))
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(cached)
		return
	}

	data, buildUs := BuildVectorTile(s.Engine, level, z, x, y, rs, ratio)
	s.TileCache.Put(key, data, buildUs)

	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Tile-Cache", "MISS")
	w.Header().Set("X-Tile-Build-Us", strconv.FormatUint(uint64(buildUs), 10))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (s *Server) handleStatic(w http.ResponseWriter, r *http.Request) {
	if s.StaticRoot == "" {
		http.NotFound(w, r)
		return
	}
	rel := strings.TrimPrefix(filepath.Clean(r.URL.Path), string(filepath.Separator))
	if rel == "." || rel == "" {
		rel = "index.html"
	}
	if strings.Contains(rel, "..") {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	fullPath := filepath.Join(s.StaticRoot, rel)
	info, err := os.Stat(fullPath)
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}
	if strings.HasSuffix(fullPath, ".wasm") {
		w.Header().Set("Content-Type", "application/wasm")
	} else if strings.HasSuffix(fullPath, ".html") {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
	} else if strings.HasSuffix(fullPath, ".js") || strings.HasSuffix(fullPath, ".mjs") {
		w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
	}
	w.Header().Set("Cache-Control", "no-cache")
	if filepath.Base(fullPath) == "index.html" {
		raw, readErr := os.ReadFile(fullPath)
		if readErr == nil {
			html := strings.Replace(string(raw), "</head>", "<script>window.__HAT_GO_SERVER__=true;</script></head>", 1)
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(html))
			return
		}
	}
	http.ServeFile(w, r, fullPath)
}

func detectStaticRoot(explicit string) string {
	if explicit != "" {
		return explicit
	}
	for _, candidate := range []string{".", ".."} {
		if _, err := os.Stat(filepath.Join(candidate, "index.html")); err == nil {
			abs, err := filepath.Abs(candidate)
			if err == nil {
				return abs
			}
			return candidate
		}
	}
	return "."
}

func main() {
	addr := flag.String("addr", ":8080", "HTTP listen address (e.g. :8080 or 127.0.0.1:8080)")
	root := flag.String("root", "", "Static root directory containing index.html")
	flag.Parse()

	staticRoot := detectStaticRoot(*root)
	srv := NewServer(staticRoot)

	displayAddr := *addr
	if strings.HasPrefix(displayAddr, ":") {
		displayAddr = "localhost" + displayAddr
	}
	fmt.Printf("The Hat Go Vector Tile Server (Niveles 0..%d)\n", MaxLevel)
	fmt.Printf("Static root : %s\n", staticRoot)
	fmt.Printf("Listening on: http://%s/\n", displayAddr)

	httpSrv := &http.Server{
		Addr:              *addr,
		Handler:           srv,
		ReadHeaderTimeout: 10 * time.Second,
	}
	log.Fatal(httpSrv.ListenAndServe())
}
