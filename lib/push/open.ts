/*
 * Where a notice leads. Only these few places, built here: the address of a notice can never send
 * somebody to another site, nor switch accounts or change anything by itself.
 */

export const openPath = '/avisos/abrir';

export type NoticeTarget = { para: 'hoje' } | { para: 'darwin' } | { para: 'empresa'; item: string };

const recordId = /^[A-Za-z0-9_-]{1,64}$/;

export function targetPath(para: string, item: string) {
  if (para === 'darwin') return '/agentes';
  if (para === 'empresa' && recordId.test(item)) return `/crm?lead=${item}`;
  return '/';
}

export function noticeUrl(account: string, target: NoticeTarget) {
  return `${openPath}?${new URLSearchParams({ conta: account, ...target })}`;
}
