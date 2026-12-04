// Öffentliche Supabase-Konfiguration (Publishable Key ist für den Browser gedacht; Schutz über RLS).
export const SUPABASE_URL = 'https://knoripjggbsknysaxlsn.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_2ehYLEu825bFCxRW8tks1g_UHuOrjAk';
export const IS_ARTIFACT = import.meta.env.VITE_TARGET === 'artifact';
