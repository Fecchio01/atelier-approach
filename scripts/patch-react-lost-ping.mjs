/*
 * The React inside Next drops a "this part is ready" notice that arrives while it is still drawing
 * another part. The screen then waits forever: "Salvando…" never ends, although everything was saved.
 * The notice is kept instead, as React already does in the neighbouring case.
 * Still present in next 15.5.31, the newest of its line. When a newer Next no longer has this code,
 * tests/unit/react-lost-ping.test.ts fails: check `npm run test:usage -- carregamento` and delete both.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import console from 'node:console';
import { fileURLToPath } from 'node:url';

const compiled = resolve(dirname(fileURLToPath(import.meta.url)), '../node_modules/next/dist/compiled');
const files = ['react-dom', 'react-dom-experimental'].flatMap((name) => [
  'react-dom-client.production.js', 'react-dom-client.development.js', 'react-dom-profiling.profiling.js', 'react-dom-profiling.development.js'
].map((file) => resolve(compiled, name, 'cjs', file)));

const dropped = /\? (0 === \(executionContext & 2\)|\(executionContext & RenderContext\) === NoContext) &&\s+prepareFreshStack\(root, 0\)(\s+): \(workInProgressRootPingedLanes \|= pingedLanes\)/;

for (const file of files) {
  if (!existsSync(file)) continue;
  const code = readFileSync(file, 'utf8');
  const kept = code.replace(dropped, '? $1$2? prepareFreshStack(root, 0)$2: (workInProgressRootPingedLanes |= pingedLanes)$2: (workInProgressRootPingedLanes |= pingedLanes)');
  if (kept !== code) writeFileSync(file, kept);
  else if (!code.includes('? prepareFreshStack(root, 0)')) console.warn(`[react] Correção do aviso perdido não aplicada em ${file}`);
}
