const [usedInput, quotaInput, resetDate, ...dailyInputs] = process.argv.slice(2);
const usedGb = Number(usedInput);
const quotaGb = Number(quotaInput);
const dailyMb = dailyInputs.map(Number);
const reset = Date.parse(`${resetDate}T00:00:00Z`);

if (!Number.isFinite(usedGb) || usedGb < 0 || !(quotaGb > 0) || !Number.isFinite(quotaGb) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(resetDate ?? '') || !Number.isFinite(reset) ||
    new Date(reset).toISOString().slice(0, 10) !== resetDate || dailyMb.some(value => !Number.isFinite(value) || value < 0)) {
  console.error('Usage: node scripts/check-egress-budget.mjs <used GB> <quota GB> <Cairo reset date YYYY-MM-DD> [daily MB ...]');
  process.exit(1);
}

const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', dateStyle: 'short' }).format(new Date());
const days = Math.max(0, Math.round((reset - Date.parse(`${cairoDay}T00:00:00Z`)) / 86_400_000));
const remainingMb = Math.max(0, (quotaGb - usedGb) * 1_000);
const percent = 100 * usedGb / quotaGb;
const thresholds = [[95, 'Immediate investigation'], [90, 'Critical warning'], [80, 'High usage warning'], [70, 'Early warning']];
const status = thresholds.find(([percentThreshold]) => percent >= percentThreshold)?.[1] ?? 'Below warning threshold';
console.log(`${status}. ${percent.toFixed(1)}% used. ${remainingMb.toFixed(0)} MB available until ${resetDate}.`);
if (days) console.log(`Remaining budget averages ${(remainingMb / days).toFixed(1)} MB/day across ${days} calendar days.`);
if (days) {
  for (const rate of [35, 45]) {
    const balance = remainingMb - rate * days;
    console.log(`Scenario at ${rate} MB/day leaves ${balance.toFixed(1)} MB at reset (negative means a shortfall).`);
  }
}
if (dailyMb.length) {
  const latest = dailyMb.at(-1);
  if (latest > 45) console.log('Daily warning. The latest completed day used ' + latest.toFixed(1) + ' MB above the 45 MB target ceiling.');
  else if (latest > 35) console.log('The latest completed day used ' + latest.toFixed(1) + ' MB against a 35 MB target.');
  const average = dailyMb.reduce((sum, day) => sum + day, 0) / dailyMb.length;
  console.log(`${average.toFixed(1)} MB/day average across ${dailyMb.length} supplied daily totals.`);
  if (average > 0) {
    const hours = 24 * remainingMb / average;
    const projected = new Date(Date.now() + hours * 3_600_000);
    const format = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' });
    console.log(hours >= days * 24
      ? 'The supplied average fits the remaining calendar-day budget. Actual traffic may differ.'
      : `At the supplied average, the current quota would run out around ${format.format(projected)} Cairo time if it did not reset.`);
  }
  console.log(`At that pace: ${(average * 30 / 1000).toFixed(2)} GB per 30 days and ${(usedGb + average * days / 1000).toFixed(2)} GB by this reset.`);
}
