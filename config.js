/**
 * Public frontend configuration for GitHub Pages.
 * IMPORTANT: Only place your Supabase Project URL and Publishable (anon) Key here.
 * NEVER put private admin keys or SITE_PASSWORD in this file.
 */
window.APP_CONFIG = {
  SUPABASE_URL: 'YOUR_SUPABASE_PROJECT_URL',
  SUPABASE_PUBLISHABLE_KEY: 'YOUR_SUPABASE_PUBLISHABLE_KEY',

  SITE_SLUG: 'happy-new-year-2027',

  // 'supabase' (Signed URL from Storage bucket) or 'github' (assets/happy-new-year.mp3)
  MUSIC_SOURCE: 'supabase',
  FALLBACK_AUDIO_SRC: 'assets/happy-new-year.mp3',

  SITE_MODE: 'production'
};
