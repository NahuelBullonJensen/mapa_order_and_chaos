/**
 * @fileoverview Conector editorial que monta los 15 capítulos interactivos y enlaza acciones del texto.
 */
(function (globalScope) {
  'use strict';

  function initApp() {
    const ns = globalScope.TathamHat;
    if (!ns) {
      throw new Error('Falta inicializar el espacio de nombres window.TathamHat');
    }

    // 1. Montar los 15 laboratorios desde sus módulos independientes
    const labs = {
      ch1: null,
      ch2: null,
      ch3: null,
      ch4: null,
      ch5: null,
      ch6: null,
      ch7: null,
      ch8: null,
      ch9: null,
      ch10: null,
      ch11: null,
      ch12: null,
      ch13: null,
      ch14: null,
      ch15: null
    };

    const el1 = document.getElementById('lab-ch1');
    const el2 = document.getElementById('lab-ch2');
    const el3 = document.getElementById('lab-ch3');
    const el4 = document.getElementById('lab-ch4');
    const el5 = document.getElementById('lab-ch5');
    const el6 = document.getElementById('lab-ch6');
    const el7 = document.getElementById('lab-ch7');
    const el8 = document.getElementById('lab-ch8');
    const el9 = document.getElementById('lab-ch9');
    const el10 = document.getElementById('lab-ch10');
    const el11 = document.getElementById('lab-ch11');
    const el12 = document.getElementById('lab-ch12');
    const el13 = document.getElementById('lab-ch13');
    const el14 = document.getElementById('lab-ch14');
    const el15 = document.getElementById('lab-ch15');

    if (el1 && ns.algo1View) labs.ch1 = ns.algo1View.mountProblemComparator(el1);
    if (el2 && ns.anatomyView) labs.ch2 = ns.anatomyView.mountAnatomyExplorer(el2);
    if (el3 && ns.algo2View) labs.ch3 = ns.algo2View.mountCoordinateInspector(el3);
    if (el4 && ns.algo1View) labs.ch4 = ns.algo1View.mountAlgorithm1Simulator(el4);
    if (el5 && ns.algo2View) labs.ch5 = ns.algo2View.mountInfiniteWalker(el5);
    if (el6 && ns.algo3View) labs.ch6 = ns.algo3View.mountFourColorLab(el6);
    if (el7 && ns.algo3View) labs.ch7 = ns.algo3View.mountInfiniteWallLab(el7);
    if (el8 && ns.algo3View) labs.ch8 = ns.algo3View.mountTransducerWorkbench(el8);
    if (el9 && ns.algo3View) labs.ch9 = ns.algo3View.mountHtpfAmbiguityLab(el9);
    if (el10 && ns.algo3View) labs.ch10 = ns.algo3View.mountSymmetryAndAutomataLab(el10);
    if (el11 && ns.algo4View) labs.ch11 = ns.algo4View.mountEquivalenceLab(el11);
    if (el12 && ns.algo4View) labs.ch12 = ns.algo4View.mountH7H8Lab(el12);
    if (el13 && ns.algo4View) labs.ch13 = ns.algo4View.mountSingularTilingsLab(el13);
    if (el14 && ns.algo4View) labs.ch14 = ns.algo4View.mountStarsPropellersLab(el14);
    if (el15 && ns.comparadorView) labs.ch15 = ns.comparadorView.mountParallelComparatorLab(el15);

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
      } else if (cmd === 'ch6-kitemap-pair' && el6 && labs.ch6) {
        labs.ch6.highlightOverlapPair();
        el6.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch7-wall-lv3' && el7 && labs.ch7) {
        labs.ch7.setDepth(3);
        el7.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch7-htpf-suffixes' && el7 && labs.ch7) {
        labs.ch7.showHtpfSuffixes();
        el7.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch8-p2-wall' && el8 && labs.ch8) {
        labs.ch8.selectPreset('penrose_p2');
        el8.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch8-spur-fail' && el8 && labs.ch8) {
        labs.ch8.selectPreset('spur_broken');
        el8.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch8-htpf-div' && el8 && labs.ch8) {
        labs.ch8.selectPreset('htpf_ambiguous');
        el8.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch9-diff-lv3' && el9 && labs.ch9) {
        labs.ch9.setLevel(3);
        labs.ch9.setVariant('diff');
        el9.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch10-twofold' && el10 && labs.ch10) {
        labs.ch10.setMode('twofold');
        el10.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch11-merge' && el11 && labs.ch11) {
        labs.ch11.setStep(4);
        el11.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch12-antihat' && el12 && labs.ch12) {
        labs.ch12.setShape('reflected_hat');
        el12.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch13-cartwheel' && el13 && labs.ch13) {
        labs.ch13.setPentagridCartwheel(0);
        el13.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch13-hat-pp' && el13 && labs.ch13) {
        labs.ch13.setHatSingular('twofold_PP');
        el13.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch14-propeller' && el14 && labs.ch14) {
        labs.ch14.setMode('limit_propeller');
        el14.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch14-hhtpfff' && el14 && labs.ch14) {
        labs.ch14.selectSystem('hhtpfff');
        el14.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch15-race-32' && el15 && labs.ch15) {
        labs.ch15.reset({ targetHats: 32 });
        labs.ch15.runToTarget();
        el15.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch15-use-infinite' && el15 && labs.ch15) {
        labs.ch15.selectUseCase('infinite_world');
        el15.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch15-use-walls' && el15 && labs.ch15) {
        labs.ch15.selectUseCase('wall_streaming');
        el15.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (cmd === 'ch15-bench' && el15 && labs.ch15) {
        labs.ch15.runBenchmark();
        el15.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})(window);
