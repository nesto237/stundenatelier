// Liest Lehrer-Wochenstundenpläne aus PDFs (eine Seite = eine Woche).
// Funktioniert im Browser und in Node: pdf.js wird von außen übergeben.

const DAY_NAMES = [
  ['montag', 'mo'], ['dienstag', 'di'], ['mittwoch', 'mi'], ['donnerstag', 'do'], ['freitag', 'fr'],
];
const TIME_RANGE = /(\d{1,2})[:.](\d{2})\s*(?:Uhr)?\s*[–—-]\s*(\d{1,2})[:.](\d{2})/;
const DATE_RANGE = /(\d{1,2})\.(\d{1,2})\.(\d{4})\s*[–—-]\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/;

const KINDS = [
  ['cancelled', /^(ENTF(Ä|AE|A)LLT|AUSFALL)\b|f(ä|a)llt aus/i],
  ['substitution', /^(VERTRETUNG|VERTR\.)|\bVertretung f(ü|ue)r\b/i],
  ['roomchange', /^RAUM(Ä|AE|A)NDERUNG/i],
  ['exam', /^(KLAUSUR|KLASSENARBEIT|TEST)\b/i],
  ['trip', /^(AUSFLUG|WANDERTAG|EXKURSION|KLASSENFAHRT)\b/i],
  ['event', /^(TERMIN|KONFERENZ)\b/i],
];
const SUBJECT_KINDS = [
  ['event', /konferenz|sprechtag|dienstbesprechung|sprechstunde|zeugniskonferenz/i],
  ['trip', /ausflug|wandertag|exkursion|klassenfahrt/i],
  ['duty', /aufsicht/i],
];

const pad = (n) => String(n).padStart(2, '0');
const hhmm = (h, m) => `${pad(+h)}:${pad(+m)}`;
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function isoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const y = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return { week: Math.ceil(((d - y) / 86400000 + 1) / 7), year: d.getUTCFullYear() };
}

function mondayOfIsoWeek(week, year) {
  const jan4 = new Date(year, 0, 4, 12);
  const mon = new Date(jan4);
  mon.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7) + (week - 1) * 7);
  return mon;
}

function dayIndex(str) {
  const s = str.toLowerCase().replace(/[.:,]/g, '').trim();
  return DAY_NAMES.findIndex(([long, short]) => s === long || s === short);
}

function groupLines(items, tol = 2.2) {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  for (const it of sorted) {
    const line = lines.find((l) => Math.abs(l.y - it.y) <= tol);
    if (line) line.items.push(it);
    else lines.push({ y: it.y, items: [it] });
  }
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x);
    l.text = l.items.map((i) => i.s).join(' ').replace(/\s+/g, ' ').replace(/\s+·\s+·\s+/g, ' · ').trim();
    l.size = Math.max(...l.items.map((i) => i.size));
    l.x = l.items[0].x;
  }
  return lines.sort((a, b) => a.y - b.y);
}

const ROOM_HINT = /^(R\.?\s?\d|Raum|Ph\s?\d|Ch\s?\d|Bio\s?\d|Inf\s?\d|Ku\s?\d|Mu\s?\d|[A-Z]\.\d|[A-Z]\d{2,}|Aula|Mensa|Bücherei|Bibliothek|Sporthalle|Turnhalle|Lehrerzimmer|Treffpunkt|Hof|Großer Hof|Kleiner Hof)/i;

function splitInfo(text) {
  const parts = text.split(/\s+·\s+|\s+\|\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) return { className: parts[0], room: parts.slice(1).join(' · ') };
  if (parts.length === 1) return ROOM_HINT.test(parts[0]) ? { className: '', room: parts[0] } : { className: parts[0], room: '' };
  return { className: '', room: '' };
}

function classify(subject, note) {
  for (const [kind, re] of KINDS) if (re.test(note)) return kind;
  for (const [kind, re] of SUBJECT_KINDS) if (re.test(subject)) return kind;
  return 'lesson';
}

function cleanNote(note, kind) {
  if (!note) return '';
  const stripped = note.replace(/^(ENTF(Ä|AE|A)LLT|AUSFALL|VERTRETUNG|VERTR\.|RAUM(Ä|AE|A)NDERUNG|KLAUSUR|KLASSENARBEIT|TEST|AUSFLUG|WANDERTAG|EXKURSION|KLASSENFAHRT|TERMIN|KONFERENZ)\s*[:–-]?\s*/i, '').trim();
  if (kind === 'substitution' && /^f(ü|ue)r\b/i.test(stripped)) return `Vertretung ${stripped}`;
  if (kind === 'exam' && stripped && !/^klausur/i.test(stripped)) return `Klausur: ${stripped}`;
  return stripped ? stripped[0].toUpperCase() + stripped.slice(1) : '';
}

