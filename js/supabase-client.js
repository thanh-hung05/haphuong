/**
 * Singleton Supabase Client Manager
 * Supports static config.js (for all GitHub Pages visitors) plus optional
 * browser-local setup override saved from Server Control Center.
 * Strictly accepts ONLY Project URL + Publishable/Anon Key.
 */
window.SupabaseClientFactory = (() => {
  'use strict';

  const LOCAL_CONFIG_KEY = 'hny2027_local_server_config';
  let instance = null;
  let activeSignature = '';

  function readLocalOverride() {
    try {
      const raw = localStorage.getItem(LOCAL_CONFIG_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.SUPABASE_URL === 'string' && typeof parsed.SUPABASE_PUBLISHABLE_KEY === 'string') {
        return parsed;
      }
    } catch {
      // Ignore malformed storage
    }
    return null;
  }

  function isUsingLocalOverride() {
    return Boolean(readLocalOverride());
  }

  function getConfig() {
    const base = window.APP_CONFIG || {};
    const override = readLocalOverride();
    if (!override) return { ...base };
    return {
      ...base,
      SUPABASE_URL: override.SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY: override.SUPABASE_PUBLISHABLE_KEY
    };
  }

  function validateUrlFormat(url) {
    if (typeof url !== 'string' || !url.trim()) {
      return { ok: false, error: 'Vui lòng nhập Supabase Project URL.' };
    }
    const clean = url.trim().replace(/\/+$/, '');
    if (clean.includes('YOUR_SUPABASE_PROJECT_URL')) {
      return { ok: false, error: 'Vui lòng thay thế Project URL mẫu bằng URL thật.' };
    }
    try {
      const parsed = new URL(clean);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { ok: false, error: 'Project URL phải bắt đầu bằng https://' };
      }
      return { ok: true, value: clean };
    } catch {
      return { ok: false, error: 'Định dạng Project URL không hợp lệ (ví dụ: https://xyz.supabase.co).' };
    }
  }

  function isServiceRoleJwt(key) {
    const parts = key.split('.');
    if (parts.length !== 3) return false;
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(parts[1].length / 4) * 4, '=');
      const payload = JSON.parse(atob(b64));
      return payload && (payload.role === 'service_role' || payload.role === 'supabase_admin');
    } catch {
      return false;
    }
  }

  function validatePublishableKey(key) {
    if (typeof key !== 'string' || !key.trim()) {
      return { ok: false, error: 'Vui lòng nhập Publishable Key.' };
    }
    const clean = key.trim();
    if (clean.includes('YOUR_SUPABASE_PUBLISHABLE_KEY')) {
      return { ok: false, error: 'Vui lòng thay thế Publishable Key mẫu bằng khóa công khai thật.' };
    }
    if (clean.startsWith('sb_secret_')) {
      return {
        ok: false,
        error: 'Tuyệt đối không dùng Secret Key ở frontend! Chỉ nhập Publishable Key (sb_publishable_... hoặc anon key).'
      };
    }
    if (isServiceRoleJwt(clean)) {
      return {
        ok: false,
        error: 'Phát hiện khóa đặc quyền server! Tuyệt đối không nhập khóa quản trị bí mật vào trình duyệt.'
      };
    }
    if (clean.length < 20) {
      return { ok: false, error: 'Publishable Key có vẻ quá ngắn hoặc chưa đúng định dạng.' };
    }
    return { ok: true, value: clean };
  }

  function isConfigured() {
    const cfg = getConfig();
    return validateUrlFormat(cfg.SUPABASE_URL).ok && validatePublishableKey(cfg.SUPABASE_PUBLISHABLE_KEY).ok;
  }

  function createTempClient(url, key) {
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      return null;
    }
    return window.supabase.createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
  }

  function getClient() {
    if (!isConfigured() || !window.supabase || typeof window.supabase.createClient !== 'function') {
      return null;
    }
    const cfg = getConfig();
    const sig = `${cfg.SUPABASE_URL}|${cfg.SUPABASE_PUBLISHABLE_KEY}`;
    if (instance && activeSignature === sig) {
      return instance;
    }
    instance = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
      }
    });
    activeSignature = sig;
    return instance;
  }

  function setLocalConfig({ SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY }) {
    const uCheck = validateUrlFormat(SUPABASE_URL);
    const kCheck = validatePublishableKey(SUPABASE_PUBLISHABLE_KEY);
    if (!uCheck.ok) return uCheck;
    if (!kCheck.ok) return kCheck;

    localStorage.setItem(
      LOCAL_CONFIG_KEY,
      JSON.stringify({
        SUPABASE_URL: uCheck.value,
        SUPABASE_PUBLISHABLE_KEY: kCheck.value,
        savedAt: new Date().toISOString()
      })
    );
    resetClient();
    return { ok: true };
  }

  function clearLocalConfig() {
    try {
      localStorage.removeItem(LOCAL_CONFIG_KEY);
    } catch {
      // ignore
    }
    resetClient();
  }

  function resetClient() {
    instance = null;
    activeSignature = '';
  }

  function generateConfigJsContent({ SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY }) {
    const cfg = getConfig();
    const safeUrl = (SUPABASE_URL || '').trim().replace(/\/+$/, '');
    const safeKey = (SUPABASE_PUBLISHABLE_KEY || '').trim();
    return [
      '/**',
      ' * Generated by Server Control Center — Happy New Year 2027',
      ' * Only contains public Supabase URL and Publishable Key.',
      ' */',
      'window.APP_CONFIG = {',
      `  SUPABASE_URL: ${JSON.stringify(safeUrl)},`,
      `  SUPABASE_PUBLISHABLE_KEY: ${JSON.stringify(safeKey)},`,
      `  SITE_SLUG: ${JSON.stringify(cfg.SITE_SLUG || 'happy-new-year-2027')},`,
      `  MUSIC_SOURCE: ${JSON.stringify(cfg.MUSIC_SOURCE || 'supabase')},`,
      `  FALLBACK_AUDIO_SRC: ${JSON.stringify(cfg.FALLBACK_AUDIO_SRC || 'assets/happy-new-year.mp3')},`,
      `  SITE_MODE: ${JSON.stringify(cfg.SITE_MODE || 'production')}`,
      '};',
      ''
    ].join('\n');
  }

  return {
    getConfig,
    isUsingLocalOverride,
    isConfigured,
    validateUrlFormat,
    validatePublishableKey,
    createTempClient,
    getClient,
    setLocalConfig,
    clearLocalConfig,
    resetClient,
    generateConfigJsContent
  };
})();
