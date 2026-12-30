import { z } from 'zod';

export const TITLE_MAX = 60;
export const NICHE_MAX = 60;
export const BODY_MAX = 1000;

export const templateSchema = z.object({
  title: z.string().trim().min(1, 'Dê um nome à mensagem.').max(TITLE_MAX, `O nome vai até ${TITLE_MAX} caracteres.`),
  niche: z.string().trim().max(NICHE_MAX, `O nicho vai até ${NICHE_MAX} caracteres.`),
  body: z.string().trim().min(1, 'Escreva a mensagem.').max(BODY_MAX, `A mensagem vai até ${BODY_MAX} caracteres.`)
});

export type TemplateInput = z.infer<typeof templateSchema>;

/** A message as the screens get it. `id` of a starting one stays the same after it is changed. */
export type MessageTemplateView = TemplateInput & { id: string; archived: boolean };
