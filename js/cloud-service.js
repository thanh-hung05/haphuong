/**
 * CloudService — Communicates with Supabase Edge Functions (`unlock-letter` & `submit-reply`).
 * Keeps unlockToken strictly in memory (never in localStorage or sessionStorage).
 */
window.CloudService = (() => {
  'use strict';

  let unlockToken = null;
  let cachedContent = null;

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

  async function unlockLetter(password) {
    const ep = getEndpoints();
    if (!ep.configured) {
      return {
        ok: false,
        code: 'NOT_CONFIGURED',
        error: 'Website chưa được kết nối Supabase (vui lòng điền SUPABASE_URL và SUPABASE_PUBLISHABLE_KEY trong config.js).'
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
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          status: res.status,
          code: data.code || 'UNLOCK_FAILED',
          error: data.error || 'Không thể mở khóa lúc này. Vui lòng thử lại.'
        };
      }

      unlockToken = data.unlockToken || null;
      cachedContent = data.content || null;
      return {
        ok: true,
        content: cachedContent,
        musicConfig: resolveMusicConfig(cachedContent, ep)
      };
    } catch {
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        error: 'Kết nối mạng bị gián đoạn. Vui lòng kiểm tra Internet và thử lại.'
      };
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

  async function submitReply({ displayName, message }) {
    const ep = getEndpoints();
    if (!ep.configured) {
      return { ok: false, error: 'Chưa cấu hình kết nối Supabase trong config.js.' };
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
    unlockLetter,
    submitReply,
    getCachedContent
  };
})();
