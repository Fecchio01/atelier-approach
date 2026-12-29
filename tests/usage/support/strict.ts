/** `USAGE_STRICT` lists the screens that must have no findings, e.g. `painel,crm-*` or `*`. */
export function isStrict(screen: string, list = process.env.USAGE_STRICT) {
  return (list ?? '').split(',').map((item) => item.trim()).filter(Boolean)
    .some((item) => new RegExp(`^${item.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`).test(screen));
}
