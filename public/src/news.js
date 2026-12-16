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

// The collector converts seendate to UTC before applying the same rule as the
// panel. Older saved arrays can contain HTTP links. Never upgrade them by guess.
export function isUsableArticle(a) {
  if (typeof a?.title !== 'string' || !a.title.trim() ||
      typeof a.domain !== 'string' || !a.domain.trim() ||
      (a.lang != null && typeof a.lang !== 'string') ||
      typeof a.seen !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(a.seen) ||
      !Number.isFinite(Date.parse(a.seen))) return false;
  const iso = a.seen.includes('.') ? a.seen : a.seen.replace('Z', '.000Z');
  if (new Date(a.seen).toISOString() !== iso) return false;
  if (typeof a.url !== 'string' || !/^https:\/\/[^/]/i.test(a.url) || /[\s\\\u0000-\u001f]/u.test(a.url)) return false;
  try {
    const url = new URL(a.url);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function usableArticles(articles) {
  return Array.isArray(articles) ? articles.filter(isUsableArticle) : [];
}
