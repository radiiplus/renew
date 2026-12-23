import { createClient } from '@supabase/supabase-js';

/** Optional persistence client. SQLite remains the local fallback until the
 * Supabase project credentials are configured and the repository migration is run. */
export function supabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
