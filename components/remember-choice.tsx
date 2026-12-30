/** Offered wherever a password is typed: a shared device should not keep the account. */
export function RememberChoice() {
  return <label className="flex min-h-tap cursor-pointer items-start gap-3 py-1">
    <input type="checkbox" name="remember" value="1" defaultChecked className="mt-0.5 size-5 shrink-0 accent-brand" />
    <span className="min-w-0">
      <span className="block text-body text-ink">Lembrar esta conta neste aparelho</span>
      <span className="block text-caption text-ink-3">Em aparelho de outras pessoas, desmarque: você sai ao fechar o navegador.</span>
    </span>
  </label>;
}
