# Especificación Técnica ASD-STE100: Mapa del Juego por Streaming y Zoom Profundo

**ID del Documento:** `OAC-GAMEMAP-ES`  
**Alcance:** Streaming infinito `T0..T12`, Gusano Global 3x Variante A, cuadrado `T4`, micro-grilla `1/16` Kite y checkpoints.  
**Estándar:** Español Técnico Simplificado ASD-STE100 (<= 20 palabras por paso procedimental, <= 25 por descripción).

---

## 1. Glosario

| Término | Definición |
| :--- | :--- |
| **`T4_INSCRIBED_SQUARE`** | Mayor cuadrado alineado a ejes inscrito dentro de `T4` que limita el zoom out máximo. |
| **`computeZoomLimits`** | Calcula `minScale` bajo el `96%` del cuadrado `T4` y fija `maxScale` en `12000`. |
| **`computeGlobalWormAKeys`** | Detector del corredor Gusano Global 3x Variante A comparando contra la ventana rotada `R240`. |
| **`createStreamingWorldSession`** | Controlador de streaming por ventana con caché espacial LRU limitada a 16 entradas. |
| **`createFloatingWebGLRenderer`** | Renderizador `WebGL2` con resta de origen en `Float64` antes de subir vértices `Float32`. |
| **`createCheckpointsStore`** | Tabla persistente en `localStorage` para guardar, editar y exportar coordenadas de interés. |

---

## 2. Ventana de Streaming, Límites de Zoom y Checkpoints

1. Inicia `createStreamingWorldSession` sobre la cadena alternada `T0 < H1 < T2 < ... < T12`.
2. Limita la cámara entre `minScale` dentro de `T4` y `12000` píxeles por unidad.
3. Calcula solo sombreros visibles, celdas `1/16` de cometa y reglas v3 al mover la ventana.
4. Importa reglas JSON v3 desde `teoria_simon_tatham` y administra checkpoints persistentes por coordenadas.
