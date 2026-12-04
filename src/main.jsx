import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  CalendarDays, Sun, GitCompareArrows, FileText, Upload, Plus, X, Check, Trash2, Pencil, MapPin, Users,
  Cloud, CloudOff, RefreshCw, ChevronLeft, ChevronRight, Download, Share, SquarePlus, Eye, Sparkles,
  CalendarPlus, AlertTriangle, Clock3, Smartphone, LogOut, LogIn,
} from 'lucide-react';
import qrcode from 'qrcode-generator';
import { parsePdf, isoWeek, isoDate } from './parser.js';
import { loadPdfjs, renderPdf } from './pdf.js';
import { local, cloud, auth } from './store.js';
import { IS_ARTIFACT } from './config.js';
import './style.css';

// ---------- Konstanten & Helfer ----------
const DAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
const SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr'];
const TABS = [
  ['woche', 'Woche', CalendarDays], ['heute', 'Heute', Sun],
  ['aenderungen', 'Änderungen', GitCompareArrows], ['dokumente', 'PDFs', FileText],
];
const KIND = {
  lesson: { label: 'Unterricht' }, substitution: { label: 'Vertretung', change: true },
  cancelled: { label: 'Entfällt', change: true }, roomchange: { label: 'Raumänderung', change: true },
  exam: { label: 'Klausur' }, event: { label: 'Termin' }, trip: { label: 'Ausflug' }, duty: { label: 'Aufsicht' },
};
const SAMPLES = ['Stundenplan_KOP_KW49.pdf', 'Stundenplan_KOP_KW50.pdf', 'Stundenplan_KOP_KW51.pdf'];
const COLORS = [
  [/mathe/i, 'blue'], [/physik/i, 'violet'], [/deutsch/i, 'rose'], [/englisch|franz|latein|spanisch/i, 'teal'],
  [/bio|chemie|erdkunde/i, 'green'], [/klassenlehrer|klassenrat/i, 'sand'], [/\bag\b|-ag/i, 'amber'], [/aufsicht/i, 'amber'],
];
const PALETTE = ['blue', 'violet', 'rose', 'teal', 'green', 'sand', 'amber'];
const ABBR = {
  Mathematik: 'Ma', Physik: 'Ph', Deutsch: 'De', Englisch: 'En', Biologie: 'Bi', Chemie: 'Ch', Geschichte: 'Ge',
  Erdkunde: 'Ek', Informatik: 'If', Kunst: 'Ku', Musik: 'Mu', Sport: 'Sp', Religion: 'Re', Klassenlehrerstunde: 'KL',
  Elternsprechtag: 'Sprech.', Aufsicht: 'Aufsicht',
};

const pd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const mins = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const fmtShort = (d) => `${d.getDate()}.${d.getMonth() + 1}.`;
const dur = (a, b) => mins(b) - mins(a);
const breakShort = (l) => (/früh/i.test(l) ? 'Früh' : /mittag/i.test(l) ? 'Mittag' : 'Pause');
const periodName = (p) => (!p ? '' : p.kind === 'lesson' ? `${p.n}. Stunde` : p.label);
function daySpan(week, day) {
  const es = week.entries.filter((e) => e.day === day && e.kind !== 'cancelled' && e.start && e.end);
  if (!es.length) return null;
  return {
    start: es.reduce((m, e) => (e.start < m ? e.start : m), '99:99'),
    end: es.reduce((m, e) => (e.end > m ? e.end : m), '00:00'),
    lessons: es.filter((e) => e.kind !== 'duty').length,
    duties: es.filter((e) => e.kind === 'duty'),
  };
}
const fmtLong = (d) => `${DAYS[(d.getDay() + 6) % 7] || ''}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`;
function rangeLabel(w) {
  const s = pd(w.start), e = pd(w.end);
  return s.getMonth() === e.getMonth()
    ? `${s.getDate()}.–${e.getDate()}. ${MONTHS[s.getMonth()]} ${e.getFullYear()}`
    : `${s.getDate()}. ${MONTHS[s.getMonth()].slice(0, 3)}. – ${e.getDate()}. ${MONTHS[e.getMonth()].slice(0, 3)}. ${e.getFullYear()}`;
}
const abbr = (s) => ABBR[s] || (/-AG|\bAG\b/.test(s) ? 'AG' : /konferenz/i.test(s) ? 'Konf.' : /ausflug/i.test(s) ? 'Ausflug' : s.length > 9 ? `${s.slice(0, 7)}.` : s);
function colorOf(e) {
  if (e.kind === 'event') return 'slate';
  if (e.kind === 'trip') return 'teal';
  for (const [re, c] of COLORS) if (re.test(e.subject)) return c;
  let h = 0; for (const ch of e.subject) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
const sortWeeks = (list) => [...list].sort((a, b) => a.key.localeCompare(b.key));
const changeCount = (w) => w.entries.filter((e) => KIND[e.kind]?.change).length;
const signature = (e) => (e ? [e.subject, e.className, e.room, e.kind].join('|') : '');
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* egal */ } } };
const greeting = (d) => (d.getHours() < 11 ? 'Guten Morgen' : d.getHours() < 18 ? 'Guten Tag' : 'Guten Abend');
const hashTab = () => { const h = location.hash.slice(1); return TABS.some(([id]) => id === h) ? h : 'woche'; };

function todayContext(weeks, now) {
  const today = isoDate(now);
  const dow = (now.getDay() + 6) % 7;
  const week = weeks.find((w) => w.start <= today && today <= w.end);
  if (week && dow < 5) return { key: week.key, day: dow, isToday: true };
  const next = weeks.find((w) => w.start > today);
  if (next) return { key: next.key, day: 0, isToday: false, upcoming: true };
  return null;
}

// Aufeinanderfolgende gleiche Stunden (Doppelstunden) zusammenfassen
function dayBlocks(week, day) {
  const byRow = new Map(week.entries.filter((e) => e.day === day).map((e) => [e.row, e]));
  const rows = week.periods.map((p, i) => ({ p, i, e: byRow.get(i) }));
  const used = rows.filter((r) => r.e);
  if (!used.length) return [];
  const first = used[0].i, last = used.at(-1).i;
  const blocks = [];
  for (const r of rows.slice(first, last + 1)) {
    if (r.p.kind === 'break' && !r.e) { blocks.push({ type: 'break', p: r.p, start: r.p.start, end: r.p.end }); continue; }
    const prev = blocks.at(-1);
    if (!r.e) {
      if (prev?.type === 'free') { prev.end = r.p.end; prev.periods.push(r.p); }
      else blocks.push({ type: 'free', start: r.p.start, end: r.p.end, periods: [r.p] });
      continue;
    }
    if (prev?.type === 'entry' && r.p.kind === 'lesson' && signature(prev.e) === signature(r.e) && r.e.kind !== 'duty') {
      prev.end = r.p.end; prev.periods.push(r.p); prev.entries.push(r.e); continue;
    }
    blocks.push({ type: 'entry', e: r.e, start: r.p.start, end: r.p.end, periods: [r.p], entries: [r.e] });
  }
  return blocks;
}

