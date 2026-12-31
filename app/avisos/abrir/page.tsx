import Link from 'next/link';
import { redirect } from 'next/navigation';

import { AccountForm } from '@/components/account-row';
import { AuthFrame } from '@/components/auth-frame';
import { Button, buttonClass } from '@/components/ui';
import { getCurrentUser } from '@/lib/auth';
import { getCompanyBrand } from '@/lib/company-brand';
import { pageAccount } from '@/lib/device-accounts';
import { targetPath } from '@/lib/push/open';
import { openSavedAccount, savedAccounts } from '@/lib/saved-accounts';
import { runAsOrganization } from '@/lib/tenant';

/**
 * Where a tap on a notice lands. An address alone never switches accounts: for another account of this
 * device there is a button, which posts from this site like the account menu does.
 */
export default async function OpenNoticePage({ searchParams }: { searchParams: Promise<{ conta?: string; para?: string; item?: string }> }) {
  const { conta = '', para = '', item = '' } = await searchParams;
  const user = await getCurrentUser();
  const target = targetPath(para, item);
  if (!conta || user?.id === conta) redirect(target);

  const saved = (await savedAccounts()).find(({ sub }) => sub === conta);
  const person = saved ? await openSavedAccount(saved) : null;
  const home = user ? <Link href="/" className={buttonClass('quiet', 'w-full')}>Ficar na conta atual</Link> : null;

  if (!saved || !person) {
    // Nothing is said about an account this browser cannot open.
    return <AuthFrame eyebrow="Aviso" title="Entre na conta do aviso" description="Este aviso é de uma conta que não está aberta neste aparelho. Entre nela para ver.">
      <div className="mt-6 grid gap-2">
        <Link href={user ? '/login?adicionar=1' : '/login'} className={buttonClass('primary', 'w-full')}>Entrar</Link>
        {home}
      </div>
    </AuthFrame>;
  }

  const { companyName } = await runAsOrganization(saved.org, () => getCompanyBrand());
  return <AuthFrame eyebrow="Aviso de outra conta" title={companyName} description={`Para ver, troque para a conta de ${person.name}.`}>
    <div className="mt-6 grid gap-2">
      <AccountForm action="switch" account={conta} from={await pageAccount()}>
        <input type="hidden" name="para" value={para} />
        <input type="hidden" name="item" value={item} />
        <Button type="submit" variant="primary" className="w-full">Trocar de conta e ver</Button>
      </AccountForm>
      {home}
    </div>
  </AuthFrame>;
}
