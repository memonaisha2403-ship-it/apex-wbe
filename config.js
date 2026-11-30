// PUBLIC configuration only. Safe to publish: the database is protected by Row Level Security.
// NEVER put a secret key (sb_secret_...), a service_role key or any password in this file.
window.APEX_CONFIG = {
  SUPABASE_URL: "https://jybmyboftmlyktxeifgq.supabase.co",              // e.g. "https://abcdefgh.supabase.co"
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_CSmdd8xVTePsbcE4245c8g_mzDKPHgC",  // e.g. "sb_publishable_..."
  TURNSTILE_SITE_KEY: ""         // optional spam protection (Cloudflare Turnstile)
};
