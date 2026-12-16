# Especificación Técnica ASD-STE100: Estudio de Mapa v3, Capas de Reglas, Tesela L0, Grillas L0-L4 y WebGL2

**ID del Documento:** `TATHAM-HAT-MAPSTUDIO-ES`  
**Alcance:** Frontera `algo2`, poda `H5`, capas, `hatSlot`, multi-destino, etiquetas zoom, `Grillas L0-L4` y `WebGL2`.  
**Estándar:** Español Técnico Simplificado ASD-STE100 (<= 20 palabras por paso procedimental, <= 25 por descripción).

---

## 1. Glosario

| Término | Definición |
| :--- | :--- |
| **`T0_TO_T4_CHAIN`** | Prefijo fijo de cinco niveles que ancla la tesela inicial `T0` dentro de `H1`, `T2`, `H3` y `T4`. |
| **`ORIGIN_HEX_OPTIONS`** | Tres hexágonos reales tocados por `T0` seleccionables como origen axial `(0, 0)`. |
| **`createAnchoredH5Hierarchy`** | Árbol disjunto `H5` con poda espacial que asigna etiquetas y contornos sobre `54,289` sombreros. |
| **`createDefaultMetatileGridRules`** | Veinte reglas pre-escritas de grilla (`L0..L4` por `H, T, P, F`) editables por nivel o tipo. |
| **`createMapWebGLRenderer`** | Renderizador `WebGL2` instanciado que dibuja sombreros, rellenos de reglas y segmentos escalados en GPU. |
| **`scanPatchWorms`** | Escáner que detecta el gusano global `3x` `T-H-T` y gusanos locales `2x` `P-P` y `3x` `H`. |

---

## 2. Expansión Rápida por Frontera y Poda en H5

1. Inicia `createInfiniteWalker` con `T0_TO_T4_CHAIN` registrando las teselas activas dentro de `frontierHatIds`.
2. Expande lotes de miles de sombreros avanzando solo por la frontera sin re-escanear interiores encerrados.
3. Ejecuta `ensureBoundsCovered` sobre `createAnchoredH5Hierarchy` podando ramas fuera de la caja nueva.
4. Elige `core4`, `wingA` o `wingB` como origen `(0, 0)` para navegar por cualquier `(q, r)`.

---

## 3. Reglas de Biomas Separadas, Grillas L0-L4 y Persistencia

La interfaz separa las reglas de biomas de las veinte reglas de contorno por nivel.

1. Configura biomas según `L0..L4`, `hatSlot`, quiralidad, cometas propias (`k0`/`k1`), vértices, rectas y letras.
2. Asigna capa (`1..99`) para que reglas superiores pisen inferiores y ajusten el conteo neto exclusivo.
3. Abre la pestaña `Grillas L0-L4` para activar todo un nivel mediante su checkbox maestro.
4. Persiste todo automáticamente en `localStorage` (`tatham_hat_map_studio_v3`) o respalda mediante JSON v3.
5. Activa múltiples destinos por regla y `alwaysShowLabel` para mantener legibles las etiquetas al alejar la cámara.

---

## 4. Pipeline GPU WebGL2 y Gusanos de Conway

1. Sube matrices afines y segmentos instanciados a VRAM únicamente cuando cambia `dataVersion`.
2. Recorta textos, puntos, trazos punteados y coordenadas axiales contra `worldBounds` en el lienzo superior.
3. Alterna variantes `A`, `B` y `C` de gusanos garantizando cero colisiones sin mover la cámara.