// ---------- App ----------
function App() {
  const [weeks, setWeeks] = useState([]);
  const [ready, setReady] = useState(false);
  const [activeKey, setActiveKey] = useState(null);
  const [tab, setTabState] = useState(hashTab);
  const [day, setDay] = useState(0);
  const [sync, setSync] = useState({ state: cloud.enabled ? 'syncing' : 'local' });
  const [sheet, setSheet] = useState(null);
  const [preview, setPreview] = useState(null);
  const [jobs, setJobs] = useState(null);
  const [toast, setToast] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [installOpen, setInstallOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [profile, setProfile] = useState(null);
  const [authState, setAuthState] = useState('checking');
  const profileRef = useRef(null);
  profileRef.current = profile;
  const fileInput = useRef();
  const weeksRef = useRef(weeks);
  weeksRef.current = weeks;

  const notify = useCallback((msg) => { setToast(msg); clearTimeout(notify.t); notify.t = setTimeout(() => setToast(''), 3800); }, []);
  const setTab = (id) => { setTabState(id); if (location.hash.slice(1) !== id) history.replaceState(null, '', `#${id}`); window.scrollTo({ top: 0 }); };

  useEffect(() => { const on = () => setTabState(hashTab()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(t); }, []);

  const replaceWeek = useCallback(async (w) => {
    await local.putWeek(w);
    setWeeks((list) => sortWeeks([...list.filter((x) => x.key !== w.key), w]));
  }, []);

  const pushWeek = useCallback(async (w) => {
    if (!cloud.enabled || !profileRef.current) return;
    setSync({ state: 'syncing' });
    try {
      const bytes = w.pdfDirty ? await local.getPdf(w.key) : null;
      const owner = profileRef.current?.id;
      const res = await cloud.push(w, bytes, owner);
      if (profileRef.current?.id !== owner) return;
      const current = weeksRef.current.find((x) => x.key === w.key) || w;
      await replaceWeek({ ...current, ...res, pdfDirty: false });
      setSync({ state: 'ok', at: new Date() });
    } catch (e) {
      if (e.message === 'Konto gewechselt') return;
      setSync({ state: 'offline', message: e.message });
    }
  }, [replaceWeek]);

  const syncAll = useCallback(async () => {
    if (!cloud.enabled) return;
    if (!profileRef.current) { setSync({ state: 'offline', message: 'Ohne Verbindung gestartet' }); return; }
    setSync({ state: 'syncing' });
    try {
      const owner = profileRef.current.id;
      const remote = await cloud.pull(owner);
      if (profileRef.current?.id !== owner) return;
      const map = new Map(weeksRef.current.map((w) => [w.key, w]));
      // Schon einmal synchronisiert, aber nicht mehr in der Cloud → dort gelöscht, also auch lokal entfernen
      for (const l of [...map.values()]) {
        if (l.syncedAt && !remote.some((r) => r.key === l.key)) { map.delete(l.key); await local.deleteWeek(l.key); }
      }
      for (const r of remote) {
        const l = map.get(r.key);
        if (!l || (r.updatedAt || '') > (l.updatedAt || '')) { map.set(r.key, { ...r, pdfDirty: false }); await local.putWeek(map.get(r.key)); }
      }
      const merged = sortWeeks([...map.values()]);
      if (!weeksRef.current.length && merged.length) {
        const c = todayContext(merged, new Date());
        setActiveKey(c?.key || merged.at(-1).key); setDay(c?.day ?? 0);
      }
      weeksRef.current = merged;
      setWeeks(merged);
      for (const l of map.values()) {
        const r = remote.find((x) => x.key === l.key);
        if (profileRef.current?.id !== owner) return;
        if (!r || (l.updatedAt || '') > (r.updatedAt || '')) await pushWeek(l);
      }
      setSync({ state: 'ok', at: new Date() });
    } catch (e) {
      if (e.message === 'Konto gewechselt') return;
      setSync({ state: 'offline', message: e.message });
    }
  }, [pushWeek]);

  // Konto öffnen: lokale Kopie des Kontos laden, dann mit der Cloud abgleichen
  const enter = useCallback(async (prof) => {
    if (prof && store.get('uid') !== prof.id) { await local.clear(); store.set('uid', prof.id); }
    profileRef.current = prof;
    setProfile(prof);
    const list = sortWeeks(await local.allWeeks());
    weeksRef.current = list;
    setWeeks(list);
    const c = todayContext(list, new Date());
    setActiveKey(c?.key || list.at(-1)?.key || null);
    setDay(c?.day ?? 0);
    setAuthState('in');
    if (!auth.enabled) { setReady(true); return; }
    if (!list.length && prof) { setReady(false); await syncAll(); }
    setReady(true);
    if (list.length) syncAll();
  }, [syncAll]);

  // Start: angemeldet? Sonst Anmeldeseite (bzw. Gastmodus, wenn gewählt)
  useEffect(() => {
    (async () => {
      let prof = null;
      if (auth.enabled) {
        try { prof = await auth.current(); } catch { /* offline */ }
        // Mit Konto bleibt man angemeldet; ohne Konto (Gast) startet die App immer mit der Anmeldung
        if (!prof || prof.anonymous) { setAuthState('login'); setReady(true); return; }
      }
      await enter(prof);
    })();
    const retry = () => syncAll();
    addEventListener('online', retry);
    return () => removeEventListener('online', retry);
  }, [syncAll]);

  const active = weeks.find((w) => w.key === activeKey) || weeks.at(-1) || null;
  const prevWeek = active ? [...weeks].reverse().find((w) => w.key < active.key) : null;
  const ctx = todayContext(weeks, now);

  // ---------- Import ----------
  async function importFiles(files) {
    if (!files.length) return;
    setJobs(files.map((f) => ({ name: f.name, state: 'wait' })));
    const update = (i, patch) => setJobs((js) => js.map((j, k) => (k === i ? { ...j, ...patch } : j)));
    let pdfjs;
    try { pdfjs = await loadPdfjs(); } catch {
      setJobs((js) => js.map((j) => ({ ...j, state: 'error', message: 'PDF-Leser konnte nicht geladen werden. Bitte Internetverbindung prüfen.' })));
      return;
    }
    const imported = [];
    for (let i = 0; i < files.length; i++) {
      update(i, { state: 'reading' });
      try {
        const bytes = files[i].bytes;
        const { weeks: found, errors } = await parsePdf(bytes.slice(), pdfjs, files[i].name);
        for (const w of found) {
          const existed = weeksRef.current.some((x) => x.key === w.key);
          const week = { ...w, updatedAt: new Date().toISOString(), pdfDirty: true };
          await local.putPdf(week.key, bytes);
          await replaceWeek(week);
          imported.push(week);
          w.existed = existed;
        }
        const n = found.reduce((s, w) => s + w.entries.length, 0);
        update(i, {
          state: 'ok',
          found: found.map((w) => ({ key: w.key, week: w.week, range: `${fmtShort(pd(w.start))}–${fmtShort(pd(w.end))}`, lessons: w.entries.filter((e) => e.kind !== 'duty' && e.kind !== 'cancelled').length, duties: w.entries.filter((e) => e.kind === 'duty').length, changes: changeCount(w) })),
          message: `${n} Einträge erkannt${found.some((w) => w.existed) ? ' · ersetzt die alte Fassung' : ''}${errors.length ? ` · ${errors.length} Seite(n) übersprungen` : ''}`,
        });
      } catch (e) {
        update(i, { state: 'error', message: e.message });
      }
    }
    if (imported.length) {
      const target = todayContext(sortWeeks(imported), new Date())?.key || imported[0].key;
      setActiveKey(target);
      for (const w of imported) pushWeek(w);
    }
  }

  async function pickFiles(list) {
    const files = [...list].filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (!files.length) { notify('Bitte eine PDF-Datei auswählen.'); return; }
    importFiles(await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))));
  }

  async function loadDemo() {
    if (IS_ARTIFACT) {
      const { default: demo } = await import('./demo-weeks.json');
      for (const w of demo) await replaceWeek({ ...w, updatedAt: new Date().toISOString(), demo: true });
      const c = todayContext(sortWeeks(demo), new Date());
      setActiveKey(c?.key || demo[0].key); setDay(c?.day ?? 0);
      notify('Drei Beispielwochen geladen');
      return;
    }
    try {
      const files = await Promise.all(SAMPLES.map(async (name) => {
        const r = await fetch(`${import.meta.env.BASE_URL}beispiele/${name}`);
        if (!r.ok) throw new Error();
        return { name, bytes: new Uint8Array(await r.arrayBuffer()) };
      }));
      await importFiles(files);
    } catch { notify('Die Beispiel-PDFs konnten nicht geladen werden.'); }
  }

  async function removeWeek(w) {
    await local.deleteWeek(w.key);
    setWeeks((list) => list.filter((x) => x.key !== w.key));
    if (activeKey === w.key) setActiveKey(weeks.find((x) => x.key !== w.key)?.key || null);
    notify(`KW ${w.week} gelöscht`);
    if (cloud.enabled) cloud.remove(w).catch(() => setSync({ state: 'offline', message: 'Löschen in der Cloud nicht möglich' }));
  }

  async function login(user, pass) {
    const prof = await auth.signIn(user, pass);
    setTabState('woche'); history.replaceState(null, '', '#woche');
    await enter(prof);
  }
  async function guest() {
    let prof = null;
    try { prof = await auth.guest(); } catch { /* offline: nur lokal */ }
    await enter(prof);
  }
  async function logout() {
    setAccountOpen(false);
    // Gast: Sitzung und Daten behalten, nur zurück zur Anmeldung
    if (!profile || profile.anonymous) { setAuthState('login'); return; }
    await auth.signOut();
    await local.clear();
    store.set('uid', '');
    weeksRef.current = [];
    setWeeks([]); setActiveKey(null); setProfile(null); profileRef.current = null;
    setAuthState('login');
  }

  async function resetAll() {
    for (const w of weeks) if (cloud.enabled) cloud.remove(w).catch(() => {});
    await local.clear();
    setWeeks([]); setActiveKey(null);
    notify('Alle Daten gelöscht');
  }

  function saveEntry(weekKey, entry, isNew) {
    const w = weeks.find((x) => x.key === weekKey);
    const entries = isNew ? [...w.entries, entry] : w.entries.map((e) => (e.id === entry.id ? entry : e));
    const next = { ...w, entries: entries.sort((a, b) => a.day - b.day || a.row - b.row), updatedAt: new Date().toISOString() };
    replaceWeek(next).then(() => pushWeek(next));
    setSheet(null);
    notify(isNew ? 'Eintrag hinzugefügt' : 'Änderung gespeichert');
  }
  function deleteEntry(weekKey, id) {
    const w = weeks.find((x) => x.key === weekKey);
    const next = { ...w, entries: w.entries.filter((e) => e.id !== id), updatedAt: new Date().toISOString() };
    replaceWeek(next).then(() => pushWeek(next));
    setSheet(null);
    notify('Eintrag gelöscht');
  }

  function openToday() {
    const c = todayContext(weeks, new Date());
    if (c) { setActiveKey(c.key); setDay(c.day); }
    setTab('heute');
  }

  function exportIcs(w) {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    const esc = (s) => String(s || '').replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');
    const ev = w.entries.filter((e) => e.kind !== 'cancelled' && e.start && e.end).map((e) => {
      const d = isoDate(addDays(pd(w.start), e.day)).replace(/-/g, '');
      return ['BEGIN:VEVENT', `UID:${w.key}-${e.id}@stundenatelier`, `DTSTAMP:${stamp}`,
        `DTSTART:${d}T${e.start.replace(':', '')}00`, `DTEND:${d}T${e.end.replace(':', '')}00`,
        `SUMMARY:${esc([e.subject, e.className].filter(Boolean).join(' '))}`, `LOCATION:${esc(e.room)}`,
        `DESCRIPTION:${esc([KIND[e.kind]?.label, e.note].filter(Boolean).join(' – '))}`, 'END:VEVENT'].join('\r\n');
    });
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Stundenatelier//DE', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    a.download = `Stundenplan_KW${w.week}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  if (!ready) return <div className="boot"><Logo /><p>{profile?.name ? `Stundenplan von ${profile.name} wird geladen …` : 'Stundenplan wird geladen …'}</p></div>;
  if (authState === 'login') return <Login onLogin={login} onGuest={guest} />;

  const teacher = active?.teacher || weeks.find((w) => w.teacher?.name)?.teacher;
  return (
    <div className="app">
      <header className="top">
        <div className="top-inner">
          <div className="brand"><Logo /><div><strong>Stundenatelier</strong><small>{active?.school || 'Stundenplan aus PDFs'}</small></div></div>
          {weeks.length > 0 && <nav className="tabs-desktop" aria-label="Bereiche">
            {TABS.map(([id, label, Icon]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => (id === 'heute' ? openToday() : setTab(id))}><Icon size={17} />{label}{id === 'aenderungen' && active && changeCount(active) > 0 && <b className="dot-count">{changeCount(active)}</b>}</button>)}
          </nav>}
          <div className="top-actions">
            <SyncBadge sync={sync} onRetry={syncAll} />
            {auth.enabled && (profile && !profile.anonymous
              ? <button className="avatar" title={`${profile.name} – Konto`} aria-label="Konto" onClick={() => setAccountOpen(true)}>{profile.short || profile.name.slice(0, 2).toUpperCase()}</button>
              : <button className="hbtn" onClick={logout} aria-label="Anmelden"><LogIn size={17} /><span>Anmelden</span></button>)}
            {!auth.enabled && teacher?.short && <span className="avatar" title={teacher.name}>{teacher.short}</span>}
            {weeks.length > 0 && <button className="hbtn primary" onClick={() => fileInput.current.click()} aria-label="PDFs hinzufügen"><Upload size={17} /><span>PDF</span></button>}
          </div>
        </div>
        {weeks.length > 0 && <WeekStrip weeks={weeks} active={active} ctx={ctx} onPick={(k) => { setActiveKey(k); setDay(0); }} />}
      </header>

      <input ref={fileInput} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { pickFiles(e.target.files); e.target.value = ''; }} />

      <main className="main">
        {!IS_ARTIFACT && isIOS() && !isStandalone() && store.get('install-hint') !== 'no' && (
          <div className="install-strip"><Smartphone size={18} /><span><b>Als App installieren</b><small> · Teilen → Zum Home-Bildschirm</small></span><button onClick={() => setInstallOpen(true)}>Anleitung</button><button className="x" aria-label="Hinweis schließen" onClick={() => { store.set('install-hint', 'no'); setNow(new Date()); }}><X size={16} /></button></div>
        )}
        {!weeks.length ? (
          <Onboarding profile={profile} onAccount={logout} onDemo={loadDemo} onPick={() => fileInput.current.click()} onDrop={pickFiles} />
        ) : (
          <>
            {tab === 'woche' && <WeekView profile={profile} week={active} prev={prevWeek} ctx={ctx} now={now} onOpen={(e) => setSheet({ weekKey: active.key, entry: e })} onAdd={(d, r) => setSheet({ weekKey: active.key, isNew: true, entry: newEntry(active, d, r) })} onIcs={() => exportIcs(active)} onPreview={() => setPreview(active)} />}
            {tab === 'heute' && <TodayView profile={profile} week={active} weeks={weeks} day={day} setDay={setDay} ctx={ctx} now={now} onOpen={(e) => setSheet({ weekKey: active.key, entry: e })} />}
            {tab === 'aenderungen' && <ChangesView week={active} prev={prevWeek} onOpen={(e) => setSheet({ weekKey: active.key, entry: e })} />}
            {tab === 'dokumente' && <DocsView profile={profile} onLogout={logout} weeks={weeks} sync={sync} onPick={() => fileInput.current.click()} onDrop={pickFiles} onDemo={loadDemo} onPreview={setPreview} onDelete={removeWeek} onReset={resetAll} onInstall={() => setInstallOpen(true)} onOpenWeek={(k) => { setActiveKey(k); setTab('woche'); }} />}
          </>
        )}
      </main>

      {weeks.length > 0 && <nav className="tabs-mobile" aria-label="Bereiche">
        {TABS.map(([id, label, Icon]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => (id === 'heute' ? openToday() : setTab(id))}><span className="ti"><Icon size={21} />{id === 'aenderungen' && active && changeCount(active) > 0 && <b className="dot-count">{changeCount(active)}</b>}</span>{label}</button>)}
      </nav>}

      {sheet && <EntrySheet sheet={sheet} week={weeks.find((w) => w.key === sheet.weekKey)} onClose={() => setSheet(null)} onSave={saveEntry} onDelete={deleteEntry} onPreview={(w) => { setSheet(null); setPreview(w); }} />}
      {preview && <PdfPreview week={preview} onClose={() => setPreview(null)} />}
      {jobs && <ImportSheet jobs={jobs} onClose={() => setJobs(null)} onShow={() => { setJobs(null); setTab('woche'); }} />}
      {installOpen && <InstallSheet onClose={() => setInstallOpen(false)} />}
      {accountOpen && <AccountSheet profile={profile} weeks={weeks} sync={sync} onClose={() => setAccountOpen(false)} onLogout={logout} />}
      {toast && <div className="toast" role="status"><Check size={16} />{toast}</div>}
    </div>
  );
}

