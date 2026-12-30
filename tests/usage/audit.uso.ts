import { expect, test } from '@playwright/test';

import { auditPage } from './support/audit';
import { usageDatabaseUrl } from './support/env';
import { isStrict } from './support/strict';

const html = (body: string) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;background:#000;color:#fff;font:16px sans-serif}button{min-width:48px;min-height:48px}</style>${body}`;

test.describe('screen audit', () => {
  test('reports text below the WCAG contrast ratio', async ({ page }) => {
    await page.setContent(html('<p style="color:#555">apagado</p><p>legível</p><div style="opacity:.3"><p>translúcido</p></div><button disabled style="color:#555;background:#000">inativo</button>'));
    const { contrast } = await auditPage(page);
    expect(contrast.join('\n')).toContain('apagado');
    expect(contrast.join('\n')).toContain('translúcido');
    expect(contrast).toHaveLength(2);
  });

  test('reports text under 13px', async ({ page }) => {
    await page.setContent(html('<p style="font-size:12px">miúdo</p><p style="font-size:13px">no limite</p><svg width="100" height="30"><text x="0" y="20" fill="#fff" style="font-size:10px">no desenho</text></svg>'));
    const { small } = await auditPage(page);
    expect(small.join('\n')).toContain('miúdo');
    expect(small.join('\n')).toContain('no desenho');
    expect(small).toHaveLength(2);
  });

  test('reports small touch targets but not links inside a sentence', async ({ page }) => {
    await page.setContent(html('<button style="min-width:0;min-height:0;width:20px;height:20px" aria-label="miúdo"></button><button>amplo</button><p>Leia o <a href="#">regulamento</a> antes.</p><label style="display:flex;min-height:48px;min-width:200px"><input type="checkbox">aceito</label>'));
    const { touch } = await auditPage(page, { minTarget: 44 });
    expect(touch).toHaveLength(1);
    expect(touch[0]).toContain('miúdo');
  });

  test('reports cut off text, ignoring screen-reader-only text', async ({ page }) => {
    await page.setContent(html('<p style="width:60px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">nome comprido demais</p><div style="width:50px;overflow:hidden"><p style="width:300px">vaza do cartão</p></div><p style="width:1px;height:1px;overflow:hidden;position:absolute">só leitor</p><p>inteiro</p>'));
    const { clipped } = await auditPage(page);
    expect(clipped).toHaveLength(2);
    expect(clipped.join('\n')).toContain('nome comprido demais');
    expect(clipped.join('\n')).toContain('vaza do cartão');
  });

  test('reports elements covered by fixed bars or floating buttons', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 600 });
    await page.setContent(html(`<button>livre</button><div style="height:900px"></div><button>no rodapé</button>
      <div style="position:fixed;bottom:0;left:0;right:0;height:80px;background:#222"></div>
      <button style="position:absolute;top:200px;right:0">sob o flutuante</button>
      <div style="position:fixed;top:190px;right:0;width:70px;height:70px;background:#333"></div>`));
    const { covered } = await auditPage(page);
    expect(covered.join('\n')).toContain('no rodapé');
    expect(covered.join('\n')).toContain('sob o flutuante');
    expect(covered.join('\n')).not.toContain('livre');
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  });

  test('audits only an open menu, which is meant to cover what is behind it', async ({ page }) => {
    await page.setContent(html('<p style="color:#555">atrás</p><button>coberto</button><div role="menu" style="position:fixed;inset:0;background:#111"><button style="color:#555;background:#000">no menu</button></div>'));
    const { contrast, covered } = await auditPage(page);
    expect(contrast.join('\n')).toContain('no menu');
    expect(contrast.join('\n')).not.toContain('atrás');
    expect(covered).toEqual([]);
  });

  test('audits only the open modal', async ({ page }) => {
    await page.setContent(html('<p style="color:#555">atrás</p><dialog><p style="color:#555;background:#000">na janela</p></dialog><script>document.querySelector("dialog").showModal()</script>'));
    const { contrast, covered } = await auditPage(page);
    expect(contrast.join('\n')).toContain('na janela');
    expect(contrast.join('\n')).not.toContain('atrás');
    expect(covered).toEqual([]);
  });
});

test.describe('harness rules', () => {
  test('strict mode is chosen per screen', () => {
    expect(isStrict('crm-funil', 'painel,crm-*')).toBe(true);
    expect(isStrict('painel', 'painel,crm-*')).toBe(true);
    expect(isStrict('metas', 'painel,crm-*')).toBe(false);
    expect(isStrict('metas', undefined)).toBe(false);
    expect(isStrict('metas', '*')).toBe(true);
  });

  test('only ever uses a separate database on this machine', () => {
    expect(usageDatabaseUrl({ TEST_DATABASE_URL: 'postgresql://postgres@127.0.0.1:54339/t_01?schema=atelier_test' }))
      .toBe('postgresql://postgres@127.0.0.1:54339/t_01_uso?schema=atelier');
    expect(() => usageDatabaseUrl({ USAGE_DATABASE_URL: 'postgresql://postgres@db.example.com/app' })).toThrow();
    expect(() => usageDatabaseUrl({ USAGE_DATABASE_URL: 'postgresql://postgres@127.0.0.1/app?host=db.example.com' })).toThrow();
    expect(() => usageDatabaseUrl({})).toThrow();
  });
});
