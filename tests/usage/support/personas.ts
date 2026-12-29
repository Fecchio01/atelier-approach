// Fictitious companies and people. The password only exists inside the usage database.
export const password = 'senha-dos-testes-de-uso';

export const companies = {
  arvello: { id: 'arvello', name: 'Arvello Demo', niche: 'Automação comercial', city: 'Niterói - RJ', onboarded: true },
  aurora: { id: 'cliente-aurora', name: 'Aurora Climatização', niche: 'Ar-condicionado', city: 'Campinas - SP', onboarded: true },
  horizonte: { id: 'cliente-horizonte', name: 'Horizonte Contabilidade', niche: 'Contabilidade', city: 'Curitiba - PR', onboarded: true },
  /** Has not finished the first setup yet. */
  nova: { id: 'cliente-nova', name: 'Empresa Nova', niche: null, city: null, onboarded: false },
  /** The one that goes through the first setup, so `nova` stays as it is for the other tests. */
  estreia: { id: 'cliente-estreia', name: 'Empresa Estreia', niche: null, city: null, onboarded: false }
} as const;

export type CompanyKey = keyof typeof companies;

export const roles = { dono: 'OWNER', gestor: 'MANAGER', vendedor: 'SELLER' } as const;
export type RoleKey = keyof typeof roles;

export type Persona = `${CompanyKey}.${RoleKey}`;

export const personNames: Record<CompanyKey, Record<RoleKey, string>> = {
  arvello: { dono: 'João Demo', gestor: 'Ana Ribeiro', vendedor: 'Bia Costa' },
  aurora: { dono: 'Carla Nunes', gestor: 'Diego Prado', vendedor: 'Elisa Moraes' },
  horizonte: { dono: 'Fábio Teixeira', gestor: 'Gabriela Lima', vendedor: 'Hugo Martins' },
  nova: { dono: 'Iara Souza', gestor: 'Júlio Ramos', vendedor: 'Lia Duarte' },
  estreia: { dono: 'Olga Pires', gestor: 'Paulo Reis', vendedor: 'Rute Alves' }
};

export function account(persona: Persona) {
  const [company, role] = persona.split('.') as [CompanyKey, RoleKey];
  return { id: `${company}-${role}`, email: `${role}@${company}.test`, password, name: personNames[company][role], company, role };
}
