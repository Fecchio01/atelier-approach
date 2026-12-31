// Loaded into the app server during usage tests: the e-mail service is played by a file.
/* global process, Response */
const fs = require('node:fs');
const path = require('node:path');

const file = process.env.USAGE_EMAIL_OUTBOX;
const realFetch = globalThis.fetch;

globalThis.fetch = async function (input, init) {
  const url = String(input && typeof input === 'object' && 'url' in input ? input.url : input);
  if (file && url === 'https://api.resend.com/emails') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${init.body}\n`);
    return new Response('{"id":"simulated"}', { status: 200 });
  }
  return realFetch.call(this, input, init);
};
