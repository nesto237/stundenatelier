-- Stundenatelier: eine Zeile pro importierter Woche (= eine PDF), pro Gerät/Nutzer getrennt.
create table if not exists public.stundenplan_weeks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  week_key    text not null,                 -- z. B. 2026-W49
  data        jsonb not null,                -- erkannte Woche (Lehrkraft, Schule, Einträge)
  source_name text,
  pdf_path    text,                          -- Pfad im Storage-Bucket stundenplan-pdfs
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, week_key)
);
alter table public.stundenplan_weeks enable row level security;

create policy "stundenplan_weeks: eigene lesen"   on public.stundenplan_weeks for select to authenticated using (user_id = auth.uid());
create policy "stundenplan_weeks: eigene anlegen" on public.stundenplan_weeks for insert to authenticated with check (user_id = auth.uid());
create policy "stundenplan_weeks: eigene ändern"  on public.stundenplan_weeks for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "stundenplan_weeks: eigene löschen" on public.stundenplan_weeks for delete to authenticated using (user_id = auth.uid());

-- Original-PDFs: privater Bucket, Ordner = Nutzer-ID
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stundenplan-pdfs', 'stundenplan-pdfs', false, 15728640, array['application/pdf'])
on conflict (id) do nothing;

create policy "stundenplan-pdfs: eigene lesen"   on storage.objects for select to authenticated using (bucket_id = 'stundenplan-pdfs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "stundenplan-pdfs: eigene hochladen" on storage.objects for insert to authenticated with check (bucket_id = 'stundenplan-pdfs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "stundenplan-pdfs: eigene ändern"  on storage.objects for update to authenticated using (bucket_id = 'stundenplan-pdfs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "stundenplan-pdfs: eigene löschen" on storage.objects for delete to authenticated using (bucket_id = 'stundenplan-pdfs' and (storage.foldername(name))[1] = auth.uid()::text);
