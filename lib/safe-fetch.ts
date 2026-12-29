import { lookup } from 'node:dns/promises';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';

/*
 * For addresses that come from outside (a company's website, a map link): only public servers,
 * with a size and a time limit. Redirects are never followed here, so each hop is checked again.
 */

const internal = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4]
] as const) internal.addSubnet(network, prefix, 'ipv4');
// In IPv6 only global unicast is public, minus the ranges that wrap or document other addresses.
const global6 = new BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
const special6 = new BlockList();
for (const [network, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) special6.addSubnet(network, prefix, 'ipv6');

export function isPublicAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !internal.check(address, 'ipv4');
  return family === 6 && global6.check(address, 'ipv6') && !special6.check(address, 'ipv6');
}

type Resolve = (hostname: string) => Promise<Array<{ address: string; family: number }>>;
export type SafeFetchOptions = {
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxBytes?: number;
  /** Replaced only by tests, which have nothing but a local server to talk to. */
  resolve?: Resolve;
  allowAddress?: (address: string) => boolean;
};

const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_MAX_BYTES = 1_000_000;

const refused = (host: string) => new Error(`Address not allowed: ${host}`);
const decoders = { gzip: gunzipSync, deflate: inflateSync, br: brotliDecompressSync };

/** A GET whose body, when larger than the limit, comes back empty. */
export function safeFetch(target: string, options: SafeFetchOptions = {}): Promise<Response> {
  const {
    resolve = (hostname: string) => lookup(hostname, { all: true, verbatim: true }),
    allowAddress = isPublicAddress, maxBytes = DEFAULT_MAX_BYTES
  } = options;

  return new Promise<Response>((done, fail) => {
    const url = new URL(target);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw refused(url.protocol);
    const host = url.hostname.replace(/^\[|\]$/g, '');
    // An address written in the URL never goes through the lookup below.
    if (isIP(host) && !allowAddress(host)) throw refused(host);

    // The connection uses exactly the addresses checked here: the name is not asked twice.
    const checkedLookup: LookupFunction = (hostname, lookupOptions, callback) => {
      resolve(hostname).then((addresses) => {
        if (!addresses.length || !addresses.every(({ address }) => allowAddress(address))) return callback(refused(hostname), '', 4);
        if (lookupOptions.all) return (callback as unknown as (error: null, list: typeof addresses) => void)(null, addresses);
        callback(null, addresses[0].address, addresses[0].family);
      }, (error) => callback(error, '', 4));
    };

    const timeout = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
    const request = send(url, {
      agent: false, lookup: checkedLookup,
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
      headers: { ...options.headers, 'accept-encoding': 'identity' }
    }, (incoming) => read(incoming, maxBytes).then(done, fail));
    request.on('socket', (socket) => socket.once('connect', () => {
      if (!allowAddress(socket.remoteAddress ?? '')) request.destroy(refused(host));
    }));
    request.on('error', fail);
    request.end();
  });
}

async function read(incoming: IncomingMessage, maxBytes: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of incoming) {
    size += (chunk as Buffer).length;
    if (size > maxBytes) break;
    chunks.push(chunk as Buffer);
  }
  let body: Buffer = size > maxBytes ? Buffer.alloc(0) : Buffer.concat(chunks);
  const decode = decoders[incoming.headers['content-encoding'] as keyof typeof decoders];
  if (decode && body.length) {
    try {
      body = decode(body, { maxOutputLength: maxBytes });
    } catch {
      body = Buffer.alloc(0);
    }
  }
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (value !== undefined) headers.set(name, [value].flat().join(', '));
  }
  const status = incoming.statusCode ?? 0;
  return new Response([204, 205, 304].includes(status) ? null : new Uint8Array(body), { status, headers });
}
