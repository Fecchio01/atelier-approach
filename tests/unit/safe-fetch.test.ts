import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';

import { isPublicAddress, safeFetch } from '../../lib/safe-fetch';

let server: Server;
let ipv6: Server;
let port = 0;
let port6 = 0;
let hits = 0;

const handler: Parameters<typeof createServer>[1] = (request, response) => {
  hits += 1;
  if (request.url === '/big') return void response.end('x'.repeat(5_000));
  if (request.url === '/bomb') return void response.writeHead(200, { 'content-encoding': 'gzip' }).end(gzipSync('x'.repeat(100_000)));
  if (request.url === '/gzip') return void response.writeHead(200, { 'content-encoding': 'gzip' }).end(gzipSync('comprimido'));
  if (request.url === '/slow') { response.writeHead(200); return void response.write('começo'); }
  if (request.url === '/away') return void response.writeHead(302, { location: 'http://169.254.169.254/latest' }).end();
  response.end('olá');
};

beforeAll(async () => {
  server = createServer(handler);
  ipv6 = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  await new Promise<void>((resolve) => ipv6.listen(0, '::1', resolve));
  port = (server.address() as AddressInfo).port;
  port6 = (ipv6.address() as AddressInfo).port;
});
afterAll(() => { server.closeAllConnections(); ipv6.closeAllConnections(); server.close(); ipv6.close(); });
beforeEach(() => { hits = 0; });

const resolvesTo = (...addresses: string[]) => async () => addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
// Stands in for a public site: the local test server is the only internal address let through.
const local = { allowAddress: (address: string) => address === '127.0.0.1', resolve: resolvesTo('127.0.0.1') };
const site = (path: string) => `http://empresa.example:${port}${path}`;

describe('reading an address that came from outside', () => {
  test.each([
    '127.0.0.1', '0.0.0.0', '10.1.2.3', '172.20.0.1', '192.168.0.10', '169.254.169.254', '100.100.0.1', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fe80::1', 'fd00::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::a00:1', '2002:7f00:1::', '2001:db8::1'
  ])('treats %s as not public', (address) => expect(isPublicAddress(address)).toBe(false));

  test.each(['8.8.8.8', '200.147.3.157', '2606:4700:4700::1111', '2804:14d::1'])('treats %s as public', (address) => expect(isPublicAddress(address)).toBe(true));

  test('refuses internal addresses written in the URL, in any spelling', async () => {
    for (const url of [`http://127.0.0.1:${port}/`, `http://2130706433:${port}/`, `http://[::1]:${port6}/`, `http://[::ffff:127.0.0.1]:${port}/`, `http://localhost:${port}/`]) {
      await expect(safeFetch(url)).rejects.toThrow();
    }
    expect(hits).toBe(0);
  });

  test('refuses a public name that answers with an internal address, even among public ones', async () => {
    for (const resolve of [resolvesTo('127.0.0.1'), resolvesTo('::1'), resolvesTo('8.8.8.8', '10.0.0.1')]) {
      await expect(safeFetch(site('/'), { resolve })).rejects.toThrow();
    }
    expect(hits).toBe(0);
  });

  test('reads an allowed site and hands redirects back without following them', async () => {
    const page = await safeFetch(site('/'), local);
    expect([page.status, await page.text()]).toEqual([200, 'olá']);
    const redirect = await safeFetch(site('/away'), local);
    expect([redirect.status, redirect.headers.get('location')]).toEqual([302, 'http://169.254.169.254/latest']);
    await expect(safeFetch(redirect.headers.get('location')!)).rejects.toThrow();
    expect(await (await safeFetch(site('/gzip'), local)).text()).toBe('comprimido');
    expect(hits).toBe(3);
  });

  test('gives up nothing of a page larger than the limit, compressed or not', async () => {
    for (const path of ['/big', '/bomb']) {
      expect(await (await safeFetch(site(path), { ...local, maxBytes: 1_000 })).text()).toBe('');
    }
  });

  test('stops waiting for a page that never ends', async () => {
    await expect(safeFetch(site('/slow'), { ...local, timeoutMs: 100 })).rejects.toThrow();
  });
});
