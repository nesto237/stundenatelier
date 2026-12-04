// Prüft den PDF-Parser an den Beispiel-PDFs und schreibt src/demo-weeks.json (für die Artefakt-Vorschau).
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { parsePdf } from '../src/parser.js';

const dir = new URL('../public/beispiele/', import.meta.url);
const weeks = [];
for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.pdf')).sort()) {
  const data = new Uint8Array(fs.readFileSync(new URL(name, dir)));
  const { weeks: found } = await parsePdf(data, pdfjs, name);
  for (const w of found) {
    const count = (k) => w.entries.filter((e) => e.kind === k).length;
    console.log(`${name}: ${w.key} ${w.start}–${w.end} · ${w.teacher.name} (${w.teacher.short}) · ${w.school} · ${w.entries.length} Einträge · Unterricht ${count('lesson')} · Aufsicht ${count('duty')} · Vertretung ${count('substitution')} · Entfall ${count('cancelled')} · Termine ${count('event')} · Hinweise ${w.notes.length}`);
    weeks.push(w);
  }
}
const [k49, k50, k51] = weeks;
assert.equal(weeks.length, 3);
assert.deepEqual(weeks.map((w) => w.key), ['2026-W49', '2026-W50', '2026-W51']);
assert.equal(k49.teacher.short, 'KOP');
assert.equal(k49.teacher.name, 'Mazlum Kop');
assert.equal(k49.school, 'Gymnasium am Wiesengrund');
assert.equal(k49.periods.length, 12);
assert.deepEqual(k49.periods.filter((p) => p.kind === 'break').map((p) => `${p.label} ${p.start}-${p.end}`), ['Frühaufsicht 07:40-07:55', 'Große Pause 09:30-09:50', 'Kleine Pause 11:25-11:40', 'Mittagspause 13:15-14:00']);
const frueh = k49.entries.find((e) => e.kind === 'duty' && e.day === 1);
assert.deepEqual([frueh.room, frueh.start, frueh.end], ['Eingangshalle', '07:40', '07:55']);
assert.equal(k49.entries.filter((e) => e.kind === 'lesson').length, 24);
const mo1 = k49.entries.find((e) => e.day === 0 && e.period === 1);
assert.deepEqual([mo1.subject, mo1.className, mo1.room, mo1.start], ['Mathematik', '7b', 'R 104', '07:55']);
assert.equal(k50.entries.filter((e) => e.kind === 'cancelled').length, 3);
assert.equal(k50.entries.filter((e) => e.kind === 'substitution').length, 2);
const room = k50.entries.find((e) => e.kind === 'roomchange');
assert.deepEqual([room.subject, room.className, room.room], ['Physik', '8d', 'R 207']);
assert.equal(k51.entries.filter((e) => e.kind === 'duty').length, 3);
assert.ok(k51.entries.some((e) => e.kind === 'trip' && e.className === '7b'));
assert.equal(k51.notes.length, 3);
console.log(JSON.stringify(k50.entries.filter((e) => e.kind !== 'lesson'), null, 0));
fs.writeFileSync(new URL('../src/demo-weeks.json', import.meta.url), JSON.stringify(weeks));
console.log('OK – alle Prüfungen bestanden, src/demo-weeks.json geschrieben');
