import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

/*
 * One name per thing on screen (docs/design.md): the scheduled or completed contact is a "retorno"
 * ("Follow-up" is only the funnel stage), the monthly value is "Mensalidade (MRR)", and a company is
 * never called a "lead".
 */
const files = (folder: string): string[] => readdirSync(folder).flatMap((name) => {
  const path = join(folder, name);
  return name.startsWith('.') ? [] : statSync(path).isDirectory() ? files(path) : [path];
});

const banned = [
  /follow-ups\b(?![-_])(?![^'"`]*(?:\/|test))/i,
  /(?:agendar|reagendar|concluir|cancelar|data do|intervalo do|cadência assistida de|programe um|fazer o) follow-up/i,
  /follow-up (?:agendado|concluído|cancelado|sem data|vencido)/i,
  /['">]MRR(?:['"<:]| (?!\$))|\bMRR (?:dos|vendido|em|manual|\{|\$\{)|venda e MRR|Vendas e MRR/,
  /(?:este|o|do|para o) lead\b(?![._-])|['">]Leads? sem |Seções do lead/
];
// Words people may write in a PDF or in the chat: read, never shown.
const readers = new Set(['lib/goal-pdf.ts', 'lib/result-pdf.ts']);

describe('one name for each thing', () => {
  test('no screen or message uses another name', () => {
    const found = [...files('app'), ...files('components'), ...files('lib')]
      .filter((path) => /\.tsx?$/.test(path) && !readers.has(path))
      .flatMap((path) => readFileSync(path, 'utf8').split('\n').flatMap((line, index) => {
        // History notes already stored keep their wording; lib/report-notes.ts renames them on screen.
        // History notes already stored keep their wording; lib/report-notes.ts renames them on screen.
        if (/^\s*(\/\/|\/?\*|import )/.test(line) || /\bnote: |await write\(/.test(line) || /\bnote: |await write\(/.test(line) || /'follow ?ups? concluidos?'/.test(line)) return [];
        return banned.some((pattern) => pattern.test(line)) ? [`${path}:${index + 1} ${line.trim().slice(0, 110)}`] : [];
      }));
    expect(found).toEqual([]);
  });
});
