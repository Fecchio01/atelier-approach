import { describe, expect, test } from 'vitest';

import { csv, date, money, phone } from '../../lib/export/csv';

/** A small reader of the dialect Excel pt-BR reads: ";" separated, quoted with "". */
function read(text: string) {
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  const body = text.replace(/^\uFEFF/, '');
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (body[index + 1] === '"') { cell += '"'; index += 1; } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ';') { rows.at(-1)!.push(cell); cell = ''; }
    else if (char === '\r' && body[index + 1] === '\n') { rows.at(-1)!.push(cell); cell = ''; rows.push([]); index += 1; }
    else cell += char;
  }
  return rows.slice(0, -1);
}
const one = (value: Parameters<typeof csv>[0][number][number]) => read(csv([[value]]))[0][0];

describe('the file', () => {
  test('starts with the UTF-8 mark, separates with ";" and ends lines with CRLF', () => {
    expect(csv([['Ação', 'Preço'], ['Ótica', 'à vista']])).toBe('\uFEFFAção;Preço\r\nÓtica;à vista\r\n');
  });

  test('keeps separators, quotes and line breaks inside their cell', () => {
    const value = 'Casa "Nova"; filial\nsegundo andar';
    expect(read(csv([[value, 'fim']]))).toEqual([[value, 'fim']]);
  });
});

describe('values', () => {
  test('writes money with a decimal comma and no symbol', () => {
    expect(one(money(1234567.8))).toBe('1234567,80');
    expect(one(money('350'))).toBe('350,00');
    expect(one(money(-12.5))).toBe('-12,50');
    expect(one(money(null))).toBe('');
  });

  test('writes plain numbers with a decimal comma, negative ones untouched', () => {
    expect(one(3)).toBe('3');
    expect(one(-2.5)).toBe('-2,5');
    expect(one(0)).toBe('0');
    expect(one(null)).toBe('');
  });

  test('writes dates as dd/mm/aaaa on the clock of Brasília', () => {
    expect(one(date(new Date('2026-12-31T02:30:00Z')))).toBe('30/12/2026');
    expect(one(date('2027-01-05T12:00:00Z'))).toBe('05/01/2027');
    expect(one(date(null))).toBe('');
  });
});

describe('text that a spreadsheet would run', () => {
  test.each(['=1+1', '+1+1', '-1+1', '@SUM(A1)', '\t=1', '\r=1', '\n=1', '   =HYPERLINK("x")', ' \t@cmd', '＝1+1'])('%j is kept as text', (value) => {
    expect(one(value)).toBe(`'${value}`);
  });

  test.each(['Padaria = Pão', 'e-mail@loja.com', 'Rua A, 10 - Centro', 'CEP 01001-000', '01001-000'])('%j is left alone', (value) => {
    expect(one(value)).toBe(value);
  });
});

describe('phones', () => {
  test('keeps the country code readable without starting like a formula', () => {
    expect(one(phone('+55 21 98000-1011'))).toBe('(+55) 21 98000-1011');
    expect(one(phone('+5521980001011'))).toBe('(+55) 21 98000-1011');
  });

  test('never leaves bare digits, which would lose the zero or turn into 5,52E+12', () => {
    expect(one(phone('02133334444'))).toBe('(021) 3333-4444');
    expect(one(phone('21980001011'))).toBe('(21) 98000-1011');
    expect(one(phone('5521980001011'))).toBe('(+55) 21 98000-1011');
    expect(one(phone('08007771234'))).toBe('0800 777 1234');
    expect(one(phone('123456'))).toBe('1234 56');
  });

  test('leaves a phone already written as one, and guards what is not a phone', () => {
    expect(one(phone('(21) 98000-1011'))).toBe('(21) 98000-1011');
    expect(one(phone('=cmd|calc'))).toBe("'=cmd|calc");
    expect(one(phone('-1+2'))).toBe("'-1+2");
    expect(one(phone(null))).toBe('');
  });
});