function newEntry(week, day, row) {
  const p = week.periods[row];
  return { id: `${day}-${row}-${Date.now().toString(36)}`, day, row, period: p.n, start: p.start, end: p.end, subject: p.kind === 'break' ? 'Aufsicht' : '', className: '', room: '', kind: p.kind === 'break' ? 'duty' : 'lesson', note: '', edited: true };
}

// ---------- Kleine Bausteine ----------
function Logo() {
  return <svg className="logo" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="11" fill="var(--ink)" /><rect x="9" y="10" width="22" height="2.6" rx="1.3" fill="var(--bg)" /><rect x="9" y="16" width="6.4" height="5.4" rx="1.6" fill="#8fb0ff" /><rect x="16.8" y="16" width="6.4" height="5.4" rx="1.6" fill="#b89eff" /><rect x="24.6" y="16" width="6.4" height="5.4" rx="1.6" fill="none" stroke="#ff5a43" strokeWidth="1.6" /><rect x="9" y="23" width="6.4" height="5.4" rx="1.6" fill="#8fd9b2" /><rect x="16.8" y="23" width="6.4" height="5.4" rx="1.6" fill="#8fb0ff" /><rect x="24.6" y="23" width="6.4" height="5.4" rx="1.6" fill="#ffcf73" /></svg>;
}

