export const roleLabels = { OWNER: 'Dono', MANAGER: 'Gestor', SELLER: 'Vendedor' } as const;
export type Role = keyof typeof roleLabels;

export const roleDescriptions: Record<Role, string> = {
  OWNER: 'Tudo, inclusive equipe e configurações',
  MANAGER: 'Equipe, metas, serviços e configurações',
  SELLER: 'Empresas, funil e tarefas; descarta e recupera, sem excluir de vez'
};

/** Owners and managers change how the company works; sellers work the leads. */
export function canManage(user: { role?: string | null }) {
  return user.role !== 'SELLER';
}

export const forbiddenMessage = 'Só o dono ou um gestor da empresa pode fazer isso.';
