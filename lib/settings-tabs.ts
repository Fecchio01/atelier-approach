export type SettingsTab = 'account' | 'security' | 'commercial' | 'automation';

const passwordErrorCodes = new Set(['length', 'confirm', 'same', 'current', 'blocked', 'updated']);

export function getSettingsInitialTab(passwordError?: string, tab?: string): SettingsTab {
  if (passwordError && passwordErrorCodes.has(passwordError)) return 'security';
  return tab === 'automacao' ? 'automation' : 'account';
}
