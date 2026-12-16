# Contrato de Vistas por Zoom, Estilos Gráficos y Biomas para Godot 4

Este directorio define la interfaz compartida entre la matemática/reglas web ([`../rules/default-map-rules.json`](../rules/default-map-rules.json)) y el motor del juego en Godot 4 (`godot_mapa/`).

---

## 1. Separación de Capas (Dominio vs Vistas vs Estilos)

1. **`core/` (Geometría y Reglas):** Calcula coordenadas exactas en `Z[ω]`, cadena infinita `T₀⊂H₁⊂…⊂T₁₂`, Gusano Global 3× Variante A y reglas JSON v3 con capas `1..99`.
2. **`domain/` (Objetos Comunes):** Convierte los resultados geométricos en entidades lógicas reutilizables:
   - Biomas (`meadow_default`, `meadow`, `forest`, `mountain`, `sea_worm`, `river`)
   - Murallas por borde (`imperial_capital`, `barbarian_city`, `imperial_city`, `barbarian_kingdom`, más slot futuro `imperial_fortress`)
   - Esquemas compartidos para **edificios**, **unidades**, **eventos** y **lugares PvE** sin ninguna lógica visual.
3. **`views/` (`zoom_views_spec.json`):** Define las bandas de zoom desde el cuadrado inscrito de `T₄` hasta `12,000 px/u`.
4. **`styles/` (Adaptadores Gráficos Intercambiables):** Cada vista apunta a un `StyleAdapter` independiente:
   - `tactical_clean`: vista esquemática (`zoom < 98`).
   - `landscape_2d_simple`: paisaje 2D procedural con shaders mundiales (`zoom >= 98`, crossfade suave `90..106`).
   - `landscape_2d_realistic` y `village_3d`: adaptadores futuros conectables sin tocar `core/` ni `domain/`.

---

## 2. Tabla de Vistas por Zoom

| Banda | Rango (`px/u`) | Nombre | Estilo inicial | Transición |
| :--- | :--- | :--- | :--- | :--- |
| `V0_macro` | `T₄ Min .. < 28` | Macro / Reinos | `tactical_clean` | Futura vista estratégica |
| `V1_tactical` | `28 .. < 98` | Mapa Táctico | `tactical_clean` | Crossfade salida `90..106` |
| `V2_landscape` | `98 .. < 450` | Paisaje Regional | `landscape_2d_simple` | **Crossfade entrada `90..106`** |
| `V3_village` | `450 .. < 3500` | Escala Aldea (`1/16` Kite) | `landscape_2d_simple` (extensible a `village_3d`) | Micro-grilla `1/16`, edificios y unidades |
| `V4_micro` | `3500 .. 12000` | Micro / Combate | `landscape_2d_simple` (extensible a `village_3d`) | Detalle máximo con origen flotante |

---

## 3. Reglas de Biomas, Ríos, Montañas y Murallas

- **Pradera por defecto (`meadow_default`):** Todo kite no reclamado por reglas específicas o por el Mar del Gusano.
- **Pradera (`P`) / Bosque (`B`):** Cometas `k0` y `k1` propias de la antitesela `H₀⊂H₁` (`layer 50`).
- **Montaña (`M`):** Centro hexagonal de la antitesela `H₀⊂H₁` (`layer 60`).
- **Mar / Agua (`G`):** Corredor del Gusano Global 3× (`T→H→T`, Variante A `0°`, `layer 15`).
- **Ríos (`river`):** Cauces procedurales deterministas que nacen en centros de montaña y descienden suavizados por Chaikin hacia el Mar o cuencas locales.
- **Murallas por borde externo (resolución por `layer` en aristas compartidas):**
  - `imperial_capital` (`T₀` en `(0, 0)`, `C40`): Mega muralla de piedra doble + bastiones.
  - `barbarian_city` (`T₀⊂H₁`, `C30`): Empalizada de madera.
  - `imperial_city` (`H₀⊂T₁`, `C25`): Muralla de piedra básica.
  - `barbarian_kingdom` (`H₁⊂T₂`, `C10`): Gran muralla de madera reforzada.
  - *(Reservado futuro)* `imperial_fortress` (`C35`): Muralla alta con barracones.
