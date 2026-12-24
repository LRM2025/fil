/* Settings › Usage: what a person's runs cost at their providers, by day,
   kind and model, as Fil worked it out from their public prices. */

const DAYS = [7, 30, 90];
const known = (tz) => {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: tz }).resolvedOptions()
      .timeZone;
  } catch {
    return 'UTC';
  }
};

/** What the person with id `user` spent in the last `days` days (7, 30 or
    90) in time zone `tz`:
    [{ day: '2027-01-05', kind, model, runs, cents }]. */
export async function usageOf(admin, user, { days, tz } = {}) {
  const span = DAYS.includes(days) ? days : 30;
  // (A day more than asked: the zone's midnight isn't the server's.)
  const since = new Date(Date.now() - (span + 1) * 86400000).toISOString();
  const { data, error } = await admin.rpc('spending', {
    u: user,
    since,
    zone: known(String(tz || 'UTC')),
  });
  if (error) throw error;
  const first = new Date(Date.now() - (span - 1) * 86400000).toLocaleDateString(
    'en-CA',
    { timeZone: known(String(tz || 'UTC')) },
  );
  return data
    .filter((r) => String(r.day) >= first)
    .map((r) => ({
      day: String(r.day).slice(0, 10),
      kind: r.kind,
      model:
        r.kind === 'helper' && r.model && !r.model.includes('/')
          ? `anthropic/${r.model}`
          : r.model,
      runs: Number(r.runs),
      cents: Number(r.cents),
    }));
}
