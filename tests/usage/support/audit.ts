import type { Page } from '@playwright/test';

export type Findings = { contrast: string[]; touch: string[]; clipped: string[]; covered: string[]; small: string[] };

/**
 * Checks what is on screen right now. With a modal open, only the modal counts,
 * since nothing behind it can be used. `minTarget` is the smallest accepted
 * side of a control, in CSS pixels.
 */
export function auditPage(page: Page, { minTarget = 24 }: { minTarget?: number } = {}): Promise<Findings> {
  return page.evaluate(inPage, { minTarget });
}

// Runs in the browser: it must not use anything from outside its own body.
function inPage({ minTarget }: { minTarget: number }): Findings {
  const found = { contrast: new Set<string>(), touch: new Set<string>(), clipped: new Set<string>(), covered: new Set<string>(), small: new Set<string>() };
  const controls = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=link],[role=switch]';
  // An open menu counts like a window: it is meant to cover what is behind it, which is audited without it.
  const modals = [...document.querySelectorAll('dialog:modal'), ...document.querySelectorAll('[role=menu]')];
  const root: Element = modals[modals.length - 1] ?? document.body;

  const ownText = (element: Element) => [...element.childNodes]
    .filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim();
  const label = (element: Element) => {
    const input = element as HTMLInputElement;
    const name = element.getAttribute('aria-label') || element.textContent || input.labels?.[0]?.textContent
      || input.placeholder || input.name || '';
    return `<${element.tagName.toLowerCase()}> ${name.replace(/\s+/g, ' ').trim().slice(0, 60)}`;
  };
  const visible = (element: Element) => {
    const box = element.getBoundingClientRect();
    // Boxes of one pixel are the usual way of hiding text for screen readers only.
    return box.width > 1 && box.height > 1 && element.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      && !element.closest('[inert]');
  };

  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const rgba = (color: string) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top: number[], under: number[], alpha = top[3]) => [0, 1, 2].map((i) => top[i] * alpha + under[i] * (1 - alpha));
  const luminance = (color: number[]) => {
    const [r, g, b] = color.map((value) => {
      const channel = value / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  /** Ratio between the text and what is painted behind it. Images and gradients are not read. */
  const ratio = (element: Element) => {
    const chain: Element[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) chain.unshift(node);
    let background = [255, 255, 255];
    let opacity = 1;
    for (const node of chain) {
      const style = getComputedStyle(node);
      opacity *= Number(style.opacity);
      const color = rgba(style.backgroundColor);
      background = over(color, background, color[3] * opacity);
    }
    const color = rgba(getComputedStyle(element).color);
    const text = over(color, background, color[3] * opacity);
    const [dark, light] = [luminance(text), luminance(background)].sort((a, b) => a - b);
    return (light + 0.05) / (dark + 0.05);
  };

  const elements = [root, ...root.querySelectorAll('*')]
    .filter((element) => !['SCRIPT', 'STYLE', 'OPTION', 'NEXTJS-PORTAL'].includes(element.tagName) && visible(element));

  for (const element of elements) {
    const text = ownText(element);
    const style = getComputedStyle(element);
    const disabled = Boolean(element.closest(':disabled,[aria-disabled=true]'));

    if (text && !disabled) {
      const size = parseFloat(style.fontSize);
      const needed = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
      const value = ratio(element);
      // 13px is the smallest text of the design base. A chart scaled down draws it smaller than its CSS says.
      const drawn = element instanceof SVGGraphicsElement ? size * Math.abs(element.getScreenCTM()?.a ?? 1) : size;
      if (drawn < 12.9) found.small.add(`${Math.round(drawn * 10) / 10}px — "${text.slice(0, 60)}"`);
      if (value < needed) found.contrast.add(`${value.toFixed(1)}:1 (mínimo ${needed}:1), ${size}px — "${text.slice(0, 60)}"`);
    }

    if (element.matches(controls) && !disabled) {
      // A checkbox or radio is also touched through its label.
      const target = element.matches('input[type=checkbox],input[type=radio]') ? (element as HTMLInputElement).labels?.[0] ?? element : element;
      const box = target.getBoundingClientRect();
      const inSentence = style.display === 'inline' && element.parentElement !== null && ownText(element.parentElement) !== '';
      if (!inSentence && (box.width < minTarget - 0.5 || box.height < minTarget - 0.5)) {
        found.touch.add(`${Math.round(box.width)}x${Math.round(box.height)} (mínimo ${minTarget}) — ${label(element)}`);
      }
    }

    if (text) {
      const hides = (value: string) => value === 'hidden' || value === 'clip';
      const cutWidth = hides(style.overflowX) && element.scrollWidth > element.clientWidth + 1;
      const cutHeight = hides(style.overflowY) && element.scrollHeight > element.clientHeight + 2;
      let cutByParent = false;
      const box = element.getBoundingClientRect();
      for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
        const parent = getComputedStyle(node);
        // Past a scrolling area the rest can still be reached.
        if (/auto|scroll/.test(parent.overflowX)) break;
        const limit = node.getBoundingClientRect();
        if (hides(parent.overflowX) && (box.right > limit.right + 2 || box.left < limit.left - 2)) cutByParent = true;
      }
      if (cutWidth || cutHeight || cutByParent) found.clipped.add(`"${text.slice(0, 80)}"`);
    }
  }
  const excess = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (excess > 1 && !modals.length) found.clipped.add(`a página rola ${excess}px na horizontal`);

  // Covered: something else receives the click in the middle of the element.
  const blocker = (element: Element) => {
    const box = element.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const top = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight ? document.elementFromPoint(x, y) : null;
    if (!top || element.contains(top) || top.contains(element) || top.closest('nextjs-portal')) return null;
    const related = (element as HTMLInputElement).labels;
    return related && [...related].some((item) => item.contains(top)) ? null : top;
  };
  /** The fixed box a blocker belongs to, if it floats (rather than a bar across the screen). */
  const floating = (element: Element) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      if (getComputedStyle(node).position === 'fixed') return node.getBoundingClientRect().width < innerWidth * 0.8;
    }
    return false;
  };
  const targets = elements.filter((element) => element.matches(controls) || ownText(element));
  const positions = new Map<Element, [number, number]>();
  for (const node of [document.scrollingElement!, ...elements.filter((e) => e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight)]) {
    positions.set(node, [node.scrollLeft, node.scrollTop]);
  }
  const restore = () => positions.forEach(([left, top], node) => node.scrollTo({ left, top, behavior: 'instant' }));
  const describe = (element: Element, top: Element) => `${label(element)} — sob ${label(top)}`;

  // As the screen opens: floating buttons must not sit on anything.
  for (const element of targets) {
    const top = blocker(element);
    if (top && floating(top)) found.covered.add(describe(element, top));
  }
  // Anywhere on the page: scrolling to the element must be enough to reach it.
  for (const element of targets) {
    element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const top = blocker(element);
    if (top) found.covered.add(describe(element, top));
  }
  restore();

  return { contrast: [...found.contrast], touch: [...found.touch], clipped: [...found.clipped], covered: [...found.covered], small: [...found.small] };
}
