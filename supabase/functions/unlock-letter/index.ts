// Supabase Edge Function: unlock-letter
// Dual Access Router (Server-side verification):
// - SITE_PASSWORD (guest mode) -> verifies password, rate-limits via unlock_attempts,
//   fetches private site_content, creates Signed URL for private audio, issues HMAC unlockToken.
// - ADMIN_ACCESS_CODE (admin navigation) -> returns { ok: true, mode: 'admin' }.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

function isAllowedOrigin(origin: string): boolean {
  if (origin === 'https://thanh-hung05.github.io') return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  const allowedOrigin = isAllowedOrigin(origin) ? origin : 'https://thanh-hung05.github.io';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

const MAX_FAILED_ATTEMPTS = 5;
const BLOCK_MINUTES = 5;
const TOKEN_TTL_SECONDS = 60 * 60 * 4;
const SIGNED_AUDIO_TTL_SECONDS = 60 * 60 * 2;

function jsonResponse(req: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      'Content-Type': 'application/json; charset=utf-8'
    }
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data.buffer as ArrayBuffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function signUnlockToken(payload: Record<string, unknown>, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const payloadBytes = enc.encode(JSON.stringify(payload));
  const payloadB64 = toBase64Url(payloadBytes);
  const keyBytes = enc.encode(secret);
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes.buffer as ArrayBuffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const msgBytes = enc.encode(payloadB64);
  const sig = await crypto.subtle.sign('HMAC', key, msgBytes.buffer as ArrayBuffer);
  return `${payloadB64}.${toBase64Url(new Uint8Array(sig))}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const sitePassword = Deno.env.get('SITE_PASSWORD');
    const adminAccessCode = Deno.env.get('ADMIN_ACCESS_CODE');
    const tokenSecret = Deno.env.get('UNLOCK_TOKEN_SECRET');

    if (!supabaseUrl || !serviceRoleKey || !sitePassword || !tokenSecret) {
      return jsonResponse(
        req,
        { ok: false, code: 'SERVER_CONFIG_ERROR', error: 'Server secrets are not configured.' },
        500
      );
    }

    const rawBody: unknown = await req.json().catch(() => null);
    const body = rawBody && typeof rawBody === 'object' ? (rawBody as Record<string, unknown>) : null;
    if (!body) {
      return jsonResponse(req, { ok: false, code: 'INVALID_JSON', error: 'Dữ liệu JSON không hợp lệ.' }, 400);
    }

    const password = typeof body.password === 'string' ? body.password.trim() : '';
    const slug = typeof body.slug === 'string' && body.slug.trim() ? body.slug.trim() : 'happy-new-year-2027';

    if (!password || password.length > 32) {
      return jsonResponse(req, { ok: false, code: 'BAD_INPUT', error: 'Vui lòng nhập mật khẩu hợp lệ.' }, 400);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const rawIp =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('cf-connecting-ip') ||
      'unknown';
    const identifierHash = await sha256Hex(`unlock:${slug}:${rawIp}:${tokenSecret.slice(0, 8)}`);

    await supabaseAdmin
      .from('unlock_attempts')
      .delete()
      .lt('expires_at', new Date().toISOString());

    const { data: attemptRow } = await supabaseAdmin
      .from('unlock_attempts')
      .select('id, failed_attempts, blocked_until, last_attempt_at')
      .eq('identifier_hash', identifierHash)
      .maybeSingle();

    const now = new Date();
    if (attemptRow?.blocked_until && new Date(attemptRow.blocked_until) > now) {
      const retrySeconds = Math.ceil((new Date(attemptRow.blocked_until).getTime() - now.getTime()) / 1000);
      return jsonResponse(
        req,
        {
          ok: false,
          code: 'RATE_LIMITED',
          retryAfterSeconds: retrySeconds,
          error: `Bạn đã thử sai nhiều lần. Vui lòng đợi khoảng ${Math.ceil(retrySeconds / 60)} phút rồi thử lại nhé.`
        },
        429
      );
    }

    if (attemptRow?.last_attempt_at && now.getTime() - new Date(attemptRow.last_attempt_at).getTime() < 650) {
      return jsonResponse(
        req,
        {
          ok: false,
          code: 'TOO_FAST',
          error: 'Bạn thao tác hơi nhanh một chút, thử lại sau giây lát nhé!'
        },
        429
      );
    }

    const isGuestMatch = timingSafeEqual(password, sitePassword);
    const isAdminMatch = Boolean(adminAccessCode) && timingSafeEqual(password, adminAccessCode);

    if (!isGuestMatch && !isAdminMatch) {
      const nextFails = (attemptRow?.failed_attempts ?? 0) + 1;
      const shouldBlock = nextFails >= MAX_FAILED_ATTEMPTS;
      const blockedUntil = shouldBlock
        ? new Date(now.getTime() + BLOCK_MINUTES * 60 * 1000).toISOString()
        : null;

      await supabaseAdmin.from('unlock_attempts').upsert(
        {
          identifier_hash: identifierHash,
          failed_attempts: shouldBlock ? 0 : nextFails,
          ...(attemptRow ? {} : { first_attempt_at: now.toISOString() }),
          last_attempt_at: now.toISOString(),
          blocked_until: blockedUntil,
          expires_at: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()
        },
        { onConflict: 'identifier_hash' }
      );

      return jsonResponse(
        req,
        {
          ok: false,
          code: 'INVALID_PASSWORD',
          remainingAttempts: shouldBlock ? 0 : Math.max(0, MAX_FAILED_ATTEMPTS - nextFails),
          error: shouldBlock
            ? `Hình như chưa đúng rồi. Tạm nghỉ ${BLOCK_MINUTES} phút trước khi thử lại nhé!`
            : 'Mật khẩu chưa chính xác, vui lòng thử lại!'
        },
        401
      );
    }

    if (attemptRow) {
      await supabaseAdmin.from('unlock_attempts').delete().eq('identifier_hash', identifierHash);
    }

    if (isAdminMatch) {
      return jsonResponse(req, {
        ok: true,
        mode: 'admin'
      });
    }

    const { data: content, error: contentErr } = await supabaseAdmin
      .from('site_content')
      .select(
        'slug, recipient_name, sender_name, event_title, event_date, subtitle, greeting, letter_body, signature, secret_note_title, secret_note_body, music_source, music_bucket, music_path, music_loop, is_published, updated_at'
      )
      .eq('slug', slug)
      .maybeSingle();

    if (contentErr) {
      return jsonResponse(
        req,
        { ok: false, code: 'DATABASE_ERROR', error: 'Không thể đọc dữ liệu thiệp từ cơ sở dữ liệu.' },
        500
      );
    }

    if (!content) {
      return jsonResponse(req, { ok: false, code: 'NOT_FOUND', error: 'Không tìm thấy nội dung tấm thiệp.' }, 404);
    }

    if (!content.is_published) {
      return jsonResponse(req, { ok: false, code: 'UNPUBLISHED', error: 'Tấm thiệp hiện đang tạm ẩn để chỉnh sửa.' }, 403);
    }

    let signedMusicUrl: string | null = null;
    if (content.music_source === 'supabase' && content.music_bucket && content.music_path) {
      const { data: signedData } = await supabaseAdmin.storage
        .from(content.music_bucket)
        .createSignedUrl(content.music_path, SIGNED_AUDIO_TTL_SECONDS);

      if (signedData?.signedUrl) {
        signedMusicUrl = signedData.signedUrl;
      }
    }

    const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
    const unlockToken = await signUnlockToken({ slug: content.slug, exp }, tokenSecret);

    return jsonResponse(req, {
      ok: true,
      mode: 'guest',
      unlockToken,
      expiresAt: exp,
      content: {
        slug: content.slug,
        recipient_name: content.recipient_name,
        sender_name: content.sender_name,
        event_title: content.event_title,
        event_date: content.event_date,
        subtitle: content.subtitle,
        greeting: content.greeting,
        letter_body: content.letter_body,
        signature: content.signature,
        secret_note_title: content.secret_note_title,
        secret_note_body: content.secret_note_body,
        music_source: content.music_source,
        music_loop: content.music_loop,
        music_url: signedMusicUrl,
        updated_at: content.updated_at
      }
    });
  } catch (_) {
    return jsonResponse(
      req,
      { ok: false, code: 'INTERNAL_ERROR', error: 'Đã xảy ra lỗi khi xử lý yêu cầu mở khóa.' },
      500
    );
  }
});
