// GDELT snapshots are per outlet country. Older files only have a run start.
const SIX_HOURS = 6 * 60 * 60 * 1000;
export function newsStatus(index, key, file, now = Date.now()) {
  const failure = Boolean(index.failed?.[key]);
  const attempt = index.attempts?.[key];
  const checked = file?.checkedAt ?? file?.fetched;
  const date = Date.parse(checked);
  const stale = !Number.isFinite(date) || now - date > SIX_HOURS || date > now;
  const stamp = (iso) => Number.isFinite(Date.parse(iso)) ? new Date(iso).toISOString().slice(0, 19).replace('T', ' ') + ' UTC' : 'unknown';
  const when = file ? (file.checkedAt ? 'Checked ' : 'Collection run began ') + stamp(checked) : '';
  if (failure) {
    const failed = 'Collection failed' + (attempt ? ' at ' + stamp(attempt) : ' in the last reported attempt') + '.';
    return { when, warning: failed + (file ? ' Showing the previous snapshot.' : ' No saved file.') };
  }
  if (!file) return { when, warning: "Headlines haven't been collected yet. Check back later." };
  if (stale) return { when, warning: 'Older snapshot. Current headlines are unavailable.' };
  return { when, warning: '' };
}
