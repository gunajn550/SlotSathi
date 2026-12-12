export function localDateKey(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

export function isValidDateKey(dateKey: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const date = new Date(`${dateKey}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === dateKey;
}

export function parseDateInput(value: string) {
  const input = value.trim();
  if (isValidDateKey(input)) return input;
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(input);
  if (!match) return null;
  const dateKey = `${match[3]}-${match[2]}-${match[1]}`;
  return isValidDateKey(dateKey) ? dateKey : null;
}

export function formatDateKeyIndia(dateKey: string) {
  if (!isValidDateKey(dateKey)) return dateKey;
  const [year, month, day] = dateKey.split('-');
  return `${day}-${month}-${year}`;
}

function zonedMidnight(dateKey: string, timeZone: string) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const targetUtc = Date.UTC(year, month - 1, day);
  let guess = targetUtc;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(guess));
    const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value ?? 0);
    const representedUtc = Date.UTC(value('year'), value('month') - 1, value('day'), value('hour'), value('minute'), value('second'));
    guess += targetUtc - representedUtc;
  }
  return new Date(guess);
}

export function localDayBounds(date: Date, timeZone: string) {
  const todayKey = localDateKey(date, timeZone);
  const nextDate = new Date(`${todayKey}T12:00:00Z`);
  nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  const nextKey = nextDate.toISOString().slice(0, 10);
  return {
    start: zonedMidnight(todayKey, timeZone).toISOString(),
    end: zonedMidnight(nextKey, timeZone).toISOString(),
  };
}

export function zonedLocalDateTimeToIso(dateKey: string, time: string, timeZone: string) {
  if (!isValidDateKey(dateKey) || !/^\d{2}:\d{2}$/.test(time)) {
    throw new Error('Enter a valid local date and time.');
  }
  const [year, month, day] = dateKey.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  if (![year, month, day, hour, minute].every(Number.isFinite) || hour > 23 || minute > 59) {
    throw new Error('Enter a valid local date and time.');
  }
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, 0, 0);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error('Enter a valid local date and time.');
  }
  const targetUtc = date.getTime();
  let guess = targetUtc;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(guess));
    const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value ?? 0);
    const representedUtc = Date.UTC(
      value('year'),
      value('month') - 1,
      value('day'),
      value('hour'),
      value('minute'),
    );
    guess += targetUtc - representedUtc;
  }
  const resolvedParts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(guess));
  const resolved = (type: Intl.DateTimeFormatPartTypes) => Number(resolvedParts.find((part) => part.type === type)?.value ?? 0);
  if (
    resolved('year') !== year ||
    resolved('month') !== month ||
    resolved('day') !== day ||
    resolved('hour') !== hour ||
    resolved('minute') !== minute
  ) {
    throw new Error('That local time is invalid because of a time-zone clock change.');
  }
  return new Date(guess).toISOString();
}

export function formatBusinessDate(value: Date | string, timeZone: string, options?: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...options,
  }).format(new Date(value));
}

export function formatBusinessTime(value: Date | string, timeZone: string) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}
