const dateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

export function cairoDateKey(date: Date) {
  const parts = Object.fromEntries(dateFormatter.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function validReportDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

/** Earliest instant on a Cairo calendar date, including DST transition days. */
export function cairoDayStart(value: string) {
  if (!validReportDate(value)) throw new Error('Invalid report date.');
  const midnight = Date.parse(`${value}T00:00:00Z`);
  let low = midnight - 36 * 60 * 60 * 1000;
  let high = midnight + 36 * 60 * 60 * 1000;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (cairoDateKey(new Date(middle)) < value) low = middle + 1;
    else high = middle;
  }
  return new Date(low);
}

export function nextReportDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** Excel has no timezone: store the Cairo wall-clock fields as a typed Excel date. */
export function excelCairoDate(date: Date | string) {
  const original = new Date(date);
  const parts = Object.fromEntries(timeFormatter.formatToParts(original).map(part => [part.type, part.value]));
  return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second), original.getUTCMilliseconds()));
}
