# Registro de Cambios (Documentación por Iteración)

Este archivo documenta cada paso y funcionalidad agregada en la evolución del visualizador de **The Hat**.

---

## Iteración 1 — Base interactiva y crecimiento incremental

### Objetivo
Crear la primera versión funcional en un único archivo HTML con interfaz oscura y limpia, visualización exacta del teselado aperiódico de *The Hat* en **color blanco con bordes negros**, y controles para ir aumentando la cantidad de teselas.

### Qué se agregó
1. **Aplicación autocontenida ([index.html](index.html))**:
   - Interfaz oscura minimalista (`#0b0d12`) con panel lateral translúcido y barra inferior de ayuda/zoom.
   - Canvas HTML5 2D a pantalla completa con soporte para pantallas de alta densidad (`devicePixelRatio`).
2. **Motor geométrico y de sustitución H-T-P-F**:
   - Implementación en JavaScript puro de las transformaciones afines 2D y del contorno de 13 vértices de *The Hat* (`HAT_OUTLINE`), siguiendo el sistema de metateselas `H, T, P, F` de Smith et al. (2023) y la referencia `isohedral/hatviz` de Craig S. Kaplan.
   - Generación con caché por nivel de sustitución:
     - Nivel 0: 4 teselas
     - Nivel 1: 25 teselas
     - Nivel 2: 169 teselas
     - Nivel 3: 1.156 teselas
     - Nivel 4: 7.921 teselas
   - Ordenamiento radial desde el centro del parche para que el teselado crezca de forma continua hacia afuera al aumentar la cantidad de teselas.
3. **Controles de cantidad de teselas**:
   - Deslizador (*slider*) de cantidad exacta de teselas.
   - Botones de incremento/decremento rápido (`-10`, `-1`, `+1`, `+10`) con expansión automática al siguiente nivel de sustitución cuando se supera el límite del nivel actual.
   - Botones dedicados para expandir o reducir una generación completa de sustitución (`Reducir nivel` / `Expandir nivel`).
4. **Renderizado y navegación**:
   - Teselas con relleno blanco (`#ffffff`) y bordes negros (`#000000`) con grosor de trazo adaptativo al nivel de zoom y *frustum culling* por *bounding box*.
   - Navegación con *pan* (arrastrar), *zoom* centrado en cursor (rueda o botones), botón **Encuadrar** (tecla `F`) y opción de **Auto-encuadrar al crecer**.
5. **Verificación matemática**:
   - Validación independiente en Python de los niveles 0 a 4 verificando conteo exacto de teselas ($4, 25, 169, 1156, 7921$), cantidad de teselas reflejadas ($1, 3, 22, 147, 1009$), áreas idénticas por tesela ($2\sqrt{3}$ con error máximo $< 2 \times 10^{-12}$ en nivel 4) y ausencia de superposiciones.
6. **Documentación y repositorio**:
   - Creación de [README.md](README.md), [CHANGELOG.md](CHANGELOG.md) y [.gitignore](.gitignore).
   - Inicialización del repositorio Git y publicación en GitHub.
