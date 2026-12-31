/*
 * Which account each open page belongs to. Edge and browser safe: the middleware, the root layout
 * and the script in <head> agree on these names.
 */

/** Sent by the page with every request: the account it was drawn for. */
export const accountHeader = 'x-arvello-account';
/** Set by the middleware on the page a customer opens: it is nobody's, whoever happens to be looking. */
export const publicPageHeader = 'x-arvello-public-page';
/** On the answer that refuses a page of another account. */
export const accountChangedHeader = 'x-arvello-account-changed';
export const accountAttribute = 'data-account';
/** localStorage: the account of the latest page drawn in this browser. */
export const accountStorageKey = 'arvello:account';
/** sessionStorage: this tab was reloaded because the account changed somewhere else. */
export const accountNoteKey = 'arvello:account-changed';
export const openAccountsEvent = 'arvello:open-accounts';

export const accountChangedMessage = 'Você trocou de conta. Nada foi salvo. Recarregue a página.';

/**
 * Keeps a page from acting once the browser has moved to another account: it hides itself and opens
 * again in the current one. The server refuses such a page anyway (middleware.ts); this is what makes
 * it notice before anything is tried.
 *
 * Written into <head> with `toString()`, so it must not use anything from outside its own body.
 */
export function installAccountGuard(window: Window & typeof globalThis, names: {
  header: string; changed: string; attribute: string; storageKey: string; noteKey: string;
}) {
  const { document, location } = window;
  const root = document.documentElement;
  const page = root.getAttribute(names.attribute) || '';
  // The proposal a customer opens belongs to nobody's session.
  if (location.pathname.startsWith('/p/')) return;
  try { window.localStorage.setItem(names.storageKey, page); } catch { /* The server still refuses. */ }

  let leaving = false;
  const stale = () => {
    try {
      const current = window.localStorage.getItem(names.storageKey);
      return current !== null && current !== page;
    } catch { return false; }
  };
  const leave = () => {
    if (leaving) return;
    leaving = true;
    root.style.visibility = 'hidden';
    try { if (page) window.sessionStorage.setItem(names.noteKey, '1'); } catch { /* Only the notice is lost. */ }
    location.replace('/');
  };
  const check = () => { if (stale()) leave(); };

  const send = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const request = typeof input === 'object' && 'url' in input ? input : null;
    const url = new window.URL(request ? request.url : String(input), location.href);
    if (url.origin !== location.origin) return send(input, init);
    // Never settles: the page is on its way out, and no screen should report a failure meanwhile.
    const never = new Promise<Response>(() => {});
    if (leaving || stale()) { leave(); return never; }
    const headers = new window.Headers(init?.headers ?? request?.headers);
    // A page drawn for nobody says so: it too is left behind when somebody signs in. That is also what
    // makes the sign-in form end in a new document, with the colours of the account.
    headers.set(names.header, page || 'none');
    return send(input, { ...init, headers }).then((response) => {
      if (!response.headers.get(names.changed)) return response;
      leave();
      return never;
    });
  };

  const block = (event: Event) => {
    if (!stale()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    leave();
  };
  window.addEventListener('click', block, true);
  window.addEventListener('submit', block, true);
  window.addEventListener('storage', (event) => { if (event.key === names.storageKey) check(); });
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  // A page kept for the back button must not be painted before it is checked.
  window.addEventListener('pagehide', (event) => { if (event.persisted) root.style.visibility = 'hidden'; });
  window.addEventListener('pageshow', () => {
    if (stale()) leave();
    else if (!leaving) root.style.visibility = '';
  });
  // Signing in or out without a new document: colours and data of the previous account would remain.
  new window.MutationObserver(() => {
    if (leaving || (root.getAttribute(names.attribute) || '') === page) return;
    leaving = true;
    root.style.visibility = 'hidden';
    location.reload();
  }).observe(root, { attributes: true, attributeFilter: [names.attribute] });
}

export const accountGuardScript = `(${installAccountGuard.toString()})(window, ${JSON.stringify({
  header: accountHeader, changed: accountChangedHeader, attribute: accountAttribute, storageKey: accountStorageKey, noteKey: accountNoteKey
})})`;
