import Link from 'next/link';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { after } from 'next/server';
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr';

import { clearAttempts } from '@/lib/attempt-limit';
import { getCurrentUser } from '@/lib/auth';
import { LOGIN_ACCOUNT } from '@/lib/login';
import { changeOwnPassword } from '@/lib/member-credentials';
import { notifyPasswordChanged } from '@/lib/password-reset';
import { sessionToken } from '@/lib/saved-accounts';
import { enterAccount } from '@/lib/sign-in';
import { ProfileForm } from '@/components/profile-form';
import { FollowUpSettings, ServiceCatalogSettings } from '@/components/commercial-settings-form';
import { CommercialParts } from '@/components/commercial-parts';
import { Button, buttonClass, Field, Group, PageHeading, Row } from '@/components/ui';
import { PasswordSettingsPanel } from '@/components/password-settings-panel';
import { SettingsTabs } from '@/components/settings-tabs';
import { getSettingsInitialTab } from '@/lib/settings-tabs';
import { getFollowUpDelayDays } from '@/lib/commercial-settings';
import { prisma } from '@/lib/db';
import { AutonomousProspectingSettings } from '@/components/autonomous-prospecting-settings';
import { CompanyForm } from '@/components/company-form';
import { getCompanyFormValues } from '@/lib/company-values';
import { canManage } from '@/lib/roles';
import { MessageTemplateSettings } from '@/components/message-template-settings';
import { nicheForMessage } from '@/lib/messages/fill';
import { listMessageTemplates } from '@/lib/messages/templates';
import { AppearanceSettings } from '@/components/appearance-settings';
import { NotificationSettings } from '@/components/notification-settings';
import { vapidSettings } from '@/lib/push/config';
import { BrandForm } from '@/components/brand-form';
import { getCompanyBrand } from '@/lib/company-brand';
import { parseTheme, themeCookie } from '@/lib/theme';

async function changePassword(formData: FormData) {
  'use server';
  const user = await getCurrentUser();
  if (!user || !user.email) redirect('/login');

  const currentPassword = String(formData.get('currentPassword') || '');
  const newPassword = String(formData.get('newPassword') || '');
  const confirmPassword = String(formData.get('confirmPassword') || '');

  if (newPassword.length < 8 || newPassword.length > 128) redirect('/configuracoes?password=length');
  if (newPassword !== confirmPassword) redirect('/configuracoes?password=confirm');
  if (newPassword === currentPassword) redirect('/configuracoes?password=same');
  const email = user.email.trim().toLowerCase();
  const keep = (await sessionToken())?.keep !== false;
  const result = await changeOwnPassword({ id: user.id, email }, currentPassword, newPassword);
  if (result !== 'ok') redirect(`/configuracoes?password=${result}`);
  after(() => notifyPasswordChanged(email));

  // Every session ended with the old password: this device signs in again and stays.
  await clearAttempts(LOGIN_ACCOUNT, email);
  try {
    await enterAccount(email, newPassword, keep);
  } catch (error) {
    // Read by name: importing the class would bring next-auth into every test of this screen.
    if ((error as { type?: string }).type === 'CredentialsSignin') redirect('/login?password=updated');
    throw error;
  }
  redirect('/configuracoes?password=updated');
}

const passwordErrors: Record<string, string> = {
  length: 'A nova senha precisa ter de 8 a 128 caracteres.',
  confirm: 'A confirmação não corresponde à nova senha.',
  same: 'Escolha uma senha diferente da atual.',
  current: 'A senha atual não confere.',
  blocked: 'Muitas tentativas com a senha atual. Aguarde 15 minutos e tente de novo.'
};

const onlyManagers = 'Só o dono ou um gestor muda esta parte.';

