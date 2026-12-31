import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// See scripts/patch-react-lost-ping.mjs: without it, saving can leave the screen waiting forever.
test.each(['production', 'development'])('the React that Next ships keeps notices that arrive while drawing (%s)', (build) => {
  const code = readFileSync(`node_modules/next/dist/compiled/react-dom/cjs/react-dom-client.${build}.js`, 'utf8');
  const start = code.indexOf('function pingSuspendedRoot');
  const body = code.slice(start, code.indexOf('ensureRootIsScheduled(root)', start));
  expect(body.match(/workInProgressRootPingedLanes \|= pingedLanes/g)).toHaveLength(2);
});
