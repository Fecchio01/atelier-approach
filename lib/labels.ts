import type { ActivityType, Channel } from '@prisma/client';

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export const channelLabels: Record<Channel, string> = {
  WHATSAPP: 'WhatsApp', PHONE: 'Telefone', EMAIL: 'E-mail', INSTAGRAM: 'Instagram', IN_PERSON: 'Presencial', OTHER: 'Outro'
};

export const activityLabels: Record<ActivityType, string> = {
  CONTACT: 'Abordagem registrada',
  STAGE_CHANGE: 'Etapa atualizada',
  FOLLOW_UP_SCHEDULED: 'Follow-up agendado',
  FOLLOW_UP_COMPLETED: 'Follow-up concluído',
  FOLLOW_UP_CANCELLED: 'Follow-up cancelado',
  SALE_WON: 'Negócio ganho',
  SALE_FINANCIALS_UPDATED: 'Valores da venda atualizados',
  SALE_REVERSED: 'Venda revertida',
  LEAD_REOPENED: 'Empresa reaberta',
  DISCARDED: 'Empresa descartada',
  CRM_TASK_CREATED: 'Ação criada',
  CRM_TASK_UPDATED: 'Ação atualizada',
  CRM_TASK_COMPLETED: 'Ação concluída',
  CRM_TASK_CANCELLED: 'Ação cancelada'
};

/** A rate needs approaches: with none in the period there is nothing to divide by. */
export const channelConversion = ({ approaches, conversionRate }: { approaches: number; conversionRate: number }) =>
  approaches ? `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(conversionRate * 100)}%` : 'sem taxa';

export const memberLabel = (id: string, name: string | null | undefined) =>
  name || (id.startsWith('system:') ? 'Automação' : id === 'unknown' ? 'Sem responsável' : 'Membro da equipe');