function SyncBadge({ sync, onRetry }) {
  if (sync.state === 'local') return <span className="sync hbtn" title="Daten liegen nur in diesem Browser"><CloudOff size={17} /><span>Lokal</span></span>;
  if (sync.state === 'syncing') return <span className="sync hbtn busy" title="Wird gesichert"><RefreshCw size={17} className="spin" /><span>Sichern …</span></span>;
  if (sync.state === 'offline') return <button className="sync hbtn warn" onClick={onRetry} title={sync.message} aria-label="Offline – erneut verbinden"><CloudOff size={17} /><span>Offline</span></button>;
  return <span className="sync hbtn ok" title="In der Supabase-Datenbank gesichert"><Cloud size={17} /><span>Gesichert</span></span>;
}

function WeekStrip({ weeks, active, ctx, onPick }) {
  const ref = useRef();
  useEffect(() => { ref.current?.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [active?.key]);
  const idx = weeks.findIndex((w) => w.key === active?.key);
  return (
    <div className="strip-wrap">
      <button className="nav-btn" aria-label="Vorherige Woche" disabled={idx <= 0} onClick={() => onPick(weeks[idx - 1].key)}><ChevronLeft size={18} /></button>
      <div className="strip" ref={ref}>
        {weeks.map((w) => {
          const c = changeCount(w);
          return <button key={w.key} className={w.key === active?.key ? 'on' : ''} onClick={() => onPick(w.key)}>
            <span className="chip-row"><strong>KW {w.week}</strong>{ctx?.key === w.key && ctx.isToday && <i className="now-tag">jetzt</i>}</span>
            <span className="chip-row"><span>{fmtShort(pd(w.start))}–{fmtShort(pd(w.end))}</span>{c > 0 && <b className="chg" title={`${c} Änderungen`}>{c}</b>}</span>
          </button>;
        })}
      </div>
      <button className="nav-btn" aria-label="Nächste Woche" disabled={idx >= weeks.length - 1} onClick={() => onPick(weeks[idx + 1].key)}><ChevronRight size={18} /></button>
    </div>
  );
}

function Stats({ week }) {
  const c = (...k) => week.entries.filter((e) => k.includes(e.kind)).length;
  const items = [
    ['Stunden', c('lesson', 'substitution', 'roomchange', 'exam'), 'blue'], ['Aufsichten', c('duty'), 'amber'],
    ['Vertretungen', c('substitution'), 'red'], ['Entfall', c('cancelled'), 'red'], ['Termine', c('event', 'trip'), 'slate'],
  ];
  return <div className="stats">{items.map(([l, n, tone]) => <div key={l} className={`stat ${tone} ${n === 0 ? 'zero' : ''}`}><strong>{n}</strong><span>{l}</span></div>)}</div>;
}

// ---------- Woche ----------
function WeekView({ profile, week, prev, ctx, now, onOpen, onAdd, onIcs, onPreview }) {
  const map = useMemo(() => new Map(week.entries.map((e) => [`${e.day}:${e.row}`, e])), [week]);
  const prevMap = useMemo(() => new Map((prev?.entries || []).map((e) => [`${e.day}:${e.row}`, e])), [prev]);
  const todayIdx = ctx?.key === week.key && ctx.isToday ? ctx.day : -1;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const subjects = [...new Map(week.entries.filter((e) => !['event', 'trip', 'duty'].includes(e.kind)).map((e) => [e.subject, colorOf(e)])).entries()];
  return (
    <section>
      <div className="view-head">
        <div>
          {profile?.name && <p className="greet">{greeting(now)}, {profile.name}</p>}
          <h1>KW {week.week}<span className="sub">{rangeLabel(week)}</span></h1>
          <p className="meta">{[week.teacher?.name && `${week.teacher.name} (${week.teacher.short})`, week.subline].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="head-actions">
          <button className="btn ghost" onClick={onPreview}><Eye size={16} />Original-PDF</button>
          {!IS_ARTIFACT && <button className="btn ghost" onClick={onIcs}><CalendarPlus size={16} />In Kalender</button>}
        </div>
      </div>
      <Stats week={week} />
      <div className="tt-scroll">
        <div className="tt" role="table" aria-label={`Stundenplan KW ${week.week}`}>
          <div className="tt-corner" />
          {DAYS.map((d, i) => { const date = addDays(pd(week.start), i); const span = daySpan(week, i); return <div key={d} className={`tt-day ${i === todayIdx ? 'today' : ''}`} role="columnheader"><span className="long">{d}</span><span className="short">{SHORT[i]}</span><small className="date">{fmtShort(date)}</small><small className="span">{span ? `${span.start}–${span.end}` : 'frei'}</small></div>; })}
          {week.periods.map((p, r) => {
            const live = todayIdx >= 0 && mins(p.start) <= nowMin && nowMin < mins(p.end);
            return (
              <React.Fragment key={r}>
                <div className={`tt-label ${p.kind} ${live ? 'live' : ''}`} role="rowheader">{p.kind === 'lesson' ? <><b>{p.n}</b><small>{p.start}</small><small className="end">{p.end}</small></> : <><small className="bl-long">{p.label}</small><small className="bl-short">{breakShort(p.label)}</small><small className="bl-dur">{p.start}–{p.end}</small><small className="bl-dur">{dur(p.start, p.end)} Min.</small></>}</div>
                {DAYS.map((_, d) => {
                  const e = map.get(`${d}:${r}`);
                  const isLive = live && d === todayIdx;
                  if (!e) return p.kind === 'lesson'
                    ? <button key={d} className={`tt-cell empty ${d === todayIdx ? 'today' : ''}`} onClick={() => onAdd(d, r)} aria-label={`${DAYS[d]} ${p.n}. Stunde: Eintrag hinzufügen`}><Plus size={14} /></button>
                    : <div key={d} className={`tt-cell gap ${d === todayIdx ? 'today' : ''}`} />;
                  const diff = prev && signature(prevMap.get(`${d}:${r}`)) !== signature(e) && !KIND[e.kind].change;
                  return (
                    <button key={d} className={`tt-cell entry c-${colorOf(e)} k-${e.kind} ${p.kind} ${isLive ? 'live' : ''}`} onClick={() => onOpen(e)}>
                      <span className="s-long">{e.subject}</span><span className="s-short">{abbr(e.subject)}</span>
                      {(e.className || e.room) && <span className="c-info">{e.className && <b>{e.className}</b>}{e.room && <span>{e.room}</span>}</span>}
                      {e.kind === 'duty' && <span className="c-time">{e.start}–{e.end}</span>}
                      {KIND[e.kind].change && <span className="c-tag">{KIND[e.kind].label}</span>}
                      {['exam', 'event', 'trip'].includes(e.kind) && <span className="c-tag soft">{KIND[e.kind].label}</span>}
                      {(diff || e.edited) && <i className="c-dot" title={e.edited ? 'Von dir bearbeitet' : 'Anders als in der Vorwoche'} />}
                    </button>
                  );
                })}
              </React.Fragment>
            );
          })}
        </div>
      </div>
      <div className="legend">
        {subjects.map(([s, c]) => <span key={s} className={`lg c-${c}`}><i />{s}</span>)}
        <span className="lg change"><i />Änderung (rot)</span>
        {prev && <span className="lg diff"><i />Neu ggü. KW {prev.week}</span>}
      </div>
      <TimeTable week={week} />
      {week.notes?.length > 0 && <Notes notes={week.notes} />}
    </section>
  );
}

function TimeTable({ week }) {
  const duties = week.entries.filter((e) => e.kind === 'duty').sort((a, b) => a.day - b.day || a.row - b.row);
  return (
    <div className="times">
      <div className="times-col">
        <h3>Klingelzeiten</h3>
        <ol className="bells">
          {week.periods.map((p, i) => <li key={i} className={p.kind}><span className="t-name">{periodName(p)}</span><span className="t-time">{p.start}–{p.end}</span><span className="t-dur">{dur(p.start, p.end)} Min.</span></li>)}
        </ol>
      </div>
      <div className="times-col">
        <h3>Deine Aufsichten</h3>
        {duties.length ? <ul className="t-list">{duties.map((e) => <li key={e.id}><b>{DAYS[e.day]}</b><span>{e.start}–{e.end} Uhr · {periodName(week.periods[e.row])}</span><small>{e.room || 'Ort offen'}</small></li>)}</ul> : <p className="muted">Diese Woche keine Aufsichten.</p>}
        <h3>Deine Arbeitszeiten</h3>
        <ul className="t-list">{DAYS.map((d, i) => { const sp = daySpan(week, i); return <li key={d}><b>{d}</b><span>{sp ? `${sp.start}–${sp.end} Uhr` : 'unterrichtsfrei'}</span><small>{sp ? `${sp.lessons} ${sp.lessons === 1 ? 'Stunde' : 'Stunden'}${sp.duties.length ? ` · ${sp.duties.length} Aufsicht` : ''}` : ''}</small></li>; })}</ul>
      </div>
    </div>
  );
}

function Notes({ notes }) {
  return <div className="notes"><h3>Hinweise der Schule</h3><ul>{notes.map((n) => <li key={n}>{n}</li>)}</ul></div>;
}

// ---------- Heute ----------
function TodayView({ profile, week, weeks, day, setDay, ctx, now, onOpen }) {
  const isToday = ctx?.isToday && ctx.key === week.key && ctx.day === day;
  const date = addDays(pd(week.start), day);
  const blocks = dayBlocks(week, day);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const entries = blocks.filter((b) => b.type === 'entry' && b.e.kind !== 'cancelled');
  const current = isToday ? entries.find((b) => mins(b.start) <= nowMin && nowMin < mins(b.end)) : null;
  const next = isToday ? entries.find((b) => mins(b.start) > nowMin) : null;
  const dayStart = mins(blocks[0]?.start), dayEnd = mins(blocks.at(-1)?.end);
  const progress = isToday && dayStart != null ? Math.min(100, Math.max(0, ((nowMin - dayStart) / (dayEnd - dayStart)) * 100)) : 0;
  const nextDay = (() => {
    if (!isToday || current || next) return null;
    for (let d = day + 1; d < 5; d++) if (dayBlocks(week, d).some((b) => b.type === 'entry')) return { week, d };
    const nw = weeks.find((w) => w.key > week.key);
    return nw ? { week: nw, d: 0 } : null;
  })();
  return (
    <section className="today">
      <div className="view-head">
 <div>
          {profile?.name && <p className="greet">{greeting(now)}, {profile.name}</p>}
          <h1>{isToday ? 'Heute' : ctx?.upcoming && ctx.key === week.key && day === 0 ? 'Nächster Schultag' : DAYS[day]}<span className="sub">{fmtLong(date)} · KW {week.week}</span></h1>
          {(() => { const sp = daySpan(week, day); return sp ? <p className="day-span"><Clock3 size={16} />Schultag {sp.start}–{sp.end} Uhr · {sp.lessons} {sp.lessons === 1 ? 'Stunde' : 'Stunden'}{sp.duties.map((d) => ` · Aufsicht ${d.start}–${d.end} (${d.room})`).join('')}</p> : null; })()}
        </div>
      </div>
      <div className="day-pills" role="tablist">
        {DAYS.map((d, i) => { const n = week.entries.filter((e) => e.day === i && e.kind !== 'cancelled').length; return <button key={d} role="tab" aria-selected={i === day} className={i === day ? 'on' : ''} onClick={() => setDay(i)}><b>{SHORT[i]}</b><span>{addDays(pd(week.start), i).getDate()}.</span><i>{n}</i></button>; })}
      </div>
      {isToday && (current || next) && (
        <div className={`now-card c-${colorOf((current || next).e)}`}>
          <span className="now-label">{current ? `Läuft gerade · noch ${mins(current.end) - nowMin} Min.` : `Als Nächstes · in ${mins(next.start) - nowMin} Min.`}</span>
          <strong>{(current || next).e.subject}{(current || next).e.className ? ` · ${(current || next).e.className}` : ''}</strong>
          <span className="now-meta"><Clock3 size={15} />{(current || next).start}–{(current || next).end}{(current || next).e.room && <><MapPin size={15} />{(current || next).e.room}</>}</span>
          <div className="bar"><i style={{ width: `${progress}%` }} /></div>
        </div>
      )}
      {isToday && !current && !next && blocks.length > 0 && (
        <div className="done-card"><Sparkles size={20} /><div><strong>Unterricht für heute geschafft.</strong>{nextDay && <p>Als Nächstes: {DAYS[nextDay.d]}, KW {nextDay.week.week} – {dayBlocks(nextDay.week, nextDay.d).find((b) => b.type === 'entry')?.e.subject} um {dayBlocks(nextDay.week, nextDay.d).find((b) => b.type === 'entry')?.start} Uhr.</p>}</div></div>
      )}
      {!blocks.length ? <div className="empty-card"><Sun size={26} /><strong>Keine Termine an diesem Tag</strong><p>Für {DAYS[day]} steht in dieser PDF nichts im Plan.</p></div> : (
        <ol className="agenda">
          {blocks.map((b, i) => {
            if (b.type === 'break') return <li key={i} className="ag-break"><span className="ag-time">{b.start}</span><span>{b.p.label} · {dur(b.start, b.end)} Min. bis {b.end}</span></li>;
            if (b.type === 'free') return <li key={i} className="ag-free"><span className="ag-time">{b.start}</span><span>{b.periods.length > 1 ? `${b.periods.length} Freistunden` : 'Freistunde'} bis {b.end}</span></li>;
            const e = b.e;
            const live = current === b;
            const past = isToday && mins(b.end) <= nowMin;
            return (
              <li key={i} className={`ag-item ${live ? 'live' : ''} ${past ? 'past' : ''}`}>
                <span className="ag-time"><b>{b.start}</b><small>{b.end}</small></span>
                <button className={`ag-card c-${colorOf(e)} k-${e.kind}`} onClick={() => onOpen(e)}>
                  <span className="ag-top"><span className="ag-per">{e.kind === 'duty' ? b.periods[0].label : b.periods.length > 1 ? `${b.periods[0].n}.–${b.periods.at(-1).n}. Stunde` : `${b.periods[0].n}. Stunde`} · {dur(b.start, b.end)} Min.</span>{e.kind !== 'lesson' && <span className={`c-tag ${KIND[e.kind].change ? '' : 'soft'}`}>{KIND[e.kind].label}</span>}</span>
                  <strong>{e.subject}</strong>
                  <span className="ag-meta">{e.className && <span><Users size={14} />{e.className}</span>}{e.room && <span><MapPin size={14} />{e.room}</span>}</span>
                  {e.note && <span className="ag-note">{e.note}</span>}
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

// ---------- Änderungen ----------
function ChangesView({ week, prev, onOpen }) {
  const special = week.entries.filter((e) => e.kind !== 'lesson' && e.kind !== 'duty');
  const diffs = useMemo(() => {
    if (!prev) return [];
    const a = new Map(prev.entries.map((e) => [`${e.day}:${e.row}`, e]));
    const b = new Map(week.entries.map((e) => [`${e.day}:${e.row}`, e]));
    const out = [];
    for (const key of new Set([...a.keys(), ...b.keys()])) {
      const x = a.get(key), y = b.get(key);
      if (signature(x) === signature(y)) continue;
      const [d, r] = key.split(':').map(Number);
      out.push({ d, r, x, y, p: week.periods[r] || prev.periods[r] });
    }
    return out.sort((m, n) => m.d - n.d || m.r - n.r);
  }, [week, prev]);
  const label = (p) => (p?.kind === 'lesson' ? `${p.n}. Std.` : p?.label || '');
  const describe = (e) => (e ? [e.subject, e.className, e.room].filter(Boolean).join(' · ') + (e.kind !== 'lesson' && e.kind !== 'duty' ? ` (${KIND[e.kind].label})` : '') : '—');
  return (
    <section>
      <div className="view-head"><div><h1>Änderungen<span className="sub">KW {week.week} · {rangeLabel(week)}</span></h1></div></div>
      <div className="chg-summary">
        {['substitution', 'cancelled', 'roomchange', 'exam', 'event', 'trip'].map((k) => { const n = week.entries.filter((e) => e.kind === k).length; return n ? <span key={k} className={`pill k-${k}`}>{n} × {KIND[k].label}</span> : null; })}
        {!special.length && <span className="pill">Keine Sonderfälle in dieser Woche</span>}
      </div>
      {special.length > 0 && (
        <div className="chg-list">
          {DAYS.map((d, i) => {
            const list = special.filter((e) => e.day === i);
            if (!list.length) return null;
            return <div key={d} className="chg-day"><h3>{d}<small>{fmtShort(addDays(pd(week.start), i))}</small></h3>
              {list.map((e) => <button key={e.id} className={`chg-row k-${e.kind}`} onClick={() => onOpen(e)}>
                <span className="chg-when">{e.period ? `${e.period}. Std.` : breakShort(week.periods[e.row]?.label || '')}<small>{e.start}–{e.end}</small></span>
                <span className="chg-main"><span className={`c-tag ${KIND[e.kind].change ? '' : 'soft'}`}>{KIND[e.kind].label}</span><strong>{e.subject}{e.className ? ` · ${e.className}` : ''}</strong><small>{[e.room, e.note].filter(Boolean).join(' · ')}</small></span>
              </button>)}
            </div>;
          })}
        </div>
      )}
      <h2 className="sec-title">Vergleich mit der Vorwoche</h2>
      {!prev ? <div className="empty-card small"><GitCompareArrows size={22} /><p>Importiere auch die PDF der Vorwoche, dann zeigt die App hier jeden Unterschied.</p></div>
        : !diffs.length ? <div className="empty-card small"><Check size={22} /><p>Identisch mit KW {prev.week}.</p></div>
          : <div className="diff-table"><p className="diff-intro">{diffs.length} Unterschiede zwischen KW {prev.week} und KW {week.week}</p>
            {diffs.map((x) => <div key={`${x.d}-${x.r}`} className="diff-row">
              <span className="diff-when">{SHORT[x.d]} · {label(x.p)}</span>
              <span className="diff-old">{describe(x.x)}</span><span className="diff-arrow">→</span>
              <span className={`diff-new ${x.y ? '' : 'gone'}`}>{x.y ? describe(x.y) : 'nicht mehr im Plan'}</span>
            </div>)}
          </div>}
      {week.notes?.length > 0 && <Notes notes={week.notes} />}
    </section>
  );
}

// ---------- Dokumente ----------
function DropZone({ onPick, onDrop }) {
  const [over, setOver] = useState(false);
  return (
    <button className={`drop ${over ? 'over' : ''}`} onClick={onPick} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); onDrop(e.dataTransfer.files); }}>
      <span className="drop-icon"><Upload size={24} /></span>
      <strong>Stundenplan-PDFs auswählen</strong>
      <span>Mehrere PDFs auf einmal möglich, auch mehrseitige. Jede Seite wird als eigene Woche erkannt.</span>
    </button>
  );
}

function QrCode() {
  const url = location.href.split('#')[0];
  const svg = useMemo(() => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }, [url]);
  return <div className="qr"><div className="qr-img" dangerouslySetInnerHTML={{ __html: svg }} /><div><strong>Auf dem Handy öffnen</strong><p>QR-Code mit der iPhone-Kamera scannen, dann in Safari über <b>Teilen → Zum Home-Bildschirm</b> als App installieren.</p></div></div>;
}

function DocsView({ profile, onLogout, weeks, sync, onPick, onDrop, onDemo, onPreview, onDelete, onReset, onInstall, onOpenWeek }) {
  const [confirm, setConfirm] = useState(null);
  return (
    <section>
      <div className="view-head"><div><h1>PDFs<span className="sub">{weeks.length} {weeks.length === 1 ? 'Woche' : 'Wochen'} importiert</span></h1></div></div>
      <DropZone onPick={onPick} onDrop={onDrop} />
      <div className="doc-list">
        {weeks.map((w) => (
          <div key={w.key} className="doc">
            <span className="doc-icon"><FileText size={20} /></span>
            <button className="doc-main" onClick={() => onOpenWeek(w.key)}><strong>{w.source?.name || `KW ${w.week}`}</strong><small>KW {w.week} · {rangeLabel(w)} · {w.entries.length} Einträge{changeCount(w) ? ` · ${changeCount(w)} Änderungen` : ''}</small></button>
            <div className="doc-actions">
              {!w.demo && <button className="icon-btn" aria-label="PDF ansehen" onClick={() => onPreview(w)}><Eye size={18} /></button>}
              {confirm === w.key
                ? <button className="btn danger small" onClick={() => { onDelete(w); setConfirm(null); }}>Löschen?</button>
                : <button className="icon-btn" aria-label="Woche löschen" onClick={() => setConfirm(w.key)}><Trash2 size={18} /></button>}
            </div>
          </div>
        ))}
      </div>

      <h2 className="sec-title">Beispiel-PDFs zum Ausprobieren</h2>
      <p className="muted">Drei Lehrer-Wochenpläne einer erfundenen Schule (Gymnasium am Wiesengrund, Lehrkraft Herr Kop) mit Vertretungen, Ausfällen, Raumänderung, Klausur und Elternsprechtag.</p>
      <div className="samples">
        {SAMPLES.map((s, i) => <div key={s} className="sample"><span className={`sample-kw k${i}`}>KW {49 + i}</span><span className="sample-name"><b>{['30.11.–4.12.', '7.12.–11.12.', '14.12.–18.12.'][i]}</b><small>{s}</small></span>{!IS_ARTIFACT && <a className="btn ghost small" href={`${import.meta.env.BASE_URL}beispiele/${s}`} download><Download size={15} />Laden</a>}</div>)}
      </div>
      <button className="btn primary wide-mobile" onClick={onDemo}><Sparkles size={17} />Alle drei Beispiel-PDFs importieren</button>

      <h2 className="sec-title">Speicherung</h2>
      <div className={`info-card ${sync.state}`}>
        {sync.state === 'ok' || sync.state === 'syncing' ? <Cloud size={22} /> : <CloudOff size={22} />}
        <div>
          <strong>{sync.state === 'local' ? 'Nur in diesem Browser gespeichert' : sync.state === 'offline' ? 'Gerade offline – lokal gespeichert' : 'Online in Supabase gesichert'}</strong>
          <p>{sync.state === 'local' ? 'In der Claude-Vorschau bleibt alles im Browser. Die installierte App sichert zusätzlich in der Cloud.' : 'Jedes Gerät erhält automatisch ein anonymes Konto. Wochen und Original-PDFs liegen geschützt in der Datenbank (Row Level Security); offline arbeitet die App mit der lokalen Kopie weiter.'}</p>
        </div>
      </div>
      {!IS_ARTIFACT && !isStandalone() && (
        <>
          <h2 className="sec-title">Als App installieren</h2>
          <div className="install-grid">
            <QrCode />
            <button className="btn ghost" onClick={onInstall}><Smartphone size={16} />Anleitung für iPhone</button>
          </div>
        </>
      )}
      {auth.enabled && (
        <>
          <h2 className="sec-title">Konto</h2>
          <div className="account">
            <span className="avatar big">{profile?.short || (profile?.anonymous ? 'G' : '–')}</span>
            <div className="account-text"><strong>{profile?.anonymous ? 'Gastzugang' : profile?.name || 'Offline'}</strong><small>{profile?.anonymous ? 'Anonymes Konto auf diesem Gerät' : profile?.username ? `Benutzername: ${profile.username}` : 'Nicht mit der Cloud verbunden'}</small></div>
            <button className="btn ghost small" onClick={onLogout}><LogOut size={15} />{profile?.anonymous || !profile ? 'Zur Anmeldung' : 'Abmelden'}</button>
          </div>
        </>
      )}
      <div className="danger-zone">
        {confirm === 'all'
          ? <><span>Wirklich alle Wochen und PDFs löschen?</span><button className="btn danger small" onClick={() => { onReset(); setConfirm(null); }}>Ja, alles löschen</button><button className="btn ghost small" onClick={() => setConfirm(null)}>Abbrechen</button></>
          : <button className="link-danger" onClick={() => setConfirm('all')}><Trash2 size={15} />Alle Daten zurücksetzen</button>}
      </div>
    </section>
  );
}

// ---------- Anmeldung ----------
function Login({ onLogin, onGuest }) {
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await onLogin(user, pass); } catch (err) { setError(err.message || 'Anmeldung fehlgeschlagen.'); setBusy(false); }
  }
  return (
    <div className="login">
      <div className="login-art"><HeroArt /></div>
      <form className="login-card" onSubmit={submit}>
        <Logo />
        <h1>Stundenatelier</h1>
        <p className="muted">Dein Lehrer-Stundenplan aus den PDFs der Schule, jederzeit auf dem Handy.</p>
        <label>Benutzername<input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck="false" required /></label>
        <label>Passwort<input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" required /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? <RefreshCw size={18} className="spin" /> : <LogIn size={18} />}{busy ? 'Anmelden …' : 'Anmelden'}</button>
        <button type="button" className="link-btn" onClick={onGuest}>Ohne Konto ausprobieren</button>
      </form>
    </div>
  );
}

function HeroArt() {
  return (
    <svg viewBox="0 0 420 300" role="img" aria-label="Eine PDF-Seite wird zu einem farbigen Wochenraster">
      <g className="ob-pdf">
        <rect x="18" y="38" width="150" height="200" rx="12" className="paper" />
        <path d="M138 38 h18 a12 12 0 0 1 12 12 v18 z" className="fold" />
        <rect x="36" y="62" width="70" height="9" rx="4" className="ink" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <rect key={i} x="36" y={88 + i * 16} width={i % 3 === 0 ? 112 : 96} height="5" rx="2.5" className="line" />)}
        <rect x="34" y="208" width="44" height="18" rx="5" className="badge" /><text x="56" y="221" textAnchor="middle" className="badge-t">PDF</text>
      </g>
      <path d="M184 140 h34" className="arrow" /><path d="M212 130 l12 10 l-12 10" className="arrow" />
      <g className="ob-grid">
        <rect x="236" y="30" width="168" height="220" rx="16" className="card" />
        {[0, 1, 2, 3, 4].map((c) => <rect key={c} x={250 + c * 30.5} y="46" width="24" height="8" rx="3" className="ink" />)}
        {[0, 1, 2, 3, 4, 5].map((r) => [0, 1, 2, 3, 4].map((c) => {
          const t = ['b', 'v', 'b', 'g', 'b', 'v', null, 'b', 'v', 'a', 'b', 'r', 'v', null, 'b', 'g', 'b', null, 'b', 'v', 'b', 'v', 'a', 'b', null, 'v', 'b', 'b', 'g', null][r * 5 + c];
          return t ? <rect key={`${r}-${c}`} x={250 + c * 30.5} y={64 + r * 30} width="24" height="24" rx="6" className={`cell ${t}`} style={{ animationDelay: `${(r * 5 + c) * 40}ms` }} /> : null;
        }))}
      </g>
    </svg>
  );
}

// ---------- Onboarding ----------
function Onboarding({ profile, onAccount, onDemo, onPick, onDrop }) {
  const [over, setOver] = useState(false);
  const named = profile?.name && !profile.anonymous;
  return (
    <section className="onboard">
      <div className="ob-text">
        {named && <p className="greet">Willkommen, {profile.name}!</p>}
        <h1>{named ? 'Füge jetzt deine Stundenplan-PDFs hinzu.' : 'Aus dem PDF-Stundenplan wird dein Wochenplan.'}</h1>
        <p>Die Schule schickt deine Stundenpläne als PDF. Wähle alle auf einmal aus. Die App erkennt in jeder Datei die Kalenderwoche und ordnet sie automatisch richtig zu, mit allen Stunden, Pausen und Aufsichten.</p>
        <div className="ob-actions">
          <button className={`btn primary big ${over ? 'over' : ''}`} onClick={onPick} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); onDrop(e.dataTransfer.files); }}><Upload size={18} />PDFs auswählen</button>
          <button className="btn ghost big" onClick={onDemo}><Sparkles size={18} />Beispiel-PDFs verwenden</button>
        </div>
        <p className="fine">Keine PDFs zur Hand? „Beispiel-PDFs verwenden“ lädt drei Beispielwochen (KW 49–51).</p>
        <ol className="ob-steps">
          <li><b>„PDFs auswählen“ tippen</b><span>Auf dem iPhone öffnet sich die Dateien-App.</span></li>
          <li><b>Alle PDFs markieren</b><span>Oben rechts auf „Auswählen“ tippen, alle Stundenplan-PDFs antippen, dann „Öffnen“.</span></li>
          <li><b>Fertig</b><span>Jede Woche erscheint an ihrem Platz, die aktuelle Woche ist gleich geöffnet.</span></li>
        </ol>
        {auth.enabled && (
          <div className="ob-account">
            {named
              ? <><span className="avatar">{profile.short || 'Du'}</span><span>Angemeldet als <b>{profile.name}</b> ({profile.username})</span><button className="link-btn" onClick={onAccount}>Abmelden</button></>
              : <><LogIn size={18} /><span>Du testest ohne Konto.</span><button className="link-btn" onClick={onAccount}>Mit Konto anmelden</button></>}
          </div>
        )}
      </div>
      <div className="ob-art" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onDrop(e.dataTransfer.files); }}>
        <HeroArt />
      </div>
    </section>
  );
}

