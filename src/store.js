// Lokale Ablage (IndexedDB, offline) + Abgleich mit Supabase (anonymes Konto pro Gerät).
import { SUPABASE_URL, SUPABASE_KEY, IS_ARTIFACT } from './config.js';

const DB_NAME = 'stundenatelier';
const memory = { weeks: new Map(), pdfs: new Map() };
let dbPromise;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          req.result.createObjectStore('weeks');
          req.result.createObjectStore('pdfs');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

async function tx(store, mode, fn) {
  const db = await openDb();
  if (!db) return fn(null);
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const result = fn(t.objectStore(store));
    t.oncomplete = () => resolve(result?.result ?? result);
    t.onerror = () => reject(t.error);
  });
}

export const local = {
  async allWeeks() {
    const db = await openDb();
    if (!db) return [...memory.weeks.values()];
    return new Promise((resolve) => {
      const req = db.transaction('weeks').objectStore('weeks').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  },
  async putWeek(week) {
    memory.weeks.set(week.key, week);
    await tx('weeks', 'readwrite', (s) => s?.put(week, week.key));
  },
  async deleteWeek(key) {
    memory.weeks.delete(key);
    memory.pdfs.delete(key);
    await tx('weeks', 'readwrite', (s) => s?.delete(key));
    await tx('pdfs', 'readwrite', (s) => s?.delete(key));
  },
  async putPdf(key, bytes) {
    memory.pdfs.set(key, bytes);
    await tx('pdfs', 'readwrite', (s) => s?.put(bytes, key));
  },
  async getPdf(key) {
    if (memory.pdfs.has(key)) return memory.pdfs.get(key);
    const db = await openDb();
    if (!db) return null;
    return new Promise((resolve) => {
      const req = db.transaction('pdfs').objectStore('pdfs').get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  },
  async clear() {
    memory.weeks.clear();
    memory.pdfs.clear();
    await tx('weeks', 'readwrite', (s) => s?.clear());
    await tx('pdfs', 'readwrite', (s) => s?.clear());
  },
};

// ---------- Cloud ----------
// Konten: Benutzername wird intern zu <name>@example.com, das Passwort bekommt ein festes Präfix
// (Supabase verlangt mind. 6 Zeichen). Ohne Anmeldung gibt es ein anonymes Gerätekonto.
const toEmail = (user) => `${user.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '')}@example.com`;
const toPassword = (pass) => `stundenatelier:${pass}`;

let clientPromise;
async function client() {
  if (IS_ARTIFACT) return null;
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js')
      .then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, storageKey: 'stundenatelier-auth' } }))
      .catch((e) => { clientPromise = null; throw e; });
  }
  return clientPromise;
}

async function uid(sb) {
  const { data } = await sb.auth.getSession();
  if (!data.session) throw new Error('Nicht angemeldet');
  return data.session.user.id;
}

const withTimeout = (p, ms = 12000) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('Zeitüberschreitung')), ms))]);

const toProfile = (user) => user && ({
  id: user.id,
  anonymous: !!user.is_anonymous,
  name: user.user_metadata?.display_name || '',
  short: user.user_metadata?.short || '',
  username: user.email ? user.email.split('@')[0] : '',
});

export const auth = {
  enabled: !IS_ARTIFACT,
  async current() {
    const sb = await client();
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return toProfile(data.session?.user);
  },
  async signIn(user, pass) {
    const sb = await withTimeout(client());
    const { data, error } = await withTimeout(sb.auth.signInWithPassword({ email: toEmail(user), password: toPassword(pass) }));
    if (error) throw new Error(/invalid/i.test(error.message) ? 'Benutzername oder Passwort ist falsch.' : error.message);
    return toProfile(data.user);
  },
  async guest() {
    const sb = await withTimeout(client());
    // Vorhandenes Gastkonto weiterverwenden, damit die Gast-Daten erhalten bleiben
    const { data: cur } = await sb.auth.getSession();
    if (cur.session?.user?.is_anonymous) return toProfile(cur.session.user);
    const { data, error } = await withTimeout(sb.auth.signInAnonymously());
    if (error) throw error;
    return toProfile(data.user);
  },
  async signOut() {
    const sb = await client();
    if (sb) await sb.auth.signOut().catch(() => {});
  },
};

export const cloud = {
  enabled: !IS_ARTIFACT,
  async pull(expectId) {
    const sb = await withTimeout(client());
    if (!sb) return null;
    const me = await uid(sb);
    if (expectId && me !== expectId) throw new Error('Konto gewechselt');
    const { data, error } = await withTimeout(sb.from('stundenplan_weeks').select('week_key,data,pdf_path,updated_at'));
    if (error) throw error;
    return data.map((r) => ({ ...r.data, key: r.week_key, pdfPath: r.pdf_path, syncedAt: r.updated_at }));
  },
  async push(week, pdfBytes, expectId) {
    const sb = await withTimeout(client());
    if (!sb) return null;
    const id = await uid(sb);
    if (expectId && id !== expectId) throw new Error('Konto gewechselt');
    let pdfPath = week.pdfPath || null;
    if (pdfBytes) {
      pdfPath = `${id}/${week.key}.pdf`;
      const { error } = await withTimeout(sb.storage.from('stundenplan-pdfs').upload(pdfPath, new Blob([pdfBytes], { type: 'application/pdf' }), { upsert: true, contentType: 'application/pdf' }), 30000);
      if (error) throw error;
    }
    const { pdfPath: _p, syncedAt: _s, pdfDirty: _d, ...data } = week;
    const now = new Date().toISOString();
    const { error } = await withTimeout(sb.from('stundenplan_weeks').upsert(
      { week_key: week.key, data, source_name: week.source?.name || null, pdf_path: pdfPath, updated_at: now },
      { onConflict: 'user_id,week_key' },
    ));
    if (error) throw error;
    return { pdfPath, syncedAt: now };
  },
  async remove(week) {
    const sb = await withTimeout(client());
    if (!sb) return;
    if (week.pdfPath) await sb.storage.from('stundenplan-pdfs').remove([week.pdfPath]);
    const { error } = await sb.from('stundenplan_weeks').delete().eq('week_key', week.key);
    if (error) throw error;
  },
  async downloadPdf(path) {
    const sb = await withTimeout(client());
    if (!sb || !path) return null;
    const { data, error } = await withTimeout(sb.storage.from('stundenplan-pdfs').download(path), 30000);
    if (error) throw error;
    return new Uint8Array(await data.arrayBuffer());
  },
};
