/** Why a company left the funnel. Stored on the DISCARDED line of its history, for the reports. */
export const discardReasons = ['PRICE', 'TIMING', 'NO_RESPONSE', 'NO_FIT', 'OTHER'] as const;
export type DiscardReason = (typeof discardReasons)[number];

export const discardReasonLabels: Record<DiscardReason, string> = {
  PRICE: 'Preço', TIMING: 'Momento', NO_RESPONSE: 'Sem resposta', NO_FIT: 'Sem perfil', OTHER: 'Outro'
};

export const discardNoteLimit = 500;

export type Discard = { reason: DiscardReason; note: string | null };

export const isDiscardReason = (value: unknown): value is DiscardReason => discardReasons.includes(value as DiscardReason);

/** "Preço", or "Outro: fechou as portas". */
export const discardReasonText = ({ reason, note }: Discard) => `${discardReasonLabels[reason]}${note ? `: ${note}` : ''}`;
