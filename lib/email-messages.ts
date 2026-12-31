/* Nothing here comes from what a person typed, so nothing needs escaping. */

const page = (paragraphs: string[]) =>
  `<!doctype html><html lang="pt-BR"><body style="font-family:sans-serif;font-size:16px;line-height:1.5;color:#1d1d1f">${paragraphs.map((paragraph) => `<p>${paragraph}</p>`).join('')}</body></html>`;

/** `link` is built from the configured address and a code of letters, digits, `-` and `_`. */
export function resetEmail(to: string, link: string) {
  const opening = 'Pediram para criar uma senha nova para a sua conta do Arvello Approach.';
  const limits = 'O link vale por 30 minutos e funciona uma vez só.';
  const otherwise = 'Se não foi você, ignore este e-mail: sua senha continua a mesma.';
  return {
    to,
    subject: 'Crie uma senha nova no Arvello Approach',
    text: [opening, `Abra este link para escolher a senha:\n${link}`, limits, otherwise].join('\n\n'),
    html: page([opening, `<a href="${link}">Criar senha nova</a>`, limits, otherwise])
  };
}

/** No link on purpose: a warning that asks for a click is what a fake warning looks like. */
export function passwordChangedEmail(to: string) {
  const paragraphs = [
    'A senha da sua conta do Arvello Approach foi alterada. Os outros aparelhos foram desconectados.',
    'Se foi você, não precisa fazer nada.',
    'Se não foi você, abra o Arvello Approach, use “Esqueci a senha” na entrada e avise o dono da sua empresa.'
  ];
  return { to, subject: 'Sua senha do Arvello Approach mudou', text: paragraphs.join('\n\n'), html: page(paragraphs) };
}
