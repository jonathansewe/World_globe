// Case studies are local snapshots. Load them only when the visitor asks.
export function validateTopics(rows) {
  if (!Array.isArray(rows) || !rows.length) throw Error('Missing atlas topics');
  const ids = new Set();
  for (const row of rows) {
    const text = ['id', 'theme', 'title', 'text', 'credit', 'url'];
    if (text.some((key) => typeof row?.[key] !== 'string' || !row[key].trim()) ||
        !/^[a-z-]+$/.test(row.id) || ids.has(row.id) ||
        !Number.isInteger(row.start) || !Number.isInteger(row.end) || row.start > row.end ||
        !Number.isFinite(row.lat) || Math.abs(row.lat) > 90 || !Number.isFinite(row.lng) || Math.abs(row.lng) > 180 ||
        [row.url, row.location].filter(Boolean).some((url) => !URL.canParse(url) || new URL(url).protocol !== 'https:')) {
      throw Error('Invalid or duplicate atlas topic ' + row?.id);
    }
    ids.add(row.id);
  }
  return rows;
}

export function topicLoader(read) {
  let request;
  return () => request ??= read('data/topics.json').then((data) => validateTopics(data.topics))
    .catch((error) => { request = null; throw error; });
}

export function setupTopics({ globe, read, navigate, changeYear, year, refreshLegend }) {
  const byId = (id) => document.getElementById(id);
  const select = byId('topic');
  const note = byId('topic-status');
  const load = topicLoader(read);
  let active = null;
  let sequence = 0;
  globe.pointColor(() => '#67fff2').pointAltitude(0.025).pointRadius(1.25).pointsTransitionDuration(0);

  function sync() {
    const shown = active && year() >= active.start && year() <= active.end;
    globe.pointsData(shown ? [active] : []);
    byId('topic-card').hidden = !active;
    note.textContent = !active ? '' : shown ? 'Cyan dot · approximate reference point' : 'No data for the selected year.';
    refreshLegend();
  }
  async function jump() {
    const row = active;
    if (!row) return;
    await changeYear(row.start);
    if (active !== row || year() !== row.start) return;
    navigate({ lat: row.lat, lng: row.lng, altitude: 1.25 });
    if (innerWidth <= 600) byId('layers').open = false;
  }
  function credit(label, url) {
    const link = document.createElement('a');
    link.textContent = label + ' ↗';
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  }
  async function choose(id, move = true) {
    const ticket = ++sequence;
    active = null;
    sync();
    select.value = id;
    if (!id) return;
    note.textContent = 'Loading case study…';
    try {
      const rows = await load();
      if (ticket !== sequence) return;
      active = rows.find((r) => r.id === id);
      if (!active) throw Error('Unknown topic');
      const r = active;
      byId('topic-title').textContent = r.title;
      byId('topic-story').textContent = r.text;
      const links = byId('topic-source');
      links.replaceChildren(credit(r.credit, r.url));
      if (r.location) links.append(' · ', credit('Location', r.location));
      byId('topic-jump').textContent = 'Show ' + r.start + (r.start === r.end ? '' : '–' + r.end);
      sync();
      if (move) await jump();
    } catch {
      if (ticket !== sequence) return;
      active = null;
      select.value = '';
      sync();
      note.textContent = 'Case study unavailable. The map still works. Select again to retry.';
    }
  }
  select.onchange = () => choose(select.value);
  byId('topic-jump').onclick = jump;
  return { sync, choose, id: () => active?.id };
}
