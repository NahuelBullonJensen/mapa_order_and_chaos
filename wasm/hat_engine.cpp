#include <stdint.h>
#include <stddef.h>

extern unsigned char __heap_base;

#define WASM_EXPORT(name) __attribute__((export_name(name)))

namespace {

constexpr double PI = 3.14159265358979323846;
constexpr double HALF_PI = 1.57079632679489661923;
constexpr double HR3 = 0.86602540378443864676372317075294; // sqrt(3)/2
constexpr int MAX_LEVEL = 7;
constexpr int MAX_GRID_LEVEL = 4;
constexpr int HAT_N = 13;

// -----------------------------------------------------------------------------
// Freestanding math helpers (sin dependencia de libc)
// -----------------------------------------------------------------------------
inline double w_abs(double x) { return __builtin_fabs(x); }
inline double w_sqrt(double x) { return x > 0.0 ? __builtin_sqrt(x) : 0.0; }
inline double w_hypot(double x, double y) { return __builtin_sqrt(x * x + y * y); }
inline double w_min(double a, double b) { return a < b ? a : b; }
inline double w_max(double a, double b) { return a > b ? a : b; }

double w_atan_reduced(double z) {
  // |z| <= 0.4142136 -> serie de potencias hasta z^21 (< 5e-10 de error)
  double z2 = z * z;
  double term = z;
  double sum = z;
  for (int k = 3; k <= 21; k += 2) {
    term *= -z2;
    sum += term / (double)k;
  }
  return sum;
}

double w_atan_pos(double z) {
  constexpr double TAN_PI_8 = 0.41421356237309504880;
  if (z <= TAN_PI_8) return w_atan_reduced(z);
  if (z <= 1.0) {
    return (PI * 0.25) + w_atan_reduced((z - 1.0) / (z + 1.0));
  }
  if (z <= 1.0 / TAN_PI_8) {
    double inv_z = 1.0 / z;
    return HALF_PI - ((PI * 0.25) + w_atan_reduced((inv_z - 1.0) / (inv_z + 1.0)));
  }
  return HALF_PI - w_atan_reduced(1.0 / z);
}

double w_atan2(double y, double x) {
  if (x > 0.0) {
    double a = w_atan_pos(w_abs(y) / x);
    return y < 0.0 ? -a : a;
  }
  if (x < 0.0) {
    double a = PI - w_atan_pos(w_abs(y) / (-x));
    return y < 0.0 ? -a : a;
  }
  if (y > 0.0) return HALF_PI;
  if (y < 0.0) return -HALF_PI;
  return 0.0;
}

// -----------------------------------------------------------------------------
// Arena allocator sobre memoria lineal WASM
// -----------------------------------------------------------------------------
uintptr_t g_heap_base = 0;
uintptr_t g_arena_top = 0;
uintptr_t g_persistent_end = 0;

inline void arena_init() {
  if (g_heap_base == 0) {
    g_heap_base = ((uintptr_t)(&__heap_base) + 15u) & ~(uintptr_t)15u;
    g_arena_top = g_heap_base;
    g_persistent_end = g_heap_base;
  }
}

inline uintptr_t arena_mark() { return g_arena_top; }
inline void arena_rewind(uintptr_t mark) {
  if (mark >= g_heap_base) g_arena_top = mark;
}

void* arena_alloc(size_t bytes, size_t align = 8) {
  arena_init();
  uintptr_t mask = (uintptr_t)align - 1u;
  uintptr_t aligned = (g_arena_top + mask) & ~mask;
  uintptr_t next_top = aligned + (uintptr_t)bytes;
  if (next_top < aligned) return nullptr;

  size_t cur_pages = (size_t)__builtin_wasm_memory_size(0);
  size_t cur_bytes = cur_pages << 16;
  if (next_top > cur_bytes) {
    size_t needed_pages = ((size_t)(next_top - cur_bytes) + 65535u) >> 16;
    int32_t prev = __builtin_wasm_memory_grow(0, (uint32_t)needed_pages);
    if (prev < 0) return nullptr;
  }
  g_arena_top = next_top;
  return (void*)aligned;
}

template <typename T>
inline T* arena_array(size_t count, size_t align = alignof(T)) {
  if (count == 0) count = 1;
  return (T*)arena_alloc(count * sizeof(T), align < 8 ? 8 : align);
}

// -----------------------------------------------------------------------------
// Introsort iterativo (sin recursión, O(N log N) garantizado)
// -----------------------------------------------------------------------------
template <typename Less>
void insertion_sort(int32_t* arr, int32_t lo, int32_t hi, Less less) {
  for (int32_t i = lo + 1; i <= hi; ++i) {
    int32_t key = arr[i];
    int32_t j = i - 1;
    while (j >= lo && less(key, arr[j])) {
      arr[j + 1] = arr[j];
      --j;
    }
    arr[j + 1] = key;
  }
}

template <typename Less>
void heapsort_range(int32_t* arr, int32_t lo, int32_t hi, Less less) {
  int32_t n = hi - lo + 1;
  auto sift_down = [&](int32_t start, int32_t count) {
    int32_t root = start;
    while (root * 2 + 1 < count) {
      int32_t child = root * 2 + 1;
      int32_t swap_idx = root;
      if (less(arr[lo + swap_idx], arr[lo + child])) swap_idx = child;
      if (child + 1 < count && less(arr[lo + swap_idx], arr[lo + child + 1])) swap_idx = child + 1;
      if (swap_idx == root) return;
      int32_t tmp = arr[lo + root];
      arr[lo + root] = arr[lo + swap_idx];
      arr[lo + swap_idx] = tmp;
      root = swap_idx;
    }
  };
  for (int32_t start = (n - 2) / 2; start >= 0; --start) sift_down(start, n);
  for (int32_t end = n - 1; end > 0; --end) {
    int32_t tmp = arr[lo + end];
    arr[lo + end] = arr[lo];
    arr[lo] = tmp;
    sift_down(0, end);
  }
}

template <typename Less>
void introsort_i32(int32_t* arr, int32_t n, Less less) {
  if (n <= 1) return;
  int32_t max_depth = 0;
  for (int32_t k = n; k > 1; k >>= 1) max_depth += 2;

  struct Frame { int32_t lo, hi, depth; };
  Frame stack[96];
  int sp = 0;
  stack[sp++] = {0, n - 1, max_depth};

  while (sp > 0) {
    Frame f = stack[--sp];
    int32_t lo = f.lo;
    int32_t hi = f.hi;
    if (hi - lo <= 16) {
      if (hi > lo) insertion_sort(arr, lo, hi, less);
      continue;
    }
    if (f.depth <= 0) {
      heapsort_range(arr, lo, hi, less);
      continue;
    }

    int32_t mid = lo + ((hi - lo) >> 1);
    if (less(arr[mid], arr[lo])) { int32_t t = arr[lo]; arr[lo] = arr[mid]; arr[mid] = t; }
    if (less(arr[hi], arr[lo]))  { int32_t t = arr[lo]; arr[lo] = arr[hi];  arr[hi] = t; }
    if (less(arr[hi], arr[mid])) { int32_t t = arr[mid]; arr[mid] = arr[hi]; arr[hi] = t; }

    int32_t pivot = arr[mid];
    int32_t i = lo - 1;
    int32_t j = hi + 1;
    while (true) {
      do { ++i; } while (less(arr[i], pivot));
      do { --j; } while (less(pivot, arr[j]));
      if (i >= j) break;
      int32_t t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }

    // Empujar subrango más grande primero para acotar pila a O(log N)
    int left_len = j - lo;
    int right_len = hi - (j + 1);
    if (left_len > right_len) {
      if (lo < j) stack[sp++] = {lo, j, f.depth - 1};
      if (j + 1 < hi) stack[sp++] = {j + 1, hi, f.depth - 1};
    } else {
      if (j + 1 < hi) stack[sp++] = {j + 1, hi, f.depth - 1};
      if (lo < j) stack[sp++] = {lo, j, f.depth - 1};
    }
  }
}

// -----------------------------------------------------------------------------
// Geometría base y sistema de sustitución H-T-P-F (en arena estática de DAG)
// -----------------------------------------------------------------------------
struct Pt { double x, y; };
struct Aff { double m[6]; };

inline Pt pt(double x, double y) { return {x, y}; }
inline Pt hexPt(double x, double y) { return {x + 0.5 * y, HR3 * y}; }
inline Pt padd(Pt p, Pt q) { return {p.x + q.x, p.y + q.y}; }
inline Pt psub(Pt p, Pt q) { return {p.x - q.x, p.y - q.y}; }

inline Aff aff_mul(const Aff& A, const Aff& B) {
  return {{
    A.m[0] * B.m[0] + A.m[1] * B.m[3],
    A.m[0] * B.m[1] + A.m[1] * B.m[4],
    A.m[0] * B.m[2] + A.m[1] * B.m[5] + A.m[2],
    A.m[3] * B.m[0] + A.m[4] * B.m[3],
    A.m[3] * B.m[1] + A.m[4] * B.m[4],
    A.m[3] * B.m[2] + A.m[4] * B.m[5] + A.m[5]
  }};
}

inline Aff aff_inv(const Aff& T) {
  double det = T.m[0] * T.m[4] - T.m[1] * T.m[3];
  return {{
    T.m[4] / det,
    -T.m[1] / det,
    (T.m[1] * T.m[5] - T.m[2] * T.m[4]) / det,
    -T.m[3] / det,
    T.m[0] / det,
    (T.m[2] * T.m[3] - T.m[0] * T.m[5]) / det
  }};
}

inline Aff aff_trans(double tx, double ty) { return {{1, 0, tx, 0, 1, ty}}; }
inline Aff aff_rot_cs(double c, double s) { return {{c, -s, 0, s, c, 0}}; }
inline Aff aff_rot_about(Pt p, double c, double s) {
  return aff_mul(aff_trans(p.x, p.y), aff_mul(aff_rot_cs(c, s), aff_trans(-p.x, -p.y)));
}
inline Pt transPt(const Aff& M, Pt P) {
  return {M.m[0] * P.x + M.m[1] * P.y + M.m[2], M.m[3] * P.x + M.m[4] * P.y + M.m[5]};
}
inline Aff matchSeg(Pt p, Pt q) {
  return {{q.x - p.x, p.y - q.y, p.x, q.y - p.y, q.x - p.x, p.y}};
}
inline Aff matchTwo(Pt p1, Pt q1, Pt p2, Pt q2) {
  return aff_mul(matchSeg(p2, q2), aff_inv(matchSeg(p1, q1)));
}
inline Pt intersect_lines(Pt p1, Pt q1, Pt p2, Pt q2) {
  double d = (q2.y - p2.y) * (q1.x - p1.x) - (q2.x - p2.x) * (q1.y - p1.y);
  double uA = ((q2.x - p2.x) * (p1.y - p2.y) - (q2.y - p2.y) * (p1.x - p2.x)) / d;
  return {p1.x + uA * (q1.x - p1.x), p1.y + uA * (q1.y - p1.y)};
}

// Datos estáticos de HAT_OUTLINE (13 vértices)
bool g_hat_static_init = false;
Pt g_hat_outline[HAT_N];
double g_hat_cx = 0.0;
double g_hat_cy = 0.0;
float g_hat_verts_f32[HAT_N * 2];
uint16_t g_hat_tri_indices[33];
float g_hat_edges_quad_f32[HAT_N * 6 * 6];

void init_hat_geometry() {
  if (g_hat_static_init) return;
  g_hat_static_init = true;

  const int hx[HAT_N] = {0, -1, 0, 2, 2, 4, 5, 4, 3, 2, 0, 0, -1};
  const int hy[HAT_N] = {0, -1, -2, -2, -1, -2, -1, 0, 0, 2, 3, 2, 2};
  g_hat_cx = 0.0;
  g_hat_cy = 0.0;
  for (int i = 0; i < HAT_N; ++i) {
    g_hat_outline[i] = hexPt((double)hx[i], (double)hy[i]);
    g_hat_verts_f32[i * 2] = (float)g_hat_outline[i].x;
    g_hat_verts_f32[i * 2 + 1] = (float)g_hat_outline[i].y;
    g_hat_cx += g_hat_outline[i].x;
    g_hat_cy += g_hat_outline[i].y;
  }
  g_hat_cx /= HAT_N;
  g_hat_cy /= HAT_N;

  // Ear clipping exacto sobre HAT_OUTLINE
  double area2 = 0.0;
  for (int i = 0; i < HAT_N; ++i) {
    Pt a = g_hat_outline[i];
    Pt b = g_hat_outline[(i + 1) % HAT_N];
    area2 += a.x * b.y - b.x * a.y;
  }
  double orient = area2 >= 0.0 ? 1.0 : -1.0;

  auto cross2 = [](Pt a, Pt b, Pt c) -> double {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  };
  auto point_in_tri = [&](Pt p, Pt a, Pt b, Pt c) -> bool {
    double c1 = cross2(a, b, p) * orient;
    double c2 = cross2(b, c, p) * orient;
    double c3 = cross2(c, a, p) * orient;
    return c1 >= -1e-9 && c2 >= -1e-9 && c3 >= -1e-9;
  };

  int ring[HAT_N];
  int m = HAT_N;
  for (int i = 0; i < HAT_N; ++i) ring[i] = i;

  int out_idx = 0;
  int cursor = 0;
  int guard = HAT_N * HAT_N;
  while (m > 3 && guard-- > 0) {
    bool clipped = false;
    for (int step = 0; step < m; ++step) {
      int idx = (cursor + step) % m;
      int prev = ring[(idx - 1 + m) % m];
      int curr = ring[idx];
      int next = ring[(idx + 1) % m];
      Pt a = g_hat_outline[prev], b = g_hat_outline[curr], c = g_hat_outline[next];
      if (cross2(a, b, c) * orient <= 1e-9) continue;

      bool has_inside = false;
      for (int k = 0; k < m; ++k) {
        int pk = ring[k];
        if (pk == prev || pk == curr || pk == next) continue;
        if (point_in_tri(g_hat_outline[pk], a, b, c)) {
          has_inside = true;
          break;
        }
      }
      if (has_inside) continue;

      g_hat_tri_indices[out_idx++] = (uint16_t)prev;
      g_hat_tri_indices[out_idx++] = (uint16_t)curr;
      g_hat_tri_indices[out_idx++] = (uint16_t)next;
      for (int k = idx; k + 1 < m; ++k) ring[k] = ring[k + 1];
      --m;
      cursor = idx % m;
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (m == 3 && out_idx + 3 <= 33) {
    g_hat_tri_indices[out_idx++] = (uint16_t)ring[0];
    g_hat_tri_indices[out_idx++] = (uint16_t)ring[1];
    g_hat_tri_indices[out_idx++] = (uint16_t)ring[2];
  }

  const float quad_uv[6][2] = {
    {0, -1}, {1, -1}, {1, 1},
    {0, -1}, {1, 1}, {0, 1}
  };
  int ptr = 0;
  for (int i = 0; i < HAT_N; ++i) {
    Pt a = g_hat_outline[i];
    Pt b = g_hat_outline[(i + 1) % HAT_N];
    for (int q = 0; q < 6; ++q) {
      g_hat_edges_quad_f32[ptr++] = (float)a.x;
      g_hat_edges_quad_f32[ptr++] = (float)a.y;
      g_hat_edges_quad_f32[ptr++] = (float)b.x;
      g_hat_edges_quad_f32[ptr++] = (float)b.y;
      g_hat_edges_quad_f32[ptr++] = quad_uv[q][0];
      g_hat_edges_quad_f32[ptr++] = quad_uv[q][1];
    }
  }
}

// Códigos coincidentes con Escalón 2
enum LabelCode : uint8_t { L_T = 0, L_H = 1, L_H1 = 2, L_F = 3, L_P = 4 };
enum MetaTypeCode : uint8_t { M_H0 = 0, M_T0 = 1, M_F0 = 2, M_P0 = 3 };
enum KindCode : uint8_t { K_ANY = 0, K_H = 1, K_T = 2, K_P = 3, K_F = 4 };
static constexpr uint8_t KIND_TO_META_TYPE[5] = {0, M_H0, M_T0, M_P0, M_F0};

struct DAGChild {
  Aff T;
  int node_idx;
};

struct DAGNode {
  bool is_leaf;
  uint8_t label_code;
  uint8_t meta_type_code;
  int8_t meta_level;
  uint8_t meta_kind_code; // KindCode
  uint8_t shape_len;
  Pt shape[6];
  int child_count;
  DAGChild children[29];

  // Memo de conteo DAG
  int32_t sub_tiles;
  int32_t sub_meta_counts[5];
  int32_t sub_meta_verts[5];
};

// Máximo de nodos DAG hasta nivel 7: 5 hojas + 1 patch + 4*(8 niveles) <= 64
constexpr int MAX_DAG_NODES = 128;
DAGNode g_nodes[MAX_DAG_NODES];
int g_node_count = 0;
int g_level_roots[MAX_LEVEL + 1][4]; // [H, T, P, F]
int g_built_dag_level = -1;

int alloc_dag_node() {
  int idx = g_node_count++;
  DAGNode& n = g_nodes[idx];
  n.is_leaf = false;
  n.label_code = 0;
  n.meta_type_code = 0;
  n.meta_level = -1;
  n.meta_kind_code = 0;
  n.shape_len = 0;
  n.child_count = 0;
  n.sub_tiles = -1;
  return idx;
}

void dag_add_child(int parent_idx, const Aff& T, int child_idx) {
  DAGNode& p = g_nodes[parent_idx];
  int c = p.child_count++;
  p.children[c].T = T;
  p.children[c].node_idx = child_idx;
}

Pt dag_eval_child(int parent_idx, int n, int vert_i) {
  const DAGChild& ch = g_nodes[parent_idx].children[n];
  return transPt(ch.T, g_nodes[ch.node_idx].shape[vert_i]);
}

void dag_recentre(int idx) {
  DAGNode& n = g_nodes[idx];
  double cx = 0.0, cy = 0.0;
  for (int i = 0; i < n.shape_len; ++i) {
    cx += n.shape[i].x;
    cy += n.shape[i].y;
  }
  cx /= n.shape_len;
  cy /= n.shape_len;
  for (int i = 0; i < n.shape_len; ++i) {
    n.shape[i].x -= cx;
    n.shape[i].y -= cy;
  }
  Aff tr = aff_trans(-cx, -cy);
  for (int i = 0; i < n.child_count; ++i) {
    n.children[i].T = aff_mul(tr, n.children[i].T);
  }
}

void compute_dag_counts(int idx) {
  DAGNode& n = g_nodes[idx];
  if (n.sub_tiles >= 0) return;

  n.sub_tiles = 0;
  for (int k = 0; k < 5; ++k) {
    n.sub_meta_counts[k] = 0;
    n.sub_meta_verts[k] = 0;
  }
  if (n.is_leaf) {
    n.sub_tiles = 1;
    return;
  }
  if (n.meta_level >= 0 && n.meta_level <= MAX_GRID_LEVEL && n.shape_len > 0) {
    n.sub_meta_counts[n.meta_level] += 1;
    n.sub_meta_verts[n.meta_level] += n.shape_len;
  }
  for (int i = 0; i < n.child_count; ++i) {
    int cidx = n.children[i].node_idx;
    compute_dag_counts(cidx);
    const DAGNode& ch = g_nodes[cidx];
    n.sub_tiles += ch.sub_tiles;
    for (int k = 0; k < 5; ++k) {
      n.sub_meta_counts[k] += ch.sub_meta_counts[k];
      n.sub_meta_verts[k] += ch.sub_meta_verts[k];
    }
  }
}

void ensure_dag_level(int target_level) {
  init_hat_geometry();
  if (target_level < 0) target_level = 0;
  if (target_level > MAX_LEVEL) target_level = MAX_LEVEL;

  if (g_built_dag_level < 0) {
    g_node_count = 0;

    auto make_leaf = [](LabelCode lc, MetaTypeCode mt) -> int {
      int idx = alloc_dag_node();
      DAGNode& n = g_nodes[idx];
      n.is_leaf = true;
      n.label_code = lc;
      n.meta_type_code = mt;
      return idx;
    };

    int h1_hat = make_leaf(L_H1, M_H0);
    int h_hat  = make_leaf(L_H,  M_H0);
    int t_hat  = make_leaf(L_T,  M_T0);
    int p_hat  = make_leaf(L_P,  M_P0);
    int f_hat  = make_leaf(L_F,  M_F0);

    // Base H0
    int H0 = alloc_dag_node();
    {
      DAGNode& n = g_nodes[H0];
      n.meta_level = 0; n.meta_kind_code = K_H; n.shape_len = 6;
      n.shape[0] = pt(0, 0); n.shape[1] = pt(4, 0); n.shape[2] = pt(4.5, HR3);
      n.shape[3] = pt(2.5, 5 * HR3); n.shape[4] = pt(1.5, 5 * HR3); n.shape[5] = pt(-0.5, HR3);
      dag_add_child(H0, matchTwo(g_hat_outline[5], g_hat_outline[7], n.shape[5], n.shape[0]), h_hat);
      dag_add_child(H0, matchTwo(g_hat_outline[9], g_hat_outline[11], n.shape[1], n.shape[2]), h_hat);
      dag_add_child(H0, matchTwo(g_hat_outline[5], g_hat_outline[7], n.shape[3], n.shape[4]), h_hat);
      Aff m_inner = aff_mul(
        Aff{{-0.5, -HR3, 0, HR3, -0.5, 0}},
        Aff{{0.5, 0, 0, 0, -0.5, 0}}
      );
      dag_add_child(H0, aff_mul(aff_trans(2.5, HR3), m_inner), h1_hat);
      dag_recentre(H0);
    }

    // Base T0
    int T0 = alloc_dag_node();
    {
      DAGNode& n = g_nodes[T0];
      n.meta_level = 0; n.meta_kind_code = K_T; n.shape_len = 3;
      n.shape[0] = pt(0, 0); n.shape[1] = pt(3, 0); n.shape[2] = pt(1.5, 3 * HR3);
      dag_add_child(T0, Aff{{0.5, 0, 0.5, 0, 0.5, HR3}}, t_hat);
      dag_recentre(T0);
    }

    // Base P0
    int P0 = alloc_dag_node();
    {
      DAGNode& n = g_nodes[P0];
      n.meta_level = 0; n.meta_kind_code = K_P; n.shape_len = 4;
      n.shape[0] = pt(0, 0); n.shape[1] = pt(4, 0); n.shape[2] = pt(3, 2 * HR3); n.shape[3] = pt(-1, 2 * HR3);
      dag_add_child(P0, Aff{{0.5, 0, 1.5, 0, 0.5, HR3}}, p_hat);
      Aff m_p2 = aff_mul(Aff{{0.5, HR3, 0, -HR3, 0.5, 0}}, Aff{{0.5, 0, 0, 0, 0.5, 0}});
      dag_add_child(P0, aff_mul(aff_trans(0, 2 * HR3), m_p2), p_hat);
      dag_recentre(P0);
    }

    // Base F0
    int F0 = alloc_dag_node();
    {
      DAGNode& n = g_nodes[F0];
      n.meta_level = 0; n.meta_kind_code = K_F; n.shape_len = 5;
      n.shape[0] = pt(0, 0); n.shape[1] = pt(3, 0); n.shape[2] = pt(3.5, HR3);
      n.shape[3] = pt(3, 2 * HR3); n.shape[4] = pt(-1, 2 * HR3);
      dag_add_child(F0, Aff{{0.5, 0, 1.5, 0, 0.5, HR3}}, f_hat);
      Aff m_f2 = aff_mul(Aff{{0.5, HR3, 0, -HR3, 0.5, 0}}, Aff{{0.5, 0, 0, 0, 0.5, 0}});
      dag_add_child(F0, aff_mul(aff_trans(0, 2 * HR3), m_f2), f_hat);
      dag_recentre(F0);
    }

    g_level_roots[0][0] = H0;
    g_level_roots[0][1] = T0;
    g_level_roots[0][2] = P0;
    g_level_roots[0][3] = F0;
    g_built_dag_level = 0;
  }

  // Reglas PATCH_RULES codificadas: kind 0=H, 1=T, 2=P, 3=F
  struct PatchRule { int8_t len; int8_t a, b, c, d, e, f; };
  static const PatchRule PATCH_RULES[29] = {
    {1, 0, 0, 0, 0, 0, 0},
    {4, 0, 0, 2, 2, 0, 0},
    {4, 1, 0, 0, 2, 0, 0},
    {4, 2, 0, 2, 2, 0, 0},
    {4, 3, 0, 0, 2, 0, 0},
    {4, 4, 4, 2, 2, 0, 0},
    {4, 0, 4, 3, 3, 0, 0},
    {4, 2, 4, 3, 3, 0, 0},
    {6, 4, 1, 3, 2, 3, 0},
    {4, 8, 3, 0, 0, 0, 0},
    {4, 9, 2, 2, 0, 0, 0},
    {4, 10, 2, 0, 0, 0, 0},
    {4, 11, 4, 2, 2, 0, 0},
    {4, 12, 0, 0, 2, 0, 0},
    {4, 13, 0, 3, 3, 0, 0},
    {4, 14, 2, 3, 1, 0, 0},
    {4, 15, 3, 0, 4, 0, 0},
    {4, 8, 2, 3, 1, 0, 0},
    {4, 17, 3, 0, 0, 0, 0},
    {4, 18, 2, 2, 0, 0, 0},
    {4, 19, 2, 0, 2, 0, 0},
    {4, 20, 4, 3, 3, 0, 0},
    {4, 20, 0, 2, 2, 0, 0},
    {4, 22, 0, 0, 2, 0, 0},
    {4, 23, 4, 3, 3, 0, 0},
    {4, 23, 0, 3, 3, 0, 0},
    {4, 16, 0, 2, 2, 0, 0},
    {6, 9, 4, 0, 2, 1, 2},
    {4, 4, 0, 3, 3, 0, 0}
  };

  const Aff IDENT = {{1, 0, 0, 0, 1, 0}};

  while (g_built_dag_level < target_level) {
    int prev_lv = g_built_dag_level;
    int next_lv = prev_lv + 1;
    const int* prev_shapes = g_level_roots[prev_lv];

    // Construimos patch temporal al final del arreglo de nodos y lo reutilizamos
    int saved_node_count = g_node_count;
    int patch_idx = alloc_dag_node();
    DAGNode& patch = g_nodes[patch_idx];

    for (int i = 0; i < 29; ++i) {
      const PatchRule& r = PATCH_RULES[i];
      if (r.len == 1) {
        dag_add_child(patch_idx, IDENT, prev_shapes[r.a]);
      } else if (r.len == 4) {
        const DAGNode& ch_geom = g_nodes[patch.children[r.a].node_idx];
        const Aff& Tr = patch.children[r.a].T;
        Pt Ppt = transPt(Tr, ch_geom.shape[(r.b + 1) % ch_geom.shape_len]);
        Pt Qpt = transPt(Tr, ch_geom.shape[r.b]);
        int nshp_idx = prev_shapes[r.c];
        const DAGNode& nshp = g_nodes[nshp_idx];
        dag_add_child(
          patch_idx,
          matchTwo(nshp.shape[r.d], nshp.shape[(r.d + 1) % nshp.shape_len], Ppt, Qpt),
          nshp_idx
        );
      } else {
        const DAGChild& chP = patch.children[r.a];
        const DAGChild& chQ = patch.children[r.c];
        Pt Ppt = transPt(chQ.T, g_nodes[chQ.node_idx].shape[r.d]);
        Pt Qpt = transPt(chP.T, g_nodes[chP.node_idx].shape[r.b]);
        int nshp_idx = prev_shapes[r.e];
        const DAGNode& nshp = g_nodes[nshp_idx];
        dag_add_child(
          patch_idx,
          matchTwo(nshp.shape[r.f], nshp.shape[(r.f + 1) % nshp.shape_len], Ppt, Qpt),
          nshp_idx
        );
      }
    }

    Pt bps1 = dag_eval_child(patch_idx, 8, 2);
    Pt bps2 = dag_eval_child(patch_idx, 21, 2);
    Pt rbps = transPt(aff_rot_about(bps1, -0.5, -HR3), bps2);
    Pt p72 = dag_eval_child(patch_idx, 7, 2);
    Pt p252 = dag_eval_child(patch_idx, 25, 2);
    Pt llc = intersect_lines(bps1, rbps, dag_eval_child(patch_idx, 6, 2), p72);
    Pt w = psub(dag_eval_child(patch_idx, 6, 2), llc);

    // Reutilizamos el slot de patch_idx? No, primero creamos los 4 nuevos nodos y copiamos patch fuera o lo dejamos después de saved_node_count
    int new_H = alloc_dag_node();
    {
      DAGNode& n = g_nodes[new_H];
      n.meta_level = (int8_t)next_lv; n.meta_kind_code = K_H; n.shape_len = 6;
      n.shape[0] = llc;
      n.shape[1] = bps1;
      w = transPt(aff_rot_cs(0.5, -HR3), w);
      n.shape[2] = padd(n.shape[1], w);
      n.shape[3] = dag_eval_child(patch_idx, 14, 2);
      w = transPt(aff_rot_cs(0.5, -HR3), w);
      n.shape[4] = psub(n.shape[3], w);
      n.shape[5] = dag_eval_child(patch_idx, 6, 2);
      static const int H_CH[10] = {0, 9, 16, 27, 26, 6, 1, 8, 10, 15};
      for (int k = 0; k < 10; ++k) {
        const DAGChild& src = patch.children[H_CH[k]];
        dag_add_child(new_H, src.T, src.node_idx);
      }
      dag_recentre(new_H);
    }

    int new_P = alloc_dag_node();
    {
      DAGNode& n = g_nodes[new_P];
      n.meta_level = (int8_t)next_lv; n.meta_kind_code = K_P; n.shape_len = 4;
      n.shape[0] = p72; n.shape[1] = padd(p72, psub(bps1, llc)); n.shape[2] = bps1; n.shape[3] = llc;
      static const int P_CH[5] = {7, 2, 3, 4, 28};
      for (int k = 0; k < 5; ++k) {
        const DAGChild& src = patch.children[P_CH[k]];
        dag_add_child(new_P, src.T, src.node_idx);
      }
      dag_recentre(new_P);
    }

    int new_F = alloc_dag_node();
    {
      DAGNode& n = g_nodes[new_F];
      n.meta_level = (int8_t)next_lv; n.meta_kind_code = K_F; n.shape_len = 5;
      n.shape[0] = bps2;
      n.shape[1] = dag_eval_child(patch_idx, 24, 2);
      n.shape[2] = dag_eval_child(patch_idx, 25, 0);
      n.shape[3] = p252;
      n.shape[4] = padd(p252, psub(llc, bps1));
      static const int F_CH[6] = {21, 20, 22, 23, 24, 25};
      for (int k = 0; k < 6; ++k) {
        const DAGChild& src = patch.children[F_CH[k]];
        dag_add_child(new_F, src.T, src.node_idx);
      }
      dag_recentre(new_F);
    }

    int new_T = alloc_dag_node();
    {
      const DAGNode& nh = g_nodes[new_H];
      Pt AAA = nh.shape[2];
      // Nota: new_H ya fue recentrado por la misma traslación en todos sus vértices,
      // de modo que AAA, BBB y CCC tienen el desplazamiento consistente de new_H,
      // y recentre(new_T) lo centra exactamente igual que en HatEngine.
      Pt BBB = padd(nh.shape[1], psub(nh.shape[4], nh.shape[5]));
      Pt CCC = transPt(aff_rot_about(BBB, 0.5, -HR3), AAA);
      DAGNode& n = g_nodes[new_T];
      n.meta_level = (int8_t)next_lv; n.meta_kind_code = K_T; n.shape_len = 3;
      n.shape[0] = BBB; n.shape[1] = CCC; n.shape[2] = AAA;
      const DAGChild& src = patch.children[11];
      dag_add_child(new_T, src.T, src.node_idx);
      dag_recentre(new_T);
    }

    // Compactamos sobrescribiendo el patch temporal con los 4 nodos nuevos
    for (int k = 0; k < 4; ++k) {
      g_nodes[saved_node_count + k] = g_nodes[saved_node_count + 1 + k];
    }
    g_node_count = saved_node_count + 4;
    g_level_roots[next_lv][0] = saved_node_count + 0; // H
    g_level_roots[next_lv][1] = saved_node_count + 3; // T
    g_level_roots[next_lv][2] = saved_node_count + 1; // P
    g_level_roots[next_lv][3] = saved_node_count + 2; // F
    g_built_dag_level = next_lv;
  }
}

// -----------------------------------------------------------------------------
// Estado del nivel activo en memoria lineal WASM
// -----------------------------------------------------------------------------
struct MetaLevelArrays {
  int32_t count;
  int32_t total_verts;
  uint8_t* kind;
  uint8_t* ancestor_kinds; // count * 5
  int32_t* vert_offsets;   // count + 1
  float* verts;            // total_verts * 2
  float* centroids;        // count * 2
  float* bboxes;           // count * 4
  float* edge_constraints; // total_verts * 3
  int32_t* max_tile_index; // count
};

struct ActiveLevel {
  int32_t level;
  int32_t tile_count;
  int32_t* tile_ancestors; // tile_count * 5
  MetaLevelArrays metas[5];
};

ActiveLevel g_active = {-1, 0, nullptr, {}};
uint32_t g_level_info[11];
uint32_t g_grid_info[5];
int32_t g_meta_counts[5];

void write_convex_text_geom(
  const double* sx,
  const double* sy,
  int nv,
  float* out_centroids,
  int c_off,
  float* out_ec,
  int ec_off
) {
  double area2 = 0.0, cx = 0.0, cy = 0.0;
  for (int i = 0; i < nv; ++i) {
    int j = (i + 1) % nv;
    double x0 = sx[i], y0 = sy[i], x1 = sx[j], y1 = sy[j];
    double cross = x0 * y1 - x1 * y0;
    area2 += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  if (w_abs(area2) > 1e-9) {
    cx /= 3.0 * area2;
    cy /= 3.0 * area2;
  } else {
    cx = 0.0; cy = 0.0;
    for (int i = 0; i < nv; ++i) { cx += sx[i]; cy += sy[i]; }
    cx /= nv; cy /= nv;
  }
  out_centroids[c_off] = (float)cx;
  out_centroids[c_off + 1] = (float)cy;

  for (int i = 0; i < nv; ++i) {
    int j = (i + 1) % nv;
    double x0 = sx[i], y0 = sy[i];
    double dx = sx[j] - x0, dy = sy[j] - y0;
    double len = w_hypot(dx, dy);
    int p = ec_off + i * 3;
    if (len < 1e-9) {
      out_ec[p] = 0.0f;
      out_ec[p + 1] = 0.0f;
      out_ec[p + 2] = 1e30f;
    } else {
      double nx = -dy / len;
      double ny = dx / len;
      out_ec[p] = (float)w_abs(nx);
      out_ec[p + 1] = (float)w_abs(ny);
      out_ec[p + 2] = (float)w_abs((cx - x0) * nx + (cy - y0) * ny);
    }
  }
}

struct CollectCtx {
  float* raw_mat;
  double* raw_cx;
  double* raw_cy;
  float* raw_bbox;
  uint8_t* raw_lm;
  int32_t* raw_anc;
  int32_t tile_cursor;
  int32_t meta_cursors[5];
  int32_t vert_cursors[5];
  int32_t anc_meta_ids[5];
  uint8_t anc_kinds[MAX_LEVEL + 1];
};

void collect_rec(
  int node_idx,
  double m0, double m1, double m2,
  double m3, double m4, double m5,
  CollectCtx& ctx
) {
  const DAGNode& node = g_nodes[node_idx];
  if (node.is_leaf) {
    int32_t t = ctx.tile_cursor++;
    size_t mo = (size_t)t * 6u;
    ctx.raw_mat[mo]     = (float)m0;
    ctx.raw_mat[mo + 1] = (float)m1;
    ctx.raw_mat[mo + 2] = (float)m2;
    ctx.raw_mat[mo + 3] = (float)m3;
    ctx.raw_mat[mo + 4] = (float)m4;
    ctx.raw_mat[mo + 5] = (float)m5;

    ctx.raw_cx[t] = m0 * g_hat_cx + m1 * g_hat_cy + m2;
    ctx.raw_cy[t] = m3 * g_hat_cx + m4 * g_hat_cy + m5;

    double minX = 1e300, maxX = -1e300, minY = 1e300, maxY = -1e300;
    for (int i = 0; i < HAT_N; ++i) {
      double ox = g_hat_outline[i].x, oy = g_hat_outline[i].y;
      double vx = m0 * ox + m1 * oy + m2;
      double vy = m3 * ox + m4 * oy + m5;
      if (vx < minX) minX = vx;
      if (vx > maxX) maxX = vx;
      if (vy < minY) minY = vy;
      if (vy > maxY) maxY = vy;
    }
    size_t bo = (size_t)t * 4u;
    ctx.raw_bbox[bo]     = (float)minX;
    ctx.raw_bbox[bo + 1] = (float)maxX;
    ctx.raw_bbox[bo + 2] = (float)minY;
    ctx.raw_bbox[bo + 3] = (float)maxY;

    ctx.raw_lm[t] = (uint8_t)((node.label_code << 4) | (node.meta_type_code & 0x0F));

    size_t ao = (size_t)t * 5u;
    for (int lv = 0; lv <= MAX_GRID_LEVEL; ++lv) {
      ctx.raw_anc[ao + lv] = ctx.anc_meta_ids[lv];
    }
    return;
  }

  int lv = node.meta_level;
  bool added_meta = false;
  bool added_kind = false;

  if (lv >= 0 && lv <= MAX_LEVEL && node.meta_kind_code != 0) {
    ctx.anc_kinds[lv] = node.meta_kind_code;
    added_kind = true;
  }

  if (lv >= 0 && lv <= MAX_GRID_LEVEL && node.shape_len > 0) {
    MetaLevelArrays& meta = g_active.metas[lv];
    int32_t m_idx = ctx.meta_cursors[lv]++;
    int32_t v_start = ctx.vert_cursors[lv];
    int nv = node.shape_len;
    ctx.vert_cursors[lv] = v_start + nv;

    meta.kind[m_idx] = node.meta_kind_code;
    size_t ako = (size_t)m_idx * 5u;
    for (int k = 0; k < 5; ++k) meta.ancestor_kinds[ako + k] = ctx.anc_kinds[k];
    meta.vert_offsets[m_idx] = v_start;
    meta.vert_offsets[m_idx + 1] = v_start + nv;

    double sx[8], sy[8];
    double minX = 1e300, maxX = -1e300, minY = 1e300, maxY = -1e300;
    for (int i = 0; i < nv; ++i) {
      double px = node.shape[i].x, py = node.shape[i].y;
      double vx = m0 * px + m1 * py + m2;
      double vy = m3 * px + m4 * py + m5;
      sx[i] = vx;
      sy[i] = vy;
      size_t vo = ((size_t)v_start + (size_t)i) * 2u;
      meta.verts[vo] = (float)vx;
      meta.verts[vo + 1] = (float)vy;
      if (vx < minX) minX = vx;
      if (vx > maxX) maxX = vx;
      if (vy < minY) minY = vy;
      if (vy > maxY) maxY = vy;
    }
    size_t mbo = (size_t)m_idx * 4u;
    meta.bboxes[mbo]     = (float)minX;
    meta.bboxes[mbo + 1] = (float)maxX;
    meta.bboxes[mbo + 2] = (float)minY;
    meta.bboxes[mbo + 3] = (float)maxY;

    write_convex_text_geom(sx, sy, nv, meta.centroids, m_idx * 2, meta.edge_constraints, v_start * 3);

    ctx.anc_meta_ids[lv] = m_idx;
    added_meta = true;
  }

  for (int i = 0; i < node.child_count; ++i) {
    const DAGChild& ch = node.children[i];
    const double* c = ch.T.m;
    collect_rec(
      ch.node_idx,
      m0 * c[0] + m1 * c[3],
      m0 * c[1] + m1 * c[4],
      m0 * c[2] + m1 * c[5] + m2,
      m3 * c[0] + m4 * c[3],
      m3 * c[1] + m4 * c[4],
      m3 * c[2] + m4 * c[5] + m5,
      ctx
    );
  }

  if (added_meta) ctx.anc_meta_ids[lv] = -1;
  if (added_kind) ctx.anc_kinds[lv] = 0;
}

// -----------------------------------------------------------------------------
// Reglas de selección en WASM
// -----------------------------------------------------------------------------
struct RuleIn {
  int32_t id;
  int32_t layer;
  int32_t z_order;
  int32_t enabled;
  int32_t target_kind;
  int32_t target_level;
  int32_t parent_level; // -1 si sin restricción
  int32_t parent_kind;
  int32_t want_poly;
  int32_t want_text;
};

struct RuleOutDesc {
  uint32_t rule_id;
  uint32_t raw_count;
  uint32_t effective_count;
  uint32_t covered_count;
  uint32_t effective_tile_count;
  uint32_t poly_verts_ptr;
  uint32_t poly_verts_len;
  uint32_t edge_segs_ptr;
  uint32_t edge_segs_len;
  uint32_t text_count;
  uint32_t text_centroids_ptr;
  uint32_t text_bboxes_ptr;
  uint32_t text_ec_offsets_ptr;
  uint32_t text_ec_ptr;
  uint32_t text_ec_len;
};

RuleIn* g_rule_input_buf = nullptr;
int32_t g_rule_input_cap = 0;

} // namespace

// -----------------------------------------------------------------------------
// API Exportada a JavaScript / Web Worker
// -----------------------------------------------------------------------------
extern "C" {

WASM_EXPORT("get_hat_verts_ptr")
uint32_t get_hat_verts_ptr() {
  init_hat_geometry();
  return (uint32_t)(uintptr_t)g_hat_verts_f32;
}

WASM_EXPORT("get_hat_tri_indices_ptr")
uint32_t get_hat_tri_indices_ptr() {
  init_hat_geometry();
  return (uint32_t)(uintptr_t)g_hat_tri_indices;
}

WASM_EXPORT("get_hat_tri_count")
int32_t get_hat_tri_count() {
  return 33;
}

WASM_EXPORT("get_hat_edges_quad_ptr")
uint32_t get_hat_edges_quad_ptr() {
  init_hat_geometry();
  return (uint32_t)(uintptr_t)g_hat_edges_quad_f32;
}

WASM_EXPORT("get_heap_bytes")
uint32_t get_heap_bytes() {
  return (uint32_t)(__builtin_wasm_memory_size(0) << 16);
}

WASM_EXPORT("get_meta_counts_ptr")
uint32_t get_meta_counts_ptr() {
  return (uint32_t)(uintptr_t)g_meta_counts;
}

WASM_EXPORT("release_scratch")
void release_scratch() {
  arena_rewind(g_persistent_end);
}

WASM_EXPORT("build_level")
int32_t build_level(int32_t level) {
  if (level < 0) level = 0;
  if (level > MAX_LEVEL) level = MAX_LEVEL;

  arena_init();
  arena_rewind(g_heap_base);
  g_persistent_end = g_heap_base;
  g_active.level = -1;

  ensure_dag_level(level);
  int root_idx = g_level_roots[level][0];
  compute_dag_counts(root_idx);
  const DAGNode& root = g_nodes[root_idx];
  int32_t N = root.sub_tiles;

  // 1) Asignar zona persistente de metateselas y tile_ancestors
  g_active.level = level;
  g_active.tile_count = N;
  g_active.tile_ancestors = arena_array<int32_t>((size_t)N * 5u);
  if (!g_active.tile_ancestors) return 0;

  for (int lv = 0; lv <= MAX_GRID_LEVEL; ++lv) {
    int32_t M = root.sub_meta_counts[lv];
    int32_t TV = root.sub_meta_verts[lv];
    g_meta_counts[lv] = M;
    MetaLevelArrays& meta = g_active.metas[lv];
    meta.count = M;
    meta.total_verts = TV;
    meta.kind = arena_array<uint8_t>((size_t)M);
    meta.ancestor_kinds = arena_array<uint8_t>((size_t)M * 5u);
    meta.vert_offsets = arena_array<int32_t>((size_t)M + 1u);
    meta.verts = arena_array<float>((size_t)TV * 2u);
    meta.centroids = arena_array<float>((size_t)M * 2u);
    meta.bboxes = arena_array<float>((size_t)M * 4u);
    meta.edge_constraints = arena_array<float>((size_t)TV * 3u);
    meta.max_tile_index = arena_array<int32_t>((size_t)M);
    if (!meta.kind || !meta.ancestor_kinds || !meta.vert_offsets ||
        !meta.verts || !meta.centroids || !meta.bboxes ||
        !meta.edge_constraints || !meta.max_tile_index) {
      return 0;
    }
    for (int32_t i = 0; i < M; ++i) meta.max_tile_index[i] = -1;
    meta.vert_offsets[0] = 0;
  }

  g_persistent_end = arena_mark();

  // 2) Buffers temporales (scratch) para recolección y ordenamiento radial
  CollectCtx ctx;
  ctx.tile_cursor = 0;
  for (int k = 0; k < 5; ++k) {
    ctx.meta_cursors[k] = 0;
    ctx.vert_cursors[k] = 0;
    ctx.anc_meta_ids[k] = -1;
  }
  for (int k = 0; k <= MAX_LEVEL; ++k) ctx.anc_kinds[k] = 0;

  ctx.raw_mat  = arena_array<float>((size_t)N * 6u);
  ctx.raw_cx   = arena_array<double>((size_t)N);
  ctx.raw_cy   = arena_array<double>((size_t)N);
  ctx.raw_bbox = arena_array<float>((size_t)N * 4u);
  ctx.raw_lm   = arena_array<uint8_t>((size_t)N);
  ctx.raw_anc  = arena_array<int32_t>((size_t)N * 5u);
  int32_t* perm = arena_array<int32_t>((size_t)N);
  if (!ctx.raw_mat || !ctx.raw_cx || !ctx.raw_cy || !ctx.raw_bbox ||
      !ctx.raw_lm || !ctx.raw_anc || !perm) {
    return 0;
  }

  collect_rec(root_idx, 1, 0, 0, 0, 1, 0, ctx);

  double gcx = 0.0, gcy = 0.0;
  for (int32_t i = 0; i < N; ++i) {
    gcx += ctx.raw_cx[i];
    gcy += ctx.raw_cy[i];
  }
  gcx /= (double)N;
  gcy /= (double)N;

  // Sobrescribimos raw_cx/raw_cy in-place con dist/ang para ahorrar 20+ MB en Nivel 7
  double* dist = ctx.raw_cx;
  double* ang = ctx.raw_cy;
  for (int32_t i = 0; i < N; ++i) {
    double dx = ctx.raw_cx[i] - gcx;
    double dy = ctx.raw_cy[i] - gcy;
    dist[i] = w_hypot(dx, dy);
    ang[i] = w_atan2(dy, dx);
    perm[i] = i;
  }

  introsort_i32(perm, N, [&](int32_t a, int32_t b) -> bool {
    double diff = dist[a] - dist[b];
    if (diff < -1e-4) return true;
    if (diff > 1e-4) return false;
    return ang[a] < ang[b];
  });

  int32_t first_src = perm[0];
  size_t fmo = (size_t)first_src * 6u;
  double anchor_x = (double)ctx.raw_mat[fmo + 0] * g_hat_cx + (double)ctx.raw_mat[fmo + 1] * g_hat_cy + (double)ctx.raw_mat[fmo + 2];
  double anchor_y = (double)ctx.raw_mat[fmo + 3] * g_hat_cx + (double)ctx.raw_mat[fmo + 4] * g_hat_cy + (double)ctx.raw_mat[fmo + 5];
  float ax_f = (float)anchor_x;
  float ay_f = (float)anchor_y;

  // 3) Reservar buffers de salida en scratch y empaquetar ordenados
  float* tile_instances = arena_array<float>((size_t)N * 8u);
  int32_t* tile_meta_prefix = arena_array<int32_t>(((size_t)N + 1u) * 4u);
  float* bounds_prefix = arena_array<float>(((size_t)N + 1u) * 4u);
  int32_t M0 = g_active.metas[0].count;
  uint8_t* base_type_code = arena_array<uint8_t>((size_t)M0);
  if (!tile_instances || !tile_meta_prefix || !bounds_prefix || !base_type_code) return 0;

  tile_meta_prefix[0] = 0; tile_meta_prefix[1] = 0; tile_meta_prefix[2] = 0; tile_meta_prefix[3] = 0;
  bounds_prefix[0] = 1e30f; bounds_prefix[1] = -1e30f; bounds_prefix[2] = 1e30f; bounds_prefix[3] = -1e30f;

  int32_t* tile_anc = g_active.tile_ancestors;
  for (int32_t idx = 0; idx < N; ++idx) {
    int32_t src = perm[idx];
    size_t mo = (size_t)src * 6u;
    size_t io = (size_t)idx * 8u;
    uint8_t lm = ctx.raw_lm[src];
    uint8_t lbl = lm >> 4;
    uint8_t mcode = lm & 0x0F;

    tile_instances[io + 0] = ctx.raw_mat[mo + 0];
    tile_instances[io + 1] = ctx.raw_mat[mo + 1];
    tile_instances[io + 2] = ctx.raw_mat[mo + 2] - ax_f;
    tile_instances[io + 3] = ctx.raw_mat[mo + 3];
    tile_instances[io + 4] = ctx.raw_mat[mo + 4];
    tile_instances[io + 5] = ctx.raw_mat[mo + 5] - ay_f;
    tile_instances[io + 6] = (float)lbl;
    tile_instances[io + 7] = (float)mcode;

    size_t sao = (size_t)src * 5u;
    size_t dao = (size_t)idx * 5u;
    for (int lv = 0; lv <= MAX_GRID_LEVEL; ++lv) {
      int32_t mid = ctx.raw_anc[sao + lv];
      tile_anc[dao + lv] = mid;
      if (mid >= 0) g_active.metas[lv].max_tile_index[mid] = idx;
    }

    size_t p_prev = (size_t)idx * 4u;
    size_t p_next = ((size_t)idx + 1u) * 4u;
    tile_meta_prefix[p_next + 0] = tile_meta_prefix[p_prev + 0];
    tile_meta_prefix[p_next + 1] = tile_meta_prefix[p_prev + 1];
    tile_meta_prefix[p_next + 2] = tile_meta_prefix[p_prev + 2];
    tile_meta_prefix[p_next + 3] = tile_meta_prefix[p_prev + 3];
    tile_meta_prefix[p_next + mcode] += 1;

    size_t bo = (size_t)src * 4u;
    float bx0 = ctx.raw_bbox[bo + 0] - ax_f;
    float bx1 = ctx.raw_bbox[bo + 1] - ax_f;
    float by0 = ctx.raw_bbox[bo + 2] - ay_f;
    float by1 = ctx.raw_bbox[bo + 3] - ay_f;
    bounds_prefix[p_next + 0] = bounds_prefix[p_prev + 0] < bx0 ? bounds_prefix[p_prev + 0] : bx0;
    bounds_prefix[p_next + 1] = bounds_prefix[p_prev + 1] > bx1 ? bounds_prefix[p_prev + 1] : bx1;
    bounds_prefix[p_next + 2] = bounds_prefix[p_prev + 2] < by0 ? bounds_prefix[p_prev + 2] : by0;
    bounds_prefix[p_next + 3] = bounds_prefix[p_prev + 3] > by1 ? bounds_prefix[p_prev + 3] : by1;
  }

  // 4) Trasladar metateselas persistentes por (-anchorX, -anchorY)
  for (int lv = 0; lv <= MAX_GRID_LEVEL; ++lv) {
    MetaLevelArrays& meta = g_active.metas[lv];
    int32_t M = meta.count;
    for (int32_t i = 0; i < M; ++i) {
      meta.centroids[i * 2] -= ax_f;
      meta.centroids[i * 2 + 1] -= ay_f;
      size_t bo = (size_t)i * 4u;
      meta.bboxes[bo + 0] -= ax_f;
      meta.bboxes[bo + 1] -= ax_f;
      meta.bboxes[bo + 2] -= ay_f;
      meta.bboxes[bo + 3] -= ay_f;
    }
    size_t tv2 = (size_t)meta.total_verts * 2u;
    for (size_t j = 0; j < tv2; j += 2) {
      meta.verts[j] -= ax_f;
      meta.verts[j + 1] -= ay_f;
    }
  }

  const MetaLevelArrays& m0 = g_active.metas[0];
  for (int32_t i = 0; i < M0; ++i) {
    base_type_code[i] = KIND_TO_META_TYPE[m0.kind[i]];
  }

  g_level_info[0] = (uint32_t)N;
  g_level_info[1] = (uint32_t)(uintptr_t)tile_instances;
  g_level_info[2] = (uint32_t)(uintptr_t)tile_meta_prefix;
  g_level_info[3] = (uint32_t)(uintptr_t)bounds_prefix;
  g_level_info[4] = (uint32_t)M0;
  g_level_info[5] = (uint32_t)(uintptr_t)m0.centroids;
  g_level_info[6] = (uint32_t)(uintptr_t)m0.bboxes;
  g_level_info[7] = (uint32_t)(uintptr_t)base_type_code;
  g_level_info[8] = (uint32_t)(uintptr_t)m0.max_tile_index;
  g_level_info[9] = (uint32_t)(g_persistent_end - g_heap_base);
  g_level_info[10] = get_heap_bytes();
  return 1;
}

WASM_EXPORT("get_level_info_ptr")
uint32_t get_level_info_ptr() {
  return (uint32_t)(uintptr_t)g_level_info;
}

WASM_EXPORT("build_grid_level")
int32_t build_grid_level(int32_t lv) {
  if (g_active.level < 0 || lv < 0 || lv > MAX_GRID_LEVEL) return 0;
  arena_rewind(g_persistent_end);

  const MetaLevelArrays& meta = g_active.metas[lv];
  int32_t M = meta.count;
  int32_t total_edges = meta.total_verts;

  int32_t* order = arena_array<int32_t>((size_t)M);
  int32_t* sorted_max = arena_array<int32_t>((size_t)M);
  int32_t* edge_prefix = arena_array<int32_t>((size_t)M);
  float* segments = arena_array<float>((size_t)total_edges * 5u);
  if (!order || !sorted_max || !edge_prefix || !segments) return 0;

  for (int32_t i = 0; i < M; ++i) order[i] = i;
  const int32_t* max_arr = meta.max_tile_index;
  introsort_i32(order, M, [&](int32_t a, int32_t b) -> bool {
    if (max_arr[a] != max_arr[b]) return max_arr[a] < max_arr[b];
    return a < b;
  });

  int32_t edge_count = 0;
  size_t seg_ptr = 0;
  for (int32_t k = 0; k < M; ++k) {
    int32_t m_id = order[k];
    sorted_max[k] = max_arr[m_id];
    int32_t v_start = meta.vert_offsets[m_id];
    int32_t v_end = meta.vert_offsets[m_id + 1];
    int32_t nv = v_end - v_start;
    float mcode = lv == 0 ? (float)KIND_TO_META_TYPE[meta.kind[m_id]] : 0.0f;

    for (int32_t e = 0; e < nv; ++e) {
      int32_t ne = (e + 1) % nv;
      size_t i0 = ((size_t)v_start + (size_t)e) * 2u;
      size_t i1 = ((size_t)v_start + (size_t)ne) * 2u;
      segments[seg_ptr++] = meta.verts[i0];
      segments[seg_ptr++] = meta.verts[i0 + 1];
      segments[seg_ptr++] = meta.verts[i1];
      segments[seg_ptr++] = meta.verts[i1 + 1];
      segments[seg_ptr++] = mcode;
      edge_count += 1;
    }
    edge_prefix[k] = edge_count;
  }

  g_grid_info[0] = (uint32_t)M;
  g_grid_info[1] = (uint32_t)edge_count;
  g_grid_info[2] = (uint32_t)(uintptr_t)sorted_max;
  g_grid_info[3] = (uint32_t)(uintptr_t)edge_prefix;
  g_grid_info[4] = (uint32_t)(uintptr_t)segments;
  return 1;
}

WASM_EXPORT("get_grid_info_ptr")
uint32_t get_grid_info_ptr() {
  return (uint32_t)(uintptr_t)g_grid_info;
}

WASM_EXPORT("alloc_rule_input")
uint32_t alloc_rule_input(int32_t n_rules) {
  if (n_rules <= 0) return 0;
  arena_rewind(g_persistent_end);
  g_rule_input_buf = arena_array<RuleIn>((size_t)n_rules);
  g_rule_input_cap = g_rule_input_buf ? n_rules : 0;
  return (uint32_t)(uintptr_t)g_rule_input_buf;
}

WASM_EXPORT("run_evaluate_rules")
uint32_t run_evaluate_rules(int32_t visible_count, int32_t n_rules) {
  if (g_active.level < 0 || n_rules <= 0 || !g_rule_input_buf || n_rules > g_rule_input_cap) {
    return 0;
  }

  int32_t count = visible_count < g_active.tile_count ? visible_count : g_active.tile_count;
  if (count < 0) count = 0;

  // Ordenar reglas por (layer, zOrder)
  int32_t* rule_order = arena_array<int32_t>((size_t)n_rules);
  int32_t* raw_counts = arena_array<int32_t>((size_t)n_rules);
  int32_t* eff_counts = arena_array<int32_t>((size_t)n_rules);
  int32_t* eff_tile_counts = arena_array<int32_t>((size_t)n_rules);
  int32_t* write_pos = arena_array<int32_t>((size_t)n_rules);
  int32_t** rule_meta_ids = arena_array<int32_t*>((size_t)n_rules);
  RuleOutDesc* out_descs = arena_array<RuleOutDesc>((size_t)n_rules);
  if (!rule_order || !raw_counts || !eff_counts || !eff_tile_counts ||
      !write_pos || !rule_meta_ids || !out_descs) {
    return 0;
  }

  for (int32_t i = 0; i < n_rules; ++i) {
    rule_order[i] = i;
    raw_counts[i] = 0;
    eff_counts[i] = 0;
    eff_tile_counts[i] = 0;
    write_pos[i] = 0;
    rule_meta_ids[i] = nullptr;
  }
  introsort_i32(rule_order, n_rules, [&](int32_t a, int32_t b) -> bool {
    const RuleIn& ra = g_rule_input_buf[a];
    const RuleIn& rb = g_rule_input_buf[b];
    if (ra.layer != rb.layer) return ra.layer < rb.layer;
    if (ra.z_order != rb.z_order) return ra.z_order < rb.z_order;
    return a < b;
  });

  int32_t* meta_top_rule[5];
  uint8_t* eff_won[5];
  for (int lv = 0; lv <= MAX_GRID_LEVEL; ++lv) {
    int32_t M = g_active.metas[lv].count;
    meta_top_rule[lv] = arena_array<int32_t>((size_t)M);
    eff_won[lv] = arena_array<uint8_t>((size_t)M);
    if (!meta_top_rule[lv] || !eff_won[lv]) return 0;
    for (int32_t i = 0; i < M; ++i) {
      meta_top_rule[lv][i] = -1;
      eff_won[lv][i] = 0;
    }
  }

  // 1) Coincidencia de metateselas por regla (en orden ascendente de capa)
  for (int32_t r_idx = 0; r_idx < n_rules; ++r_idx) {
    const RuleIn& r = g_rule_input_buf[rule_order[r_idx]];
    if (!r.enabled || r.target_level < 0 || r.target_level > MAX_GRID_LEVEL) continue;
    const MetaLevelArrays& meta = g_active.metas[r.target_level];
    int32_t M = meta.count;
    int32_t* top_arr = meta_top_rule[r.target_level];
    bool has_parent = r.parent_level >= 0 && r.parent_level <= MAX_GRID_LEVEL;

    for (int32_t i = 0; i < M; ++i) {
      if (meta.max_tile_index[i] >= count) continue;
      if (r.target_kind != 0 && meta.kind[i] != (uint8_t)r.target_kind) continue;
      if (has_parent) {
        uint8_t ak = meta.ancestor_kinds[(size_t)i * 5u + (size_t)r.parent_level];
        if (ak == 0) continue;
        if (r.parent_kind != 0 && ak != (uint8_t)r.parent_kind) continue;
      }
      raw_counts[r_idx] += 1;
      top_arr[i] = r_idx;
    }
  }

  // 2) Pasada única sobre teselas visibles para asignar ganadora de capa más alta
  const int32_t* tile_anc = g_active.tile_ancestors;
  for (int32_t t_idx = 0; t_idx < count; ++t_idx) {
    size_t ao = (size_t)t_idx * 5u;
    int32_t best_r = -1;
    for (int lv = 0; lv <= MAX_GRID_LEVEL; ++lv) {
      int32_t mid = tile_anc[ao + lv];
      if (mid >= 0) {
        int32_t r_idx = meta_top_rule[lv][mid];
        if (r_idx > best_r) best_r = r_idx;
      }
    }
    if (best_r >= 0) {
      eff_tile_counts[best_r] += 1;
      int win_lv = g_rule_input_buf[rule_order[best_r]].target_level;
      int32_t win_mid = tile_anc[ao + win_lv];
      if (win_mid >= 0 && eff_won[win_lv][win_mid] == 0) {
        eff_won[win_lv][win_mid] = 1;
        eff_counts[best_r] += 1;
      }
    }
  }

  // 3) Recolectar IDs ganadores por regla
  for (int32_t r_idx = 0; r_idx < n_rules; ++r_idx) {
    if (eff_counts[r_idx] > 0) {
      rule_meta_ids[r_idx] = arena_array<int32_t>((size_t)eff_counts[r_idx]);
      if (!rule_meta_ids[r_idx]) return 0;
    }
  }
  for (int lv = 0; lv <= MAX_GRID_LEVEL; ++lv) {
    const uint8_t* won = eff_won[lv];
    const int32_t* top_arr = meta_top_rule[lv];
    int32_t M = g_active.metas[lv].count;
    for (int32_t m_id = 0; m_id < M; ++m_id) {
      if (won[m_id] == 1) {
        int32_t r_idx = top_arr[m_id];
        if (r_idx >= 0) {
          rule_meta_ids[r_idx][write_pos[r_idx]++] = m_id;
        }
      }
    }
  }

  // 4) Triangulación y empaquetado de polígonos + metadatos de texto por regla
  for (int32_t r_idx = 0; r_idx < n_rules; ++r_idx) {
    const RuleIn& r = g_rule_input_buf[rule_order[r_idx]];
    RuleOutDesc& desc = out_descs[r_idx];
    int32_t raw_c = raw_counts[r_idx];
    int32_t eff_c = eff_counts[r_idx];
    desc.rule_id = (uint32_t)r.id;
    desc.raw_count = (uint32_t)raw_c;
    desc.effective_count = (uint32_t)eff_c;
    desc.covered_count = (uint32_t)(raw_c > eff_c ? raw_c - eff_c : 0);
    desc.effective_tile_count = (uint32_t)eff_tile_counts[r_idx];
    desc.poly_verts_ptr = 0;
    desc.poly_verts_len = 0;
    desc.edge_segs_ptr = 0;
    desc.edge_segs_len = 0;
    desc.text_count = 0;
    desc.text_centroids_ptr = 0;
    desc.text_bboxes_ptr = 0;
    desc.text_ec_offsets_ptr = 0;
    desc.text_ec_ptr = 0;
    desc.text_ec_len = 0;

    if (!r.enabled || eff_c <= 0 || !rule_meta_ids[r_idx]) continue;
    const MetaLevelArrays& meta = g_active.metas[r.target_level];
    const int32_t* ids = rule_meta_ids[r_idx];

    if (r.want_poly) {
      size_t total_tris = 0;
      size_t total_edges = 0;
      for (int32_t i = 0; i < eff_c; ++i) {
        int32_t m_id = ids[i];
        int32_t nv = meta.vert_offsets[m_id + 1] - meta.vert_offsets[m_id];
        if (nv >= 3) {
          total_tris += (size_t)(nv - 2);
          total_edges += (size_t)nv;
        }
      }
      if (total_tris > 0) {
        float* poly_verts = arena_array<float>(total_tris * 6u);
        float* edge_segs = arena_array<float>(total_edges * 5u);
        if (!poly_verts || !edge_segs) return 0;

        size_t t_ptr = 0, e_ptr = 0;
        for (int32_t i = 0; i < eff_c; ++i) {
          int32_t m_id = ids[i];
          int32_t v_start = meta.vert_offsets[m_id];
          int32_t nv = meta.vert_offsets[m_id + 1] - v_start;
          if (nv < 3) continue;
          float x0 = meta.verts[(size_t)v_start * 2u];
          float y0 = meta.verts[(size_t)v_start * 2u + 1u];
          for (int32_t k = 1; k + 1 < nv; ++k) {
            poly_verts[t_ptr++] = x0;
            poly_verts[t_ptr++] = y0;
            poly_verts[t_ptr++] = meta.verts[((size_t)v_start + (size_t)k) * 2u];
            poly_verts[t_ptr++] = meta.verts[((size_t)v_start + (size_t)k) * 2u + 1u];
            poly_verts[t_ptr++] = meta.verts[((size_t)v_start + (size_t)k + 1u) * 2u];
            poly_verts[t_ptr++] = meta.verts[((size_t)v_start + (size_t)k + 1u) * 2u + 1u];
          }
          for (int32_t e = 0; e < nv; ++e) {
            int32_t ne = (e + 1) % nv;
            edge_segs[e_ptr++] = meta.verts[((size_t)v_start + (size_t)e) * 2u];
            edge_segs[e_ptr++] = meta.verts[((size_t)v_start + (size_t)e) * 2u + 1u];
            edge_segs[e_ptr++] = meta.verts[((size_t)v_start + (size_t)ne) * 2u];
            edge_segs[e_ptr++] = meta.verts[((size_t)v_start + (size_t)ne) * 2u + 1u];
            edge_segs[e_ptr++] = 0.0f;
          }
        }
        desc.poly_verts_ptr = (uint32_t)(uintptr_t)poly_verts;
        desc.poly_verts_len = (uint32_t)(total_tris * 6u);
        desc.edge_segs_ptr = (uint32_t)(uintptr_t)edge_segs;
        desc.edge_segs_len = (uint32_t)(total_edges * 5u);
      }
    }

    if (r.want_text) {
      size_t total_ec_verts = 0;
      for (int32_t i = 0; i < eff_c; ++i) {
        int32_t m_id = ids[i];
        total_ec_verts += (size_t)(meta.vert_offsets[m_id + 1] - meta.vert_offsets[m_id]);
      }
      float* tc = arena_array<float>((size_t)eff_c * 2u);
      float* tb = arena_array<float>((size_t)eff_c * 4u);
      int32_t* toff = arena_array<int32_t>((size_t)eff_c + 1u);
      float* tec = arena_array<float>(total_ec_verts * 3u);
      if (!tc || !tb || !toff || !tec) return 0;

      int32_t ec_cursor = 0;
      for (int32_t i = 0; i < eff_c; ++i) {
        int32_t m_id = ids[i];
        tc[i * 2] = meta.centroids[m_id * 2];
        tc[i * 2 + 1] = meta.centroids[m_id * 2 + 1];
        size_t sbo = (size_t)m_id * 4u;
        size_t dbo = (size_t)i * 4u;
        tb[dbo + 0] = meta.bboxes[sbo + 0];
        tb[dbo + 1] = meta.bboxes[sbo + 1];
        tb[dbo + 2] = meta.bboxes[sbo + 2];
        tb[dbo + 3] = meta.bboxes[sbo + 3];

        int32_t v_start = meta.vert_offsets[m_id];
        int32_t nv = meta.vert_offsets[m_id + 1] - v_start;
        toff[i] = ec_cursor;
        size_t sb = (size_t)v_start * 3u;
        size_t db = (size_t)ec_cursor * 3u;
        size_t len3 = (size_t)nv * 3u;
        for (size_t q = 0; q < len3; ++q) tec[db + q] = meta.edge_constraints[sb + q];
        ec_cursor += nv;
      }
      toff[eff_c] = ec_cursor;

      desc.text_count = (uint32_t)eff_c;
      desc.text_centroids_ptr = (uint32_t)(uintptr_t)tc;
      desc.text_bboxes_ptr = (uint32_t)(uintptr_t)tb;
      desc.text_ec_offsets_ptr = (uint32_t)(uintptr_t)toff;
      desc.text_ec_ptr = (uint32_t)(uintptr_t)tec;
      desc.text_ec_len = (uint32_t)(total_ec_verts * 3u);
    }
  }

  return (uint32_t)(uintptr_t)out_descs;
}

} // extern "C"
