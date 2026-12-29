'use client';

export const openSearchEvent = 'atelier:open-search';

/**
 * Opens the search window. It runs inside the tap itself, which is what lets a
 * phone raise the keyboard. Focus goes back to `opener` on close.
 */
export function openSearch(opener: HTMLElement) {
  window.dispatchEvent(new CustomEvent(openSearchEvent, { detail: { opener } }));
}
