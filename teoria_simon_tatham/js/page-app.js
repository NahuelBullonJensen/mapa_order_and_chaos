/**
 * @fileoverview Conector editorial que monta los 5 capítulos interactivos y enlaza acciones del texto.
 */
(function (globalScope) {
  'use strict';

  function initApp() {
    const ns = globalScope.TathamHat;
    if (!ns) {
      throw new Error('Falta inicializar el espacio de nombres window.TathamHat');
    }

    // 1. Montar los 7 laboratorios desde sus módulos independientes
    const labs = {
      ch1: null,
      ch2: null,
      ch3: null,
      ch4: null,
      ch5: null,
      ch6: null,
      ch7: null
    };

    const el1 = document.getElementById('lab-ch1');
    const el2 = document.getElementById('lab-ch2');
    const el3 = document.getElementById('lab-ch3');
    const el4 = document.getElementById('lab-ch4');
    const el5 = document.getElementById('lab-ch5');
    const el6 = document.getElementById('lab-ch6');
    const el7 = document.getElementById('lab-ch7');

    if (el1 && ns.algo1View) labs.ch1 = ns.algo1View.mountProblemComparator(el1);
    if (el2 && ns.anatomyView) labs.ch2 = ns.anatomyView.mountAnatomyExplorer(el2);
    if (el3 && ns.algo2View) labs.ch3 = ns.algo2View.mountCoordinateInspector(el3);
    if (el4 && ns.algo1View) labs.ch4 = ns.algo1View.mountAlgorithm1Simulator(el4);
    if (el5 && ns.algo2View) labs.ch5 = ns.algo2View.mountInfiniteWalker(el5);
    if (el6 && ns.algo3View) labs.ch6 = ns.algo3View.mountFourColorLab(el6);
    if (el7 && ns.algo3View) labs.ch7 = ns.algo3View.mountTransducerLab(el7);

    ns.mountedLabs = labs;

    // 2. Barra superior de progreso de lectura
    const progressFill = document.getElementById('reading-progress');
    function updateProgress() {
      if (!progressFill) return;
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - globalScope.innerHeight);
      const pct = Math.max(0, Math.min(100, (globalScope.scrollY / maxScroll) * 100));
      progressFill.style.width = pct.toFixed(1) + '%';
    }
    globalScope.addEventListener('scroll', updateProgress, { passive: true });
    updateProgress();

    // 3. Seguimiento de capítulo activo en el índice lateral (TOC)
    const tocLinks = Array.from(document.querySelectorAll('.toc-link'));
    const chapters = Array.from(document.querySelectorAll('section.chapter'));
    if (typeof IntersectionObserver === 'function' && chapters.length > 0) {
      const observer = new IntersectionObserver(function (entries) {
        let topVisible = null;
        for (let i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) {
            topVisible = entries[i].target;
            break;
          }
        }
        if (!topVisible) return;
        const id = topVisible.getAttribute('id');
        tocLinks.forEach(function (link) {
          link.classList.toggle('active', link.getAttribute('href') === '#' + id);
        });
      }, { rootMargin: '-18% 0px -65% 0px' });

      chapters.forEach(function (sec) { observer.observe(sec); });
    }

    // 4. Acciones en línea desde el texto editorial hacia los laboratorios vivos
    document.addEventListener('click', function (evt) {
      const btn = evt.target.closest('.inline-action');
      if (!btn) return;
      const cmd = btn.getAttribute('data-cmd');
      if (!cmd) return;

      if (cmd === 'ch1-low-bits' && el1) {
        const b = el1.querySelector('[data-preset="10"]');
        if (b) b.click();
        el1.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch1-lv3-waste' && el1) {
        const sel = el1.querySelector('[data-level]');
        if (sel) {
          sel.value = '3';
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
        el1.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch2-antitile' && labs.ch2) {
        labs.ch2.setMode('anatomy');
        labs.ch2.setReflected(true);
        el2.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch2-overlap' && el2 && labs.ch2) {
        labs.ch2.setMode('substitution');
        const ovBtn = el2.querySelector('[data-subst-mode="overlap"]');
        if (ovBtn) ovBtn.click();
        el2.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch3-jump-alias' && labs.ch3) {
        const p = labs.ch3.getPatch();
        const aliasIdx = p.tiles.findIndex(function (t) { return t.aliases.length > 1; });
        if (aliasIdx >= 0) labs.ch3.selectTileIndex(aliasIdx);
        el3.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch4-border' && el4) {
        const chk = el4.querySelector('[data-border-mode]');
        if (chk && !chk.checked) {
          chk.checked = true;
          chk.dispatchEvent(new Event('change', { bubbles: true }));
        }
        el4.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch5-invent-parent' && el5) {
        const ringBtn = el5.querySelector('[data-action="ring"]');
        if (ringBtn) ringBtn.click();
        el5.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})(window);