// ---------- Sheets ----------
function Sheet({ title, onClose, children, wide }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); document.body.classList.add('locked'); return () => { removeEventListener('keydown', k); document.body.classList.remove('locked'); }; }, [onClose]);
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-head"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Schließen"><X size={20} /></button></div>
        {children}
      </div>
    </div>
  );
}

function EntrySheet({ sheet, week, onClose, onSave, onDelete, onPreview }) {
  const [edit, setEdit] = useState(!!sheet.isNew);
  const [form, setForm] = useState(sheet.entry);
  const e = sheet.entry;
  const p = week.periods[e.row];
  const date = addDays(pd(week.start), e.day);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  if (!edit) return (
    <Sheet title={e.subject} onClose={onClose}>
      <div className={`detail-hero c-${colorOf(e)} k-${e.kind}`}>
        <span className="c-tag soft">{KIND[e.kind].label}</span>
        <strong>{e.subject}</strong>
        <span>{DAYS[e.day]}, {fmtShort(date)} · {periodName(p)} · <span className="nw">{e.start}–{e.end} Uhr</span> <span className="nw">({dur(e.start, e.end)} Min.)</span></span>
      </div>
      <dl className="detail">
        {e.className && <><dt>Klasse / Kurs</dt><dd>{e.className}</dd></>}
        {e.room && <><dt>Raum / Ort</dt><dd>{e.room}</dd></>}
        {e.note && <><dt>Hinweis</dt><dd>{e.note}</dd></>}
        <dt>Quelle</dt><dd>{week.source?.name || 'PDF'}{e.edited ? ' · von dir bearbeitet' : ''}</dd>
      </dl>
      <div className="sheet-actions">
        {!week.demo && <button className="btn ghost" onClick={() => onPreview(week)}><Eye size={16} />PDF</button>}
        <button className="btn ghost danger-text" onClick={() => onDelete(week.key, e.id)}><Trash2 size={16} />Löschen</button>
        <button className="btn primary" onClick={() => setEdit(true)}><Pencil size={16} />Bearbeiten</button>
      </div>
    </Sheet>
  );
  return (
    <Sheet title={sheet.isNew ? 'Eintrag hinzufügen' : 'Eintrag bearbeiten'} onClose={onClose}>
      <p className="muted">{DAYS[e.day]}, {fmtShort(date)} · {periodName(p)} · <span className="nw">{e.start}–{e.end} Uhr</span></p>
      <form className="form" onSubmit={(ev) => { ev.preventDefault(); if (!form.subject.trim()) return; onSave(week.key, { ...form, subject: form.subject.trim(), edited: true }, !!sheet.isNew); }}>
        <label className="full">Fach / Bezeichnung<input value={form.subject} onChange={(ev) => set('subject', ev.target.value)} placeholder="z. B. Mathematik" required autoFocus /></label>
        <label>Klasse / Kurs<input value={form.className} onChange={(ev) => set('className', ev.target.value)} placeholder="z. B. 7b" /></label>
        <label>Raum<input value={form.room} onChange={(ev) => set('room', ev.target.value)} placeholder="z. B. R 104" /></label>
        <label className="full">Art<select value={form.kind} onChange={(ev) => set('kind', ev.target.value)}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        <label className="full">Hinweis<textarea rows="2" value={form.note} onChange={(ev) => set('note', ev.target.value)} placeholder="z. B. Vertretung für Hr. Albers" /></label>
        <div className="sheet-actions full">
          <button type="button" className="btn ghost" onClick={() => (sheet.isNew ? onClose() : setEdit(false))}>Abbrechen</button>
          <button type="submit" className="btn primary"><Check size={16} />Speichern</button>
        </div>
      </form>
    </Sheet>
  );
}

