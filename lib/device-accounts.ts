import { auth, getCurrentUser } from './auth';
import { getCompanyBrand, type LogoTone } from './company-brand';
import { openSavedAccount, savedAccounts, type SavedAccount } from './saved-accounts';
import { runAsOrganization } from './tenant';

export type DeviceAccount = { id: string; current: boolean } & (
  | { ok: true; name: string; company: string; color: string; onColor: string; logo: { url: string; tone: LogoTone } | null }
  | { ok: false; email: string }
);

/** The account this request is signed in with, empty when it is not. Pages are marked with it. */
export async function pageAccount() {
  return (await auth())?.user?.id ?? '';
}

const luminance = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
  .map((value) => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);

/** Each account is read inside its own company, never in that of whoever is asking. */
async function describe(id: string, name: string, organizationId: string, current: boolean): Promise<DeviceAccount> {
  const brand = await runAsOrganization(organizationId, () => getCompanyBrand());
  return {
    id, current, ok: true, name, company: brand.companyName, color: brand.primary,
    onColor: (luminance(brand.primary) + 0.05) / 0.05 >= 1.05 / (luminance(brand.primary) + 0.05) ? '#000000' : '#ffffff',
    logo: brand.logo ? { url: `data:${brand.logo.contentType};base64,${brand.logo.bytes.toString('base64')}`, tone: brand.logo.tone } : null
  };
}

async function describeSaved(account: SavedAccount): Promise<DeviceAccount> {
  const person = await openSavedAccount(account);
  return person ? describe(person.id, person.name, account.org, false) : { id: account.sub, current: false, ok: false, email: account.email };
}

/** The accounts of this device, the current one first. Read now: nothing about them is kept in the browser. */
export async function deviceAccounts(): Promise<DeviceAccount[]> {
  const [saved, session, user] = await Promise.all([savedAccounts(), auth(), getCurrentUser()]);
  const currentId = session?.user?.id;
  const others = await Promise.all(saved.filter(({ sub }) => sub !== currentId).map(describeSaved));
  if (!currentId) return others;
  if (user) return [await describe(currentId, user.name ?? '', session.user.organizationId, true), ...others];
  const own = saved.find(({ sub }) => sub === currentId);
  return own ? [{ id: currentId, current: true, ok: false, email: own.email }, ...others] : others;
}
