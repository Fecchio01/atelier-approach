import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { dataDir, outputDir } from './env';
import type { ScreenRecord } from './fixtures';

const columns = [['contrast', 'Contraste'], ['touch', 'Toque'], ['clipped', 'Texto cortado'], ['covered', 'Coberto'], ['small', 'Letra miúda'], ['errors', 'Erros']] as const;

export default function report() {
  // Starting the dev server with its own output folder rewrites this reference.
  if (existsSync('next-env.d.ts')) {
    const env = readFileSync('next-env.d.ts', 'utf8');
    writeFileSync('next-env.d.ts', env.replace('./.next-e2e/types/', './.next/types/'));
  }

  const records: ScreenRecord[] = readdirSync(dataDir).filter((file) => file.includes('--'))
    .map((file) => JSON.parse(readFileSync(path.join(dataDir, file), 'utf8')) as ScreenRecord)
    .sort((a, b) => a.screen.localeCompare(b.screen) || a.device.localeCompare(b.device));
  if (!records.length) return;

  const table = [
    `| Tela | Aparelho | ${columns.map(([, title]) => title).join(' | ')} |`,
    `|---|---|${columns.map(() => '---|').join('')}`,
    ...records.map((record) => `| ${record.screen} | ${record.device} | ${columns.map(([key]) => record[key].length).join(' | ')} |`)
  ];
  const details = records.flatMap((record) => {
    const sections = columns.filter(([key]) => record[key].length)
      .flatMap(([key, title]) => [`**${title}**`, '', ...record[key].map((item) => `- ${item}`), '']);
    return sections.length ? [`## ${record.screen} (${record.device}) — ${record.path}`, '', ...sections] : [];
  });
  const file = path.join(outputDir, 'auditoria.md');
  writeFileSync(file, ['# Auditoria das telas', '', ...table, '', ...details].join('\n'));

  const total = columns.map(([key, title]) => `${title.toLowerCase()} ${records.reduce((sum, record) => sum + record[key].length, 0)}`);
  console.log(`\n${records.length} capturas. Achados: ${total.join(', ')}.\nCapturas e auditoria: ${file}`);
}