function PdfPreview({ week, onClose }) {
  const ref = useRef();
  const [state, setState] = useState('loading');
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let alive = true, objectUrl;
    (async () => {
      try {
        let bytes = await local.getPdf(week.key);
        if (!bytes && week.pdfPath && cloud.enabled) { bytes = await cloud.downloadPdf(week.pdfPath); if (bytes) await local.putPdf(week.key, bytes); }
        if (!bytes) { if (alive) setState('missing'); return; }
        await renderPdf(new Uint8Array(bytes), ref.current);
        if (!IS_ARTIFACT) { objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); if (alive) setUrl(objectUrl); }
        if (alive) setState('ok');
      } catch { if (alive) setState('error'); }
    })();
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [week]);
  return (
    <Sheet title={week.source?.name || `KW ${week.week}`} onClose={onClose} wide>
      {state === 'loading' && <p className="muted center"><RefreshCw size={16} className="spin" /> PDF wird dargestellt …</p>}
      {state === 'missing' && <p className="muted center">Für diese Woche ist keine Original-PDF gespeichert.</p>}
      {state === 'error' && <p className="muted center"><AlertTriangle size={16} /> Die PDF konnte nicht angezeigt werden.</p>}
      <div ref={ref} className="pdf-pages" />
      {url && <div className="sheet-actions"><a className="btn ghost" href={url} target="_blank" rel="noreferrer"><Share size={16} />In neuem Tab öffnen</a></div>}
    </Sheet>
  );
}