function Fact({ label, value }: { label: string; value: string }) {
  return <Row className="justify-between"><span className="text-body text-ink">{label}</span><span className="min-w-0 text-right text-body text-ink-3">{value}</span></Row>;
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ password?: string; aba?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const [params, services, followUpDelayDays, automationSettings] = await Promise.all([
    searchParams,
    prisma.serviceCatalogItem.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }] }),
    getFollowUpDelayDays(),
    prisma.agentAutomationSettings.findUnique({ where: { id: 'team' } })
  ]);
  const initialTab = getSettingsInitialTab(params.password, params.aba);
  const theme = parseTheme((await cookies()).get(themeCookie)?.value);
  const manages = canManage(user);
  // Without the keys of the server the notices do not exist, not even in the HTML.
  const noticeKey = vapidSettings()?.publicKey;
  const automation = {
    enabled: automationSettings?.prospectingEnabled ?? true,
    dailyLimit: automationSettings?.prospectingDailyLimit ?? 10,
    time: automationSettings?.prospectingTime ?? '09:00',
    niches: automationSettings?.prospectingNiches ?? []
  };
  const [company, brand] = manages ? await Promise.all([getCompanyFormValues(), getCompanyBrand()]) : [null, null];
  const messages = manages ? await Promise.all([
    listMessageTemplates(),
    prisma.lead.findMany({ select: { category: true }, distinct: ['category'], take: 100 })
  ]) : null;

  return <div className="mx-auto max-w-2xl space-y-section p-page pt-6 md:pt-12">
    <div>
      <Link href="/painel" className={buttonClass('quiet', '-ml-4 mb-2')}><ArrowLeftIcon size={16} aria-hidden="true" /> Voltar ao Painel</Link>
      <PageHeading eyebrow="Sua conta" title="Configurações" description="Gerencie suas informações, segurança e preferências comerciais." />
    </div>

    <SettingsTabs
      initialTab={initialTab}
      accountPanel={<div className="space-y-section"><ProfileForm name={user.name ?? ''} avatarUrl={user.image ?? ''} email={user.email ?? ''} /><AppearanceSettings initial={theme} />{noticeKey && <NotificationSettings publicKey={noticeKey} />}</div>}
      securityPanel={<PasswordSettingsPanel initiallyExpanded={Boolean(params.password && passwordErrors[params.password])} error={params.password ? passwordErrors[params.password] : undefined}
        notice={params.password === 'updated' ? 'Senha atualizada. Os outros aparelhos foram desconectados.' : undefined}>
        <form action={changePassword} className="grid gap-4">
          <Field label="Senha atual" name="currentPassword" type="password" autoComplete="current-password" required />
          <Field label="Nova senha" name="newPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
          <Field label="Confirmar nova senha" name="confirmPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} required hint="Ao salvar, os outros aparelhos saem. Este continua conectado." />
          <Button type="submit" variant="primary" className="w-full sm:w-fit">Atualizar senha</Button>
        </form>
      </PasswordSettingsPanel>}
      commercialPanel={<CommercialParts
        company={company && <CompanyForm values={company} />}
        brand={brand && <BrandForm primary={brand.primary} secondary={brand.secondary} logo={brand.logo && { url: brand.logo.url, tone: brand.logo.tone }} />}
        services={<ServiceCatalogSettings services={services.map(({ id, name, price, billingType, isActive, scope, deliverables, restrictions }) => ({ id, name, price: price.toString(), billingType, isActive, scope, deliverables, restrictions }))} canEdit={manages} />}
        messages={messages && <MessageTemplateSettings
          initial={messages[0]}
          niches={[...new Set(messages[1].map(({ category }) => nicheForMessage(category)).filter(Boolean))].sort((one, other) => one.localeCompare(other, 'pt-BR'))}
          example={{ empresa: 'Padaria Exemplo', nicho: 'padaria', cidade: company?.cities[0]?.city ?? 'Campinas', 'seu nome': user.name ?? '', 'sua empresa': company?.name ?? '' }}
        />}
        followUp={manages ? <FollowUpSettings followUpDelayDays={followUpDelayDays} /> : <Group title="Prazo de retorno" footer={onlyManagers}>
          <Fact label="Retorno sem data escolhida" value={`${followUpDelayDays} ${followUpDelayDays === 1 ? 'dia' : 'dias'}`} />
        </Group>}
      />}
      automationPanel={!manages ? <Group title="Pesquisa diária de empresas" footer={onlyManagers}>
        <Fact label="Pesquisa diária" value={automation.enabled ? 'Ligada' : 'Desligada'} />
        <Fact label="Empresas por dia" value={String(automation.dailyLimit)} />
        <Fact label="Horário (Brasília)" value={automation.time} />
        <Fact label="Nichos" value={automation.niches.join(', ') || 'Sorteio automático'} />
      </Group> : <AutonomousProspectingSettings key={JSON.stringify([automationSettings?.prospectingDailyLimit, automationSettings?.prospectingNiches])} initialEnabled={automation.enabled} initialDailyLimit={automation.dailyLimit} initialTime={automation.time} initialNiches={automation.niches} />}
    />
  </div>;
}
