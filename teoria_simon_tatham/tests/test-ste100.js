'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

function run() {
  const rootDir = path.resolve(__dirname, '..');
  const docs = [
    'common/DOC_STE100_EN.md',
    'common/DOC_STE100_ES.md',
    'algoritmo_1_expansion_recursiva/DOC_STE100_EN.md',
    'algoritmo_1_expansion_recursiva/DOC_STE100_ES.md',
    'algoritmo_2_coordenadas_combinatorias/DOC_STE100_EN.md',
    'algoritmo_2_coordenadas_combinatorias/DOC_STE100_ES.md',
    'algoritmo_3_transductores_y_cuatro_colores/DOC_STE100_EN.md',
    'algoritmo_3_transductores_y_cuatro_colores/DOC_STE100_ES.md',
    'algoritmo_4_seguimiento_y_h7h8/DOC_STE100_EN.md',
    'algoritmo_4_seguimiento_y_h7h8/DOC_STE100_ES.md',
    'resumen_comparativo/DOC_STE100_EN.md',
    'resumen_comparativo/DOC_STE100_ES.md',
    'mapa_juego/DOC_STE100_EN.md',
    'mapa_juego/DOC_STE100_ES.md'
  ];

  for (const rel of docs) {
    const full = path.join(rootDir, rel);
    assert(fs.existsSync(full), 'Falta documento STE100: ' + rel);
    const txt = fs.readFileSync(full, 'utf8');
    assert(/Glossary|Glosario/.test(txt), 'Falta sección de Glosario en ' + rel);

    const lines = txt.split(/\r?\n/);
    let inCode = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('```')) {
        inCode = !inCode;
        continue;
      }
      if (inCode || !line || line.startsWith('#') || line.startsWith('|')) continue;

      const isProc = /^\d+\.\s+/.test(line);
      const cleaned = line.replace(/^\d+\.\s+/, '').replace(/^\*\s+/, '');
      const masked = cleaned
        .replace(/file:\/\/\//g, 'FILE_URL')
        .replace(/`[^`]+`/g, 'CODE_TOK')
        .replace(/\d+\.\d+(?:\.\d+)*/g, 'NUM');

      const sentences = masked.split(/(?<=[.!?])\s+/).filter(function (s) {
        return s.trim().length > 0;
      });
      for (const s of sentences) {
        const words = s.replace(/[.:,;!?()[\]]/g, ' ').trim().split(/\s+/).filter(Boolean);
        const limit = isProc ? 20 : 25;
        assert(
          words.length <= limit,
          `${rel}:${i + 1} excede límite STE100 (${words.length} > ${limit}): "${s}"`
        );
      }
    }
  }
  return { checkedDocs: docs.length };
}

if (require.main === module) {
  console.log('STE100 OK:', run());
}

module.exports = { run };
