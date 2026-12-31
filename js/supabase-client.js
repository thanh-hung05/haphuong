/**
 * Singleton Supabase Client Initializer
 * Uses only public SUPABASE_URL & SUPABASE_PUBLISHABLE_KEY from config.js.
 */
window.SupabaseClientFactory = (() => {
  'use strict';

  let instance = null;

  function getConfig() {
    return window.APP_CONFIG || {};
  }

  function isConfigured() {
    const cfg = getConfig();
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_PUBLISHABLE_KEY) return false;
    if (cfg.SUPABASE_URL.includes('YOUR_SUPABASE_PROJECT_URL')) return false;
    if (cfg.SUPABASE_PUBLISHABLE_KEY.includes('YOUR_SUPABASE_PUBLISHABLE_KEY')) return false;
    try {
      const parsed = new URL(cfg.SUPABASE_URL);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  function getClient() {
    if (instance) return instance;
    if (!isConfigured() || !window.supabase || typeof window.supabase.createClient !== 'function') {
      return null;
    }
    const cfg = getConfig();
    instance = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
      }
    });
    return instance;
  }

  return {
    getConfig,
    isConfigured,
    getClient
  };
})();
