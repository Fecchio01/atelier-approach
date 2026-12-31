import { registerHooks } from 'node:module';

/**
 * The workflow bundle runs on Node itself, without a bundler. Two imports need help there:
 * next-auth asks for `next/server` without the extension Node requires, and DuckDB would
 * read Foursquare over the network, so it is replaced by the rows a test puts in `fsqRows`.
 */
const fakeDuckDb = `data:text/javascript,${encodeURIComponent(`
  export const DuckDBInstance = {
    create: async () => ({ connect: async () => ({
      run: async () => {}, interrupt() {},
      runAndReadAll: async (sql) => { const rows = await globalThis.fsqRows(sql); return { getRowObjectsJS: () => rows }; }
    }) }),
    fromCache: async () => { throw new Error('The open base is not available in this test.'); }
  };
`)}`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@duckdb/node-api') return { url: fakeDuckDb, format: 'module', shortCircuit: true };
    return nextResolve(/^next\/[\w-]+$/.test(specifier) ? `${specifier}.js` : specifier, context);
  }
});