function parsePage(raw, pageHeight) {
  const items = raw
    .filter((it) => it.str && it.str.trim())
    .map((it) => ({ s: it.str.trim(), x: it.transform[4], y: pageHeight - it.transform[5], size: Math.hypot(it.transform[0], it.transform[1]) }));
  if (!items.length) throw new Error('Die PDF enthält keinen lesbaren Text (eingescannt?).');

  // 1) Kopfzeile mit Wochentagen finden
  const dayItems = items.map((it) => ({ ...it, d: dayIndex(it.s) })).filter((it) => it.d >= 0);
  let header = null;
  for (const cand of dayItems) {
    const row = dayItems.filter((o) => Math.abs(o.y - cand.y) < 3);
    const distinct = new Set(row.map((o) => o.d));
    if (distinct.size >= 4 && (!header || distinct.size > header.size)) header = { y: cand.y, row, size: distinct.size };
  }
  if (!header) throw new Error('Kein Wochenraster gefunden: Die Spalten Montag bis Freitag fehlen.');
  const dayX = Array(5).fill(null);
  for (const it of header.row) if (dayX[it.d] === null || it.x < dayX[it.d]) dayX[it.d] = it.x;
  const known = dayX.map((x, i) => [i, x]).filter(([, x]) => x !== null);
  const step = (known.at(-1)[1] - known[0][1]) / Math.max(1, known.at(-1)[0] - known[0][0]);
  for (let i = 0; i < 5; i++) if (dayX[i] === null) dayX[i] = known[0][1] + (i - known[0][0]) * step;
  const gridLeft = dayX[0] - 4;
  const headerDates = header.row.length ? items.filter((it) => Math.abs(it.y - header.y) < 3 && /^\d{1,2}\.\d{1,2}\.?$/.test(it.s)) : [];

  // 2) Zeilen (Stunden + Pausen) aus der linken Spalte
  const below = items.filter((it) => it.y > header.y + 4);
  const stopper = below.find((it) => /^(Hinweise|Bemerkungen|Legende|Mitteilungen)/i.test(it.s));
  const labels = below.filter((it) => it.x < gridLeft && (!stopper || it.y < stopper.y - 2));
  const anchors = [];
  for (const it of labels) {
    const lesson = it.s.match(/^(\d{1,2})\.?(\s*Std\.?)?$/);
    const brk = it.s.match(/^((?:große|kleine|erste|zweite|\d\.)\s+)?(pause|hofpause|mittagspause|mittag|frühstückspause|frühstück|frühaufsicht|spätaufsicht)/i);
    if (!lesson && !brk) continue;
    const near = labels.filter((o) => o.y >= it.y - 2 && o.y <= it.y + 16).map((o) => o.s).join(' ');
    const t = (it.s + ' ' + near).match(TIME_RANGE);
    anchors.push({
      y: it.y, kind: lesson ? 'lesson' : 'break', n: lesson ? +lesson[1] : null,
      label: lesson ? `${+lesson[1]}.` : brk[0][0].toUpperCase() + brk[0].slice(1).toLowerCase().replace(/^(\S+\s)(\S)/, (m, a, b) => a + b.toUpperCase()),
      start: t ? hhmm(t[1], t[2]) : '', end: t ? hhmm(t[3], t[4]) : '',
    });
  }
  anchors.sort((a, b) => a.y - b.y);
  if (!anchors.some((a) => a.kind === 'lesson')) throw new Error('Keine Unterrichtsstunden gefunden (Spalte mit 1., 2., 3. … fehlt).');
  const gaps = anchors.slice(1).map((a, i) => a.y - anchors[i].y).sort((a, b) => a - b);
  const typical = gaps[Math.floor(gaps.length / 2)] || 30;
  const bottom = stopper ? stopper.y - 2 : anchors.at(-1).y + typical * 1.4;

  // 3) Zellen füllen
  const cells = new Map();
  for (const it of below) {
    if (it.x < gridLeft || it.y >= bottom) continue;
    let r = -1;
    for (let i = 0; i < anchors.length; i++) if (anchors[i].y <= it.y + 3) r = i;
    if (r < 0) continue;
    let d = 0;
    for (let i = 0; i < 5; i++) if (dayX[i] <= it.x + 4) d = i;
    const key = `${d}:${r}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(it);
  }
  const entries = [];
  for (const [key, list] of cells) {
    const [day, row] = key.split(':').map(Number);
    const a = anchors[row];
    const lines = groupLines(list).map((l) => l.text);
    let subject, info = { className: '', room: '' }, note = '';
    if (a.kind === 'break') {
      const [title, ...rest] = lines.join(' · ').split(/\s+·\s+/);
      subject = title;
      info = { className: '', room: rest.map((r) => r.replace(TIME_RANGE, '').replace(/\bUhr\b/, '').trim()).filter(Boolean).join(' · ') };
    } else {
      subject = lines[0];
      const second = lines[1] || '';
      const secondIsNote = KINDS.some(([, re]) => re.test(second));
      if (second && !secondIsNote) { info = splitInfo(second); note = lines.slice(2).join(' '); }
      else note = lines.slice(1).join(' ');
    }
    const kind = a.kind === 'break' ? 'duty' : classify(subject, note);
    entries.push({
      id: `${day}-${row}`, day, row, period: a.n, start: a.start, end: a.end,
      subject, className: info.className, room: info.room, kind, note: cleanNote(note, kind), tag: (note.match(/^[A-ZÄÖÜ.]{4,}/) || [''])[0],
    });
  }
  entries.sort((x, y) => x.day - y.day || x.row - y.row);

  // 4) Kopfbereich: Schule, Lehrkraft, Woche
  const headLines = groupLines(items.filter((it) => it.y < header.y - 4));
  const headText = headLines.map((l) => l.text).join('\n');
  const range = headText.match(DATE_RANGE);
  const kwMatch = headText.match(/\bKW\s*(\d{1,2})\b|Kalenderwoche\s*(\d{1,2})/i);
  let start;
  if (range) start = new Date(+range[3], +range[2] - 1, +range[1], 12);
  else if (kwMatch) {
    const yearMatch = headText.match(/\b(20\d{2})\b/);
    start = mondayOfIsoWeek(+(kwMatch[1] || kwMatch[2]), yearMatch ? +yearMatch[1] : new Date().getFullYear());
  } else if (headerDates.length) {
    const [dd, mm] = headerDates[0].s.split('.').map(Number);
    start = new Date(new Date().getFullYear(), mm - 1, dd, 12);
  } else throw new Error('Keine Kalenderwoche oder kein Datum im Kopf der PDF gefunden.');
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = new Date(start); end.setDate(start.getDate() + 4);
  const { week, year } = isoWeek(start);
  const teacherLine = headLines.find((l) => /Lehrkraft|Lehrer(in)?\s*:/i.test(l.text))?.text || '';
  const tm = teacherLine.match(/(?:Lehrkraft|Lehrer(?:in)?)\s*:\s*([^(·|]+?)\s*\(([^)]+)\)/i);
  const schoolLine = headLines
    .filter((l) => l.text.length > 3 && !/^KW\b|Lehrkraft|Lehrerstundenplan|\d{2}\.\d{2}\.\d{4}/i.test(l.text))
    .sort((a, b) => b.size - a.size)[0];
  const subline = teacherLine.split('·').slice(1).map((s) => s.trim()).filter(Boolean).join(' · ');
  const notes = stopper
    ? groupLines(items.filter((it) => it.y > stopper.y + 2)).map((l) => l.text).filter((t) => /^[•\-–*]/.test(t)).map((t) => t.replace(/^[•\-–*]\s*/, ''))
    : [];

  return {
    key: `${year}-W${pad(week)}`, week, year, start: isoDate(start), end: isoDate(end),
    school: schoolLine?.text.replace(/^\S{1,2}\s+(?=\S{4,})/, '') || '',
    teacher: { name: tm ? tm[1].trim() : '', short: tm ? tm[2].trim() : '' },
    subline,
    periods: anchors.map(({ kind, n, label, start: s, end: e }) => ({ kind, n, label, start: s, end: e })),
    entries, notes,
  };
}

export async function parsePdf(data, pdfjs, fileName = 'Stundenplan.pdf') {
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: true }).promise;
  const weeks = [];
  const errors = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const { height } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    try {
      const w = parsePage(content.items, height);
      w.source = { name: fileName, page: p, pages: doc.numPages, importedAt: new Date().toISOString() };
      weeks.push(w);
    } catch (e) {
      errors.push(doc.numPages > 1 ? `Seite ${p}: ${e.message}` : e.message);
    }
  }
  await doc.destroy();
  if (!weeks.length) throw new Error(errors[0] || 'Kein Stundenplan erkannt.');
  return { weeks, errors };
}
