import { describe, expect, test } from 'vitest';

import { cityFromAddress, fillMessage, nicheForMessage, sameNiche, templatesForNiche } from '../../lib/messages/fill';
import { starterTemplates } from '../../lib/messages/starters';

const all = { empresa: 'Padaria Santa Rosa', nicho: 'padaria', cidade: 'Niterói', 'seu nome': 'Ana', 'sua empresa': 'Aurora Clima' };
const without = (...keys: (keyof typeof all)[]) => ({ ...all, ...Object.fromEntries(keys.map((key) => [key, ''])) });

describe('preencher a mensagem', () => {
  test('troca os campos pelos dados', () => {
    expect(fillMessage('Olá, {empresa}! Sou {seu nome}, da {sua empresa}: {nicho} em {cidade}.', all))
      .toBe('Olá, Padaria Santa Rosa! Sou Ana, da Aurora Clima: padaria em Niterói.');
  });

  test.each([
    ['empresas de {nicho} em {cidade}.', ['cidade'], 'empresas de padaria.'],
    ['empresas de {nicho} em {cidade}.', ['nicho'], 'empresas em Niterói.'],
    ['empresas de {nicho} em {cidade} e queria falar.', ['nicho', 'cidade'], 'empresas e queria falar.'],
    ['Aqui é {seu nome}, da {sua empresa}.', ['seu nome'], 'Aqui é da Aurora Clima.'],
    ['Aqui é {seu nome}, da {sua empresa}.', ['sua empresa'], 'Aqui é Ana.'],
    ['Olá! Aqui é {seu nome}, da {sua empresa}. Tudo bem?', ['seu nome', 'sua empresa'], 'Olá! Tudo bem?'],
    ['com empresas do ramo de {nicho} em {cidade}.', ['nicho'], 'com empresas em Niterói.'],
    ['Olá, {empresa}!', ['empresa'], 'Olá!'],
    ['{empresa}, tudo bem?', ['empresa'], 'Tudo bem?'],
    ['Uma ideia para a {empresa}.', ['empresa'], 'Uma ideia.'],
    ['Vi que atendem na cidade de {cidade}, certo?', ['cidade'], 'Vi que atendem, certo?'],
    ['Ideia - {cidade}.', ['cidade'], 'Ideia.'],
    ['Atendemos ({cidade}) hoje', ['cidade'], 'Atendemos hoje'],
    ['{cidade}: temos uma ideia', ['cidade'], 'Temos uma ideia'],
    ['Oi!\n\n{cidade}\n\nAté mais', ['cidade'], 'Oi!\n\nAté mais'],
    ['Oi!\nEm {cidade}, como vai?', ['cidade'], 'Oi!\nComo vai?']
  ] as const)('sem o dado, %j (%j) não deixa sobra', (text, missing, expected) => {
    expect(fillMessage(text, without(...missing))).toBe(expected);
  });

  test('o texto da pessoa, sem dado faltando, fica exatamente como foi escrito', () => {
    const text = 'Oi :) 👋🏽  dois  espaços ,  {preço} { empresa } {{chaves}} $& {cidade}\n\n\n  fim';
    expect(fillMessage(text, all)).toBe('Oi :) 👋🏽  dois  espaços ,  {preço} { empresa } {{chaves}} $& Niterói\n\n\n  fim');
    expect(fillMessage('Oi :) em {cidade} tudo ?', without('cidade'))).toBe('Oi :) tudo ?');
  });

  test('nomes estranhos entram como são, sem virar campo nem quebrar a linha', () => {
    expect(fillMessage('Olá, {empresa}!', { ...all, empresa: '  Bar {cidade} $1 $&\n do Zé 🍻 ' })).toBe('Olá, Bar {cidade} $1 $& do Zé 🍻!');
  });

  test('um campo só com espaços conta como ausente', () => {
    expect(fillMessage('Trabalho em {cidade}.', { ...all, cidade: ' \n ' })).toBe('Trabalho.');
  });
});

describe('modelos iniciais', () => {
  const keys = Object.keys(all) as (keyof typeof all)[];
  const combinations = keys.reduce<(keyof typeof all)[][]>((sets, key) => [...sets, ...sets.map((set) => [...set, key])], [[]]);

  test.each(starterTemplates.map(({ title, body }) => [title, body]))('%s não deixa sobra com qualquer dado faltando', (_title, body) => {
    for (const missing of combinations) {
      const text = fillMessage(body, without(...missing));
      expect(text, missing.join()).not.toMatch(/[{}]| {2}| [,.?!:]|[,:] ?[.?!]|[.?!] ?[,.]|^[,.:;]|\b(de|da|do|em|sobre)[.?!,]/);
      expect(text, missing.join()).not.toMatch(/\bda\?|sobre\?|Aqui é[.,]/);
    }
  });
});

describe('cidade do endereço', () => {
  test.each([
    ['R. da Conceição, 10 - Centro, Niterói - RJ, 24020-000, Brasil', 'Niterói'],
    ['Rua A, 10, Icaraí, Niterói, RJ', 'Niterói'],
    ['Rua A, 10, Centro, Juiz de Fora, Minas Gerais, 36000-000', 'Juiz de Fora'],
    ['Rua A, 10, Moema, São Paulo, São Paulo, 04000-000', 'São Paulo'],
    ['Rua das Flores, 100, Centro, Campinas', 'Campinas'],
    ['Rua das Flores, 100, Centro', ''],
    ['Rua A, 10, Moema, São Paulo', ''],
    ['Rua A, 10, RJ', ''],
    ['', ''],
    [null, '']
  ])('%j', (address, city) => {
    expect(cityFromAddress(address, ['Campinas - SP'])).toBe(city);
  });
});

describe('nicho', () => {
  test('vem da categoria, em minúsculas, e some quando não dá para ler', () => {
    expect(nicheForMessage('barber')).toBe('barbearia');
    expect(nicheForMessage('Oficina mecânica')).toBe('oficina mecânica');
    expect(nicheForMessage('some_raw_tag')).toBe('');
    expect(nicheForMessage(null)).toBe('');
  });

  test('compara sem maiúsculas, acentos e plural simples', () => {
    for (const [one, other] of [['Clínicas Odontológicas', 'clinica odontologica'], ['Bares', 'bar'], ['Salões de beleza', 'salão de beleza'], ['Restaurantes', 'restaurant'], ['Hotéis', 'hotel'], ['Barber', 'Barbearia']]) {
      expect(sameNiche(one, other), `${one} x ${other}`).toBe(true);
    }
    expect(sameNiche('Barbearia', 'Bar')).toBe(false);
    expect(sameNiche('', 'Bar')).toBe(false);
  });

  test('a empresa vê as mensagens do nicho dela primeiro e depois as gerais', () => {
    const list = [{ id: 'geral', niche: '' }, { id: 'bar', niche: 'Bares' }, { id: 'academia', niche: 'Academia' }];
    expect(templatesForNiche(list, 'bar').map(({ id }) => id)).toEqual(['bar', 'geral']);
    expect(templatesForNiche(list, null).map(({ id }) => id)).toEqual(['geral']);
  });
});
