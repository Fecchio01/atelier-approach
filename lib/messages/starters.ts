/*
 * The messages every company starts with. They live here, not in the database: a company only
 * gets a row when it edits or archives one. General on purpose, because we do not know what each
 * company sells, and they claim nothing about the customer.
 */
export const starterTemplates = [
  {
    key: 'first-contact', title: 'Primeiro contato', niche: '',
    body: 'Olá! Aqui é {seu nome}, da {sua empresa}. Este é o contato de {empresa}? Queria te apresentar uma ideia em poucas linhas, pode ser?'
  },
  {
    key: 'quick-question', title: 'Pergunta rápida', niche: '',
    body: 'Oi, tudo bem? Aqui é {seu nome}, da {sua empresa}. Estou entrando em contato com empresas do ramo de {nicho} em {cidade}. Posso te fazer uma pergunta rápida sobre {empresa}?'
  },
  {
    key: 'follow-up', title: 'Retorno sem resposta', niche: '',
    body: 'Oi! Aqui é {seu nome}, da {sua empresa}. Te mandei uma mensagem há alguns dias. Ainda faz sentido conversarmos? Se não for o momento, sem problema.'
  }
] as const;