function ImportSheet({ jobs, onClose, onShow }) {
  const done = jobs.every((j) => j.state === 'ok' || j.state === 'error');
  const ok = jobs.filter((j) => j.state === 'ok').length;
  const assigned = jobs.flatMap((j) => (j.found || []).map((f) => ({ ...f, file: j.name }))).sort((a, b) => a.key.localeCompare(b.key));
  return (
    <Sheet title={done ? (assigned.length ? `${assigned.length} ${assigned.length === 1 ? 'Woche' : 'Wochen'} zugeordnet` : 'Import fehlgeschlagen') : `${jobs.length} PDF${jobs.length > 1 ? 's' : ''} werden gelesen …`} onClose={onClose}>
      {done && assigned.length > 0 && (
        <ol className="assigned">
          {assigned.map((f) => <li key={f.key + f.file}><span className="as-kw">KW {f.week}</span><span className="as-main"><strong>{f.range}</strong><small>{f.lessons} Stunden · {f.duties} Aufsichten{f.changes ? ` · ${f.changes} Änderungen` : ''}</small></span><span className="as-file" title={f.file}><FileText size={14} />{f.file}</span></li>)}
        </ol>
      )}
      <ul className={`jobs ${done && assigned.length ? 'compact' : ''}`}>
        {jobs.map((j, i) => (
          <li key={i} className={`job ${j.state}`}>
            <span className="job-icon">{j.state === 'ok' ? <Check size={16} /> : j.state === 'error' ? <AlertTriangle size={16} /> : <RefreshCw size={16} className={j.state === 'reading' ? 'spin' : ''} />}</span>
            <div><strong>{j.name}</strong><small>{j.found ? `→ ${j.found.map((f) => `KW ${f.week}`).join(', ')} · ` : ''}{j.message || (j.state === 'reading' ? 'Text und Raster werden erkannt …' : 'Wartet …')}</small></div>
          </li>
        ))}
      </ul>
      {done && <div className="sheet-actions">{ok > 0 ? <button className="btn primary" onClick={onShow}><CalendarDays size={16} />Zum Stundenplan</button> : <button className="btn ghost" onClick={onClose}>Schließen</button>}</div>}
    </Sheet>
  );
}

