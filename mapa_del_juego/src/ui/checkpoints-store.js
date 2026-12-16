/**
 * @fileoverview Gestor persistente de checkpoints de coordenadas para navegación rápida en Mapa del Juego.
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.OACGameMap = globalScope.OACGameMap || {});
  const STORAGE_KEY = 'oac_game_map_checkpoints_v1';

  function createDefaultCheckpoints() {
    return [
      {
        id: 'cp_origin_t0',
        name: 'Origen T₀ (Núcleo)',
        note: 'Semilla T₀⊂H₁⊂T₂⊂H₃⊂T₄',
        tag: 'Inicio',
        q: 0,
        r: 0,
        scale: 32,
        originId: 'core4'
      },
      {
        id: 'cp_t4_max_out',
        name: 'Vista Máxima T₄',
        note: 'Límite máximo zoom out dentro de T₄',
        tag: 'Macro',
        q: 0,
        r: 0,
        scale: 'min',
        originId: 'core4'
      },
      {
        id: 'cp_worm_global_a',
        name: 'Corredor Gusano 3× (A)',
        note: 'Eje ternario 120° variante A (0°)',
        tag: 'Gusano',
        q: 4,
        r: -2,
        scale: 42,
        originId: 'core4'
      },
      {
        id: 'cp_village_kite_16',
        name: 'Escala Aldea (1/16 Kite)',
        note: 'Zoom profundo para edificios y aldeanos',
        tag: 'Aldea',
        q: 0,
        r: 0,
        scale: 2200,
        originId: 'core4'
      }
    ];
  }

  function resolveStorage(storageArg) {
    if (storageArg) return storageArg;
    try {
      return globalScope.localStorage || null;
    } catch (_) {
      return null;
    }
  }

  function normalizeCheckpoint(cp, idx) {
    const scaleVal = cp.scale === 'min'
      ? 'min'
      : Math.max(1, Math.min(12000, Number(cp.scale) || 32));
    return {
      id: String(cp.id || ('cp_' + Date.now() + '_' + idx)),
      name: String(cp.name || 'Checkpoint'),
      note: String(cp.note || ''),
      tag: String(cp.tag || 'Punto'),
      q: Math.round(Number(cp.q) || 0),
      r: Math.round(Number(cp.r) || 0),
      x: cp.x != null && Number.isFinite(Number(cp.x)) ? Number(cp.x) : null,
      y: cp.y != null && Number.isFinite(Number(cp.y)) ? Number(cp.y) : null,
      scale: scaleVal,
      originId: String(cp.originId || 'core4')
    };
  }

  /**
   * Crea una tienda de checkpoints con guardado automático en storage y exportar/importar JSON.
   * @param {object} [opts]
   */
  function createCheckpointsStore(opts) {
    const o = opts || {};
    const storage = resolveStorage(o.storage);
    let items = createDefaultCheckpoints().map(normalizeCheckpoint);

    function persist() {
      if (!storage) return false;
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify({
          version: 1,
          checkpoints: items
        }));
        return true;
      } catch (_) {
        return false;
      }
    }

    function load() {
      if (!storage) return items;
      try {
        const raw = storage.getItem(STORAGE_KEY);
        if (!raw) {
          persist();
          return items;
        }
        const parsed = JSON.parse(raw);
        const arr = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.checkpoints) ? parsed.checkpoints : null);
        if (arr && arr.length > 0) {
          items = arr.map(normalizeCheckpoint);
        }
      } catch (_) {}
      return items;
    }

    load();

    return {
      STORAGE_KEY: STORAGE_KEY,
      list: function () {
        return items.slice();
      },
      get: function (id) {
        return items.find(function (c) { return c.id === id; }) || null;
      },
      add: function (cp) {
        const entry = normalizeCheckpoint(Object.assign({}, cp, {
          id: (cp && cp.id) || ('cp_' + Date.now() + '_' + Math.floor(Math.random() * 1000))
        }), items.length);
        items.push(entry);
        persist();
        return entry;
      },
      update: function (id, patch) {
        for (let i = 0; i < items.length; i++) {
          if (items[i].id === id) {
            items[i] = normalizeCheckpoint(Object.assign({}, items[i], patch, { id: id }), i);
            persist();
            return items[i];
          }
        }
        return null;
      },
      remove: function (id) {
        const next = items.filter(function (c) { return c.id !== id; });
        const removed = next.length !== items.length;
        items = next;
        persist();
        return removed;
      },
      exportJson: function () {
        return JSON.stringify({
          version: 1,
          checkpoints: items
        }, null, 2);
      },
      importJson: function (jsonStr) {
        const parsed = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
        const arr = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.checkpoints) ? parsed.checkpoints : null);
        if (!arr) throw new Error('JSON inválido para checkpoints.');
        items = arr.map(normalizeCheckpoint);
        persist();
        return items.slice();
      },
      resetDefaults: function () {
        items = createDefaultCheckpoints().map(normalizeCheckpoint);
        persist();
        return items.slice();
      }
    };
  }

  const api = {
    STORAGE_KEY: STORAGE_KEY,
    createDefaultCheckpoints: createDefaultCheckpoints,
    createCheckpointsStore: createCheckpointsStore
  };

  ns.checkpoints = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
