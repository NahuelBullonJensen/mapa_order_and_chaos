/**
 * @fileoverview Generador pseudoaleatorio determinista (Mulberry32) compartido.
 */
(function (globalScope) {
  'use strict';

  /**
   * Convierte una cadena arbitraria en un entero sin signo de 32 bits (FNV-1a).
   * @param {string} text
   * @returns {number}
   */
  function hashString(text) {
    const s = String(text);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  /**
   * Normaliza semillas numéricas o textuales a un entero de 32 bits no nulo.
   * @param {number|string} seed
   * @returns {number}
   */
  function normalizeSeed(seed) {
    if (typeof seed === 'number' && Number.isFinite(seed)) {
      return (Math.floor(seed) >>> 0) || 1;
    }
    return hashString(seed == null ? 'hat-tatham' : String(seed)) || 1;
  }

  /**
   * Crea una instancia determinista de PRNG Mulberry32.
   * @param {number|string} seed
   */
  function create(seed) {
    const initialSeed = normalizeSeed(seed);
    let state = initialSeed;

    function nextUint32() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    }

    function nextFloat() {
      return nextUint32() / 4294967296;
    }

    function nextInt(max) {
      if (max <= 1) return 0;
      return Math.floor(nextFloat() * max);
    }

    function pick(items) {
      if (!items || items.length === 0) return undefined;
      return items[nextInt(items.length)];
    }

    function pickWeighted(items, weightFn) {
      if (!items || items.length === 0) return undefined;
      let total = 0;
      const weights = new Array(items.length);
      for (let i = 0; i < items.length; i++) {
        const w = Math.max(0, weightFn ? Number(weightFn(items[i], i)) : 1);
        weights[i] = w;
        total += w;
      }
      if (total <= 0) return pick(items);
      let r = nextFloat() * total;
      for (let i = 0; i < items.length; i++) {
        r -= weights[i];
        if (r <= 0) return items[i];
      }
      return items[items.length - 1];
    }

    return {
      initialSeed,
      nextUint32,
      nextFloat,
      nextInt,
      pick,
      pickWeighted,
      fork: function (salt) {
        return create((initialSeed ^ hashString(salt)) >>> 0);
      }
    };
  }

  const api = { create, hashString, normalizeSeed };
  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  ns.prng = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
