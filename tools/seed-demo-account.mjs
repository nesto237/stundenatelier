// Legt das Demo-Konto an (Benutzername/Passwort) und lädt die Beispielwochen samt PDFs hinein.
// Aufruf: SUPABASE_SECRET_KEY=... node tools/seed-demo-account.mjs mazlum kop "Herr Kop" KOP [--leer]
// --leer: Konto anlegen bzw. zurücksetzen, aber ohne Wochen (Nutzer importiert die PDFs selbst).
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { parsePdf } from '../src/parser.js';

const cfg = fs.readFileSync(new URL('../src/config.js', import.meta.url), 'utf8');
const URL_ = cfg.match(/SUPABASE_URL = '([^']+)'/)[1];
const PUB = cfg.match(/SUPABASE_KEY = '([^']+)'/)[1];
const SECRET = process.env.SUPABASE_SECRET_KEY;
const empty = process.argv.includes('--leer');
const [username = 'mazlum', pass = 'kop', display = 'Herr Kop', short = 'KOP'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!SECRET) throw new Error('SUPABASE_SECRET_KEY fehlt');
const email = `${username.toLowerCase()}@example.com`;
const password = `stundenatelier:${pass}`;

const admin = createClient(URL_, SECRET, { auth: { persistSession: false } });
const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
const existing = list.users.find((u) => u.email === email);
const meta = { display_name: display, short };
if (existing) await admin.auth.admin.updateUserById(existing.id, { password, user_metadata: meta, email_confirm: true });
else {
  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: meta });
  if (error) throw error;
}

const sb = createClient(URL_, PUB, { auth: { persistSession: false } });
const { data: login, error: le } = await sb.auth.signInWithPassword({ email, password });
if (le) throw le;
const uid = login.user.id;
await sb.from('stundenplan_weeks').delete().eq('user_id', uid);
const { data: stored } = await sb.storage.from('stundenplan-pdfs').list(uid);
if (stored?.length) await sb.storage.from('stundenplan-pdfs').remove(stored.map((f) => `${uid}/${f.name}`));
if (empty) {
  console.log(`Konto „${username}“ ist leer und bereit (Passwort „${pass}“).`);
  process.exit(0);
}
const dir = new URL('../public/beispiele/', import.meta.url);
for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.pdf')).sort()) {
  const bytes = new Uint8Array(fs.readFileSync(new URL(name, dir)));
  const { weeks } = await parsePdf(bytes.slice(), pdfjs, name);
  for (const w of weeks) {
    const path = `${uid}/${w.key}.pdf`;
    const up = await sb.storage.from('stundenplan-pdfs').upload(path, bytes, { upsert: true, contentType: 'application/pdf' });
    if (up.error) throw up.error;
    const now = new Date().toISOString();
    const { error } = await sb.from('stundenplan_weeks').upsert({ week_key: w.key, data: { ...w, updatedAt: now }, source_name: name, pdf_path: path, updated_at: now }, { onConflict: 'user_id,week_key' });
    if (error) throw error;
    console.log(`✓ ${w.key} (${name}) für ${display}`);
  }
}
console.log(`Konto bereit: Benutzername „${username}“, Passwort „${pass}“`);
