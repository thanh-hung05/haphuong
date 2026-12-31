/**
 * CloudService — Dual Access Router & Edge Function Client
 * - `unlockOrRoute(password)` verifies against `unlock-letter` Edge Function
 *   and supports first-time setup navigation into Server Control Center
 *   when Supabase is not yet configured (or Edge Function is unreachable).
 * - Stores `unlockToken` strictly in RAM.
 */
window.CloudService = (() => {
  'use strict';

  // SHA-256 of salted navigation code ('hny2027-nav:' + code) used ONLY for
  // first-time setup UI navigation before Supabase is connected.
  // Never grants any database, storage, or admin access (Supabase Auth + RLS required).
  const SETUP_NAV_DIGEST = '9d28590c41b26d8cfd02ae482b852f5d2176a2ef5d57ce1ab3dea3b8e2562c80';

  let unlockToken = null;
  let cachedContent = null;

  async function sha256Hex(str) {
    if (!window.crypto?.subtle) return '';
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  async function isSetupNavCode(password) {
    const digest = await sha256Hex(`hny2027-nav:${password}`);
    return digest === SETUP_NAV_DIGEST;
  }

  function getEndpoints() {
    const cfg = window.SupabaseClientFactory.getConfig();
    const base = (cfg.SUPABASE_URL || '').replace(/\/+$/, '');
    return {
      configured: window.SupabaseClientFactory.isConfigured(),
      key: cfg.SUPABASE_PUBLISHABLE_KEY || '',
      slug: cfg.SITE_SLUG || 'happy-new-year-2027',
      musicSourcePref: cfg.MUSIC_SOURCE || 'supabase',
      fallbackAudioSrc: cfg.FALLBACK_AUDIO_SRC || 'assets/happy-new-year.mp3',
      unlockUrl: `${base}/functions/v1/unlock-letter`,
      replyUrl: `${base}/functions/v1/submit-reply`
    };
  }

  function resolveMusicConfig(content, ep) {
    const useSupabase =
      (content?.music_source || ep.musicSourcePref) === 'supabase' && Boolean(content?.music_url);
    return {
      sourceUrl: useSupabase ? content.music_url : ep.fallbackAudioSrc,
      fallbackUrl: ep.fallbackAudioSrc,
      loop: Boolean(content?.music_loop)
    };
  }

  async function unlockOrRoute(password) {
    const ep = getEndpoints();
    const matchesSetupNav = await isSetupNavCode(password);

    // First-time setup: Supabase not configured yet -> allow Server Control Center setup with nav code
    if (!ep.configured) {
      if (matchesSetupNav) {
        return { ok: true, mode: 'admin', setupMode: true };
      }
      return {
        ok: false,
        code: 'NOT_CONFIGURED',
        error: 'Hệ thống chưa được kết nối máy chủ Supabase. Chủ sở hữu có thể vào Server Control Center để cấu hình.'
      };
    }

    try {
      const res = await fetch(ep.unlockUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: ep.key,
          Authorization: `Bearer ${ep.key}`
        },
        body: JSON.stringify({
          password,
          slug: ep.slug
        })
      });

      const data = await res.json().catch(() => ({}));

      // If Edge Function is not deployed yet or misconfigured, still let owner open Server Control Center to fix it
      if ((res.status === 404 || res.status >= 500) && matchesSetupNav) {
        return { ok: true, mode: 'admin', setupMode: true };
      }

      if (!res.ok || !data.ok) {
        return {
          ok: false,
          status: res.status,
          code: data.code || 'UNLOCK_FAILED',
          error: data.error || 'Mật khẩu chưa chính xác, vui lòng thử lại!'
        };
      }

      if (data.mode === 'admin') {
        return { ok: true, mode: 'admin', setupMode: false };
      }

      unlockToken = data.unlockToken || null;
      cachedContent = data.content || null;
      return {
        ok: true,
        mode: 'guest',
        content: cachedContent,
        musicConfig: resolveMusicConfig(cachedContent, ep)
      };
    } catch {
      if (matchesSetupNav) {
        return { ok: true, mode: 'admin', setupMode: true };
      }
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        error: 'Kết nối mạng bị gián đoạn. Vui lòng kiểm tra Internet và thử lại.'
      };
    }
  }

  async function submitReply({ displayName, message }) {
    const ep = getEndpoints();
    if (!ep.configured) {
      return { ok: false, error: 'Chưa cấu hình kết nối Supabase.' };
    }
    if (!unlockToken) {
      return { ok: false, error: 'Phiên mở khóa không hợp lệ. Vui lòng tải lại trang và mở khóa lại.' };
    }

    try {
      const res = await fetch(ep.replyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: ep.key,
          Authorization: `Bearer ${ep.key}`
        },
        body: JSON.stringify({
          unlockToken,
          displayName,
          message
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          error: data.error || 'Không thể gửi lời hồi đáp lúc này. Vui lòng thử lại.'
        };
      }

      return {
        ok: true,
        message: data.message || 'Đã gửi lời nhắn của bạn. Cảm ơn vì đã hồi đáp! ❤️'
      };
    } catch {
      return {
        ok: false,
        error: 'Mạng đang chậm hoặc mất kết nối. Nội dung bạn nhập vẫn được giữ lại để thử gửi lại.'
      };
    }
  }

  function getCachedContent() {
    return cachedContent;
  }

  return {
    unlockOrRoute,
    submitReply,
    getCachedContent
  };
})();
