// Case studies are local snapshots. Load them only when the visitor asks.
function validMeasurements(row) {
  if (!('observations' in row)) return !('unit' in row || 'dates' in row);
  const { observations, dates, unit } = row;
  const pointSample = unit === 'm';
  if (!observations || typeof observations !== 'object' || Array.isArray(observations) ||
      (!pointSample && unit !== 'million km²') || pointSample !== Boolean(dates)) return false;
  const years = Object.keys(observations);
  if (!years.length || (dates && Object.keys(dates).length !== years.length)) return false;
  return years.every((y) => {
    if (!/^\d{4}$/.test(y) || Number(y) < row.start || Number(y) > row.end ||
        !Number.isFinite(observations[y]) || observations[y] < 0) return false;
    if (!pointSample) return true;
    const d = dates[y];
    return typeof d === 'string' && d.startsWith(y + '-') && Number.isFinite(Date.parse(d)) &&
      new Date(d).toISOString().slice(0, 10) === d;
  });
}

export function observationLabel(row, year) {
  const value = row?.observations?.[year];
  if (value === undefined) return '';
  const date = row.dates?.[year];
  const label = date ? new Date(date).toLocaleDateString('en-GB',
    { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }) : year + ' maximum';
  return label + ' · ' + value.toFixed(date ? 2 : 1) + ' ' + row.unit;
}

function validCoverage(row) {
  if (row.age) return typeof row.age === 'string' && Boolean(row.age.trim()) &&
    ['start', 'end', 'lat', 'lng', 'observations', 'unit', 'dates'].every((field) => !(field in row));
  return Number.isInteger(row.start) && Number.isInteger(row.end) && row.start <= row.end &&
    Number.isFinite(row.lat) && Math.abs(row.lat) <= 90 && Number.isFinite(row.lng) && Math.abs(row.lng) <= 180 &&
    (!('ne' in row) || (Number.isSafeInteger(row.ne) && row.ne > 0 && Boolean(row.location))) &&
    validMeasurements(row);
}

export function validateTopics(rows) {
  if (!Array.isArray(rows) || !rows.length) throw Error('Missing atlas topics');
  const ids = new Set();
  for (const row of rows) {
    const text = ['id', 'theme', 'title', 'text', 'credit', 'url'];
    if (text.some((key) => typeof row?.[key] !== 'string' || !row[key].trim()) ||
        !/^[a-z-]+$/.test(row.id) || ids.has(row.id) ||
        !validCoverage(row) ||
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

export function setupTopics({ globe, read, navigate, changeYear, year, refreshLegend, changed }) {
  const byId = (id) => document.getElementById(id);
  const select = byId('topic');
  const note = byId('topic-status');
  const load = topicLoader(read);
  let active = null;
  let sequence = 0;
  globe.pointColor(() => '#67fff2').pointAltitude(0.025).pointRadius(1.25).pointsTransitionDuration(0);

  function sync() {
    if (active?.age) return;
    const measurement = byId('measurement');
    measurement.textContent = observationLabel(active, year());
    measurement.hidden = !measurement.textContent;
    const shown = active && (!active.observations || !measurement.hidden) && year() >= active.start && year() <= active.end;
    globe.pointsData(shown ? [active] : []);
    byId('topic-card').hidden = !active;
    note.textContent = !active ? '' : shown ? 'Cyan dot · approximate reference point' : 'No data for the selected year.';
    refreshLegend();
  }
  async function jump() {
    const row = active;
    const ticket = sequence;
    if (!row || row.age) return;
    await changeYear(row.start);
    if (ticket !== sequence || year() !== row.start) return;
    navigate({ lat: row.lat, lng: row.lng, altitude: 1.25 });
    if (innerWidth <= 600) { byId('layers').open = false; byId('layers').querySelector('summary').focus(); }
  }
  function credit(label, url) {
    const link = document.createElement('a');
    link.textContent = label + ' ↗';
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  }
  const deep = byId('deep-time');
  function showEra(row) {
    const other = row.id === 'ice' ? 'drift' : 'ice';
    byId('deep-age').textContent = row.age;
    byId('deep-title').textContent = row.title;
    byId('deep-text').textContent = row.text;
    byId('deep-source').replaceChildren(credit(row.credit, row.url));
    byId('deep-next').textContent = other === 'ice' ? 'Visit the ice age' : 'Visit Pangea';
    byId('deep-next').onclick = () => choose(other);
    if (!deep.open) deep.showModal();
  }
  deep.onclose = () => {
    // A programmatic close can dispatch after another selection has opened.
    if (!deep.open && active?.age) choose('');
  };

  function reset(id = '') {
    ++sequence;
    active = null;
    select.value = id;
    if (!id && deep.open) deep.close();
    sync();
  }

  async function choose(id, move = true) {
    reset(id);
    const ticket = sequence;
    if (!id) { changed(); return; }
    note.textContent = 'Loading case study…';
    try {
      const rows = await load();
      if (ticket !== sequence) return;
      active = rows.find((r) => r.id === id);
      if (!active) throw Error('Unknown topic');
      const r = active;
      if (r.age) { showEra(r); changed(); return; }
      if (deep.open) deep.close();
      byId('topic-title').textContent = r.title;
      byId('topic-story').textContent = r.text;
      const links = byId('topic-source');
      links.replaceChildren(credit(r.credit, r.url));
      if (r.location) links.append(' · ', credit(r.place ? r.place + ' location' : 'Location', r.location));
      byId('topic-jump').textContent = 'Show ' + r.start + (r.start === r.end ? '' : '–' + r.end);
      sync();
      if (move) await jump();
      else if (globe.pointsData().length) navigate({ lat: r.lat, lng: r.lng, altitude: 1.25 });
      if (ticket === sequence) changed();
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
  return { sync, choose, clear: () => reset(), id: () => active?.id };
}