function AccountSheet({ profile, weeks, sync, onClose, onLogout }) {
  return (
    <Sheet title="Dein Konto" onClose={onClose}>
      <div className="account">
        <span className="avatar big">{profile.short}</span>
        <div><strong>{profile.name}</strong><small>Benutzername: {profile.username}</small></div>
      </div>
      <dl className="detail">
        <dt>Wochen</dt><dd>{weeks.length ? `${weeks.length} importiert (KW ${weeks.map((w) => w.week).join(', ')})` : 'noch keine'}</dd>
        <dt>Speicherung</dt><dd>{sync.state === 'ok' ? 'Online gesichert' : sync.state === 'syncing' ? 'Wird gesichert …' : 'Gerade nur lokal'}</dd>
      </dl>
      <div className="sheet-actions">
        <button className="btn ghost" onClick={onClose}>Schließen</button>
        <button className="btn primary" onClick={onLogout}><LogOut size={16} />Abmelden</button>
      </div>
    </Sheet>
  );
}

function InstallSheet({ onClose }) {
  return (
    <Sheet title="Als App auf dem iPhone" onClose={onClose}>
      <ol className="steps">
        <li><span className="step-ico"><Share size={18} /></span><div><strong>In Safari auf „Teilen“ tippen</strong><p>Das Quadrat mit Pfeil unten in der Leiste. In neueren iOS-Versionen erst auf „···“ tippen.</p></div></li>
        <li><span className="step-ico"><SquarePlus size={18} /></span><div><strong>„Zum Home-Bildschirm“ wählen</strong><p>Eventuell etwas nach unten scrollen. Der Name „Stundenatelier“ ist schon eingetragen.</p></div></li>
        <li><span className="step-ico"><Check size={18} /></span><div><strong>„Hinzufügen“ tippen</strong><p>Die App startet danach im Vollbild mit eigenem Symbol und funktioniert auch offline.</p></div></li>
      </ol>
    </Sheet>
  );
}

createRoot(document.getElementById('root')).render(<App />);

if (!IS_ARTIFACT && 'serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}
