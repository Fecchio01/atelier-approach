import { open, test } from './support/fixtures';

test('metas', async ({ page, capture }) => {
  await open(page, '/metas');
  await capture('metas');
});
