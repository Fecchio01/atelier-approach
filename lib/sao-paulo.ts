// Calendar arithmetic in the team's time zone. A "day" is kept as midnight UTC of that
// calendar date, so adding days never crosses a clock change.
const timeZone = 'America/Sao_Paulo';

const parts = (instant: Date) => {
  const values = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23' }).formatToParts(instant);
  return (key: string) => Number(values.find((part) => part.type === key)?.value);
};

/** The São Paulo calendar date of an instant. */
export function saoPauloDay(instant: Date) {
  const get = parts(instant);
  return new Date(Date.UTC(get('year'), get('month') - 1, get('day')));
}

export function addDays(day: Date, amount: number) {
  return new Date(day.valueOf() + amount * 86_400_000);
}

/** Weekends do not count. */
export function addBusinessDays(day: Date, amount: number) {
  let date = day;
  for (let remaining = amount; remaining > 0;) {
    date = addDays(date, 1);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) remaining -= 1;
  }
  return date;
}

/** The instant at which São Paulo clocks show that hour on that day. */
export function saoPauloTime(day: Date, hour: number, minute = 0) {
  const target = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour);
  const get = parts(new Date(target));
  const observed = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'));
  return new Date(2 * target - observed + minute * 60_000);
}
