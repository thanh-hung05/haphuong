/**
 * CloudService — Dual Access Router & Edge Function Client
 * - Sends ONLY `apikey` Publishable Key (no Bearer token header with Publishable Key).
 * - Handles HTTP 400, 401, 403, 404, 429, 500, CORS, and network errors distinctly.
 * - Stores `unlockToken` strictly in RAM (never in localStorage or URL).
 */
window.CloudService = (() => {
  'use strict';

  // SHA-256 of salted navigation code ('hny2027-nav:' + code) used ONLY for
  // first-time setup UI navigation before Supabase is connected.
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
      base,
      configured: window.SupabaseClientFactory.isConfigured(),
      key: cfg.SUPABASE_PUBLISHABLE_KEY || '',
      slug: cfg.SITE_SLUG || 'happy-new-year-2027',
      musicSourcePref: cfg.MUSIC_SOURCE || 'supabase',
      fallbackAudioSrc: cfg.FALLBACK_AUDIO_SRC || 'assets/happy-new-year.mp3',
      unlockUrl: `${base}/functions/v1/unlock-letter`,
      replyUrl: `${base}/functions/v1/submit-reply`
    };
  }

  async function isSupabaseReachable(ep) {
    try {
      const res = await fetch(`${ep.base}/auth/v1/health`, {
        method: 'GET',
        headers: { apikey: ep.key }
      });
      return res.ok;
    } catch {
      return false;
    }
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

  function mapUnlockHttpError(status, data) {
    if (status === 400) {
      return {
        ok: false,
        status,
        code: data?.code || 'BAD_REQUEST',
        retryable: false,
        error: data?.error || 'Dữ liệu mật khẩu chưa hợp lệ. Vui lòng kiểm tra lại.'
      };
    }
    if (status === 401) {
      if (data?.code === 'INVALID_PASSWORD') {
        return {
          ok: false,
          status,
          code: 'INVALID_PASSWORD',
          retryable: false,
          error: data.error || 'Mật khẩu chưa chính xác, vui lòng thử lại!'
        };
      }
      return {
        ok: false,
        status,
        code: 'GATEWAY_UNAUTHORIZED',
        retryable: true,
        error: 'Máy chủ từ chối xác thực (HTTP 401). Kiểm tra deploy --no-verify-jwt hoặc Publishable Key.'
      };
    }
    if (status === 403) {
      return {
        ok: false,
        status,
        code: data?.code || 'FORBIDDEN',
        retryable: false,
        error: data?.error || 'Tấm thiệp hiện đang tạm ẩn để chủ sở hữu chỉnh sửa.'
      };
    }
    if (status === 404) {
      return {
        ok: false,
        status,
        code: data?.code || 'NOT_FOUND',
        retryable: true,
        error: data?.error || 'Không tìm thấy Edge Function unlock-letter trên máy chủ (HTTP 404).'
      };
    }
    if (status === 429) {
      return {
        ok: false,
        status,
        code: data?.code || 'RATE_LIMITED',
        retryable: true,
        error: data?.error || 'Bạn đã thử nhiều lần. Vui lòng đợi một lát rồi thử lại nhé.'
      };
    }
    return {
      ok: false,
      status,
      code: data?.code || 'SERVER_ERROR',
      retryable: true,
      error: data?.error || `Máy chủ Supabase đang gặp sự cố (HTTP ${status}). Vui lòng thử lại.`
    };
  }

  function mapReplyHttpError(status, data) {
    if (status === 400) {
      return data?.error || 'Nội dung hồi đáp chưa hợp lệ. Vui lòng kiểm tra lại.';
    }
    if (status === 401) {
      return data?.error || 'Phiên mở khóa không hợp lệ hoặc đã hết hạn. Vui lòng tải lại trang và mở khóa lại.';
    }
    if (status === 403) {
      return data?.error || 'Không có quyền gửi lời hồi đáp lúc này (HTTP 403).';
    }
    if (status === 404) {
      return 'Edge Function submit-reply chưa được triển khai trên Supabase (HTTP 404).';
    }
    if (status === 429) {
      return data?.error || 'Bạn vừa gửi lời nhắn trước đó, hãy đợi vài giây rồi thử lại nhé.';
    }
    return data?.error || `Máy chủ gặp lỗi khi lưu hồi đáp (HTTP ${status}). Nội dung của bạn vẫn được giữ nguyên.`;
  }

  async function unlockOrRoute(password) {
    const ep = getEndpoints();
    const matchesSetupNav = await isSetupNavCode(password);

    if (!ep.configured) {
      if (matchesSetupNav) {
        return { ok: true, mode: 'admin', setupMode: true };
      }
      return {
        ok: false,
        code: 'NOT_CONFIGURED',
        retryable: false,
        error: 'Website chưa được cấu hình kết nối Supabase. Chủ sở hữu cần hoàn tất cài đặt trước.'
      };
    }

    try {
      const res = await fetch(ep.unlockUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: ep.key
        },
        body: JSON.stringify({
          password,
          slug: ep.slug
        })
      });

      const data = await res.json().catch(() => ({}));

      // Allow owner to open Server Control Center to diagnose undeployed/misconfigured Edge Functions
      if (matchesSetupNav && (res.status === 404 || res.status >= 500 || (res.status === 401 && !data?.code))) {
        return { ok: true, mode: 'admin', setupMode: true };
      }

      if (!res.ok || !data.ok) {
        return mapUnlockHttpError(res.status, data);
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
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isOffline) {
        return {
          ok: false,
          code: 'OFFLINE',
          retryable: true,
          error: 'Thiết bị đang ngoại tuyến. Vui lòng bật kết nối mạng rồi nhấn Thử lại.'
        };
      }
      const apiReachable = await isSupabaseReachable(ep);
      return {
        ok: false,
        code: apiReachable ? 'EDGE_FUNCTION_UNAVAILABLE' : 'NETWORK_ERROR',
        retryable: true,
        error: apiReachable
          ? 'Đã kết nối Supabase, nhưng Edge Function unlock-letter chưa được deploy hoặc chưa tắt Verify JWT (--no-verify-jwt).'
          : 'Không thể kết nối tới máy chủ Supabase. Vui lòng kiểm tra mạng Internet hoặc Project URL.'
      };
    }
  }

  async function submitReply({ displayName, message }) {
    const ep = getEndpoints();
    if (!ep.configured) {
      return { ok: false, retryable: false, error: 'Chưa cấu hình kết nối Supabase.' };
    }
    if (!unlockToken) {
      return {
        ok: false,
        retryable: false,
        error: 'Phiên mở khóa không hợp lệ. Vui lòng tải lại trang và mở khóa lại.'
      };
    }

    try {
      const res = await fetch(ep.replyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: ep.key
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
          status: res.status,
          retryable: res.status === 429 || res.status >= 500 || res.status === 404,
          error: mapReplyHttpError(res.status, data)
        };
      }

      return {
        ok: true,
        message: data.message || 'Đã gửi lời nhắn của bạn. Cảm ơn vì đã hồi đáp! ❤️'
      };
    } catch {
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      return {
        ok: false,
        retryable: true,
        error: isOffline
          ? 'Thiết bị đang mất mạng. Nội dung của bạn vẫn được giữ lại, hãy thử gửi lại khi có mạng.'
          : 'Không thể kết nối tới submit-reply (kiểm tra deploy Edge Function / CORS). Nội dung của bạn vẫn được giữ lại.'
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
