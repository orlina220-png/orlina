// Date-only arithmetic stays in UTC; today is supplied using the Cairo calendar.
export function calendarDate(value: string) { return new Date(value + 'T12:00:00Z'); }
export function addCalendarDays(value: string, days: number) {
  const date = calendarDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function addCalendarMonths(value: string, months: number) {
  const date = calendarDate(value);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString().slice(0, 10);
}
export function calendarMonthDays(month: string) {
  const first = month + '-01';
  const offset = (calendarDate(first).getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => addCalendarDays(first, index - offset));
}
export function clampCalendarDate(value: string, min?: string, max?: string) {
  return min && value < min ? min : max && value > max ? max : value;
}
