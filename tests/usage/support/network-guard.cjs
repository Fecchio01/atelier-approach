// Loaded into the app server during usage tests: nothing may leave this machine.
/* global console, process */
const net = require('node:net');

const local = new Set(['127.0.0.1', 'localhost', '::1', '0.0.0.0', '::']);
const connect = net.Socket.prototype.connect;

net.Socket.prototype.connect = function (...args) {
  // net.connect() passes an already normalized [options, callback] array.
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const options = typeof first === 'object' && first !== null ? first : { port: first, host: typeof args[1] === 'string' ? args[1] : undefined };
  const host = options.host;
  if (!options.path && host && !local.has(host) && !host.endsWith('.localhost')) {
    console.warn(`[usage] blocked outbound connection to ${host}`);
    process.nextTick(() => this.destroy(new Error(`Network is disabled in usage tests: ${host}`)));
    return this;
  }
  return connect.apply(this, args);
};
