/*
 * How often one origin may knock on the public proposal addresses. Outside Vercel every request is
 * one origin (see `requestOrigin`).
 */
import type { AttemptRule } from '../attempt-limit';

const windowMs = 10 * 60_000;

/** Only addresses that open nothing are counted, so a customer reloading is never stopped. */
export const linkMissRule: AttemptRule = { scope: 'proposal-link', max: 30, windowMs };
/** Every download is counted: each one draws a PDF. */
export const linkPdfRule: AttemptRule = { scope: 'proposal-pdf', max: 20, windowMs };
