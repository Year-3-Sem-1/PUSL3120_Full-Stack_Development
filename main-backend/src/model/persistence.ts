export class DataRuleError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = 'DataRuleError';
    this.code = code;
  }
}

export function requireRule(condition: unknown, code: string): asserts condition {
  if (!condition) throw new DataRuleError(code);
}

// Creating a formatter is slow, so keep one for each time zone.
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string) {
  const existing = formatters.get(timeZone);
  if (existing) return existing;

  const created = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  formatters.set(timeZone, created);
  return created;
}

export function localTime(date: Date, timeZone: string) {
  const formatter = formatterFor(timeZone);
  const parts = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday),
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  };
}
