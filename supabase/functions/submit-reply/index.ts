// Supabase Edge Function: submit-reply
// Verifies HMAC-SHA256 unlockToken, validates & sanitizes display_name & message,
// applies basic rate limiting, and persists into public.guest_replies.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const MAX_NAME_LENGTH = 40;
const MAX_MESSAGE_LENGTH = 1000;
const REPLY_COOLDOWN_SECONDS = 15;

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' }
  });
}

function fromBase64Url(b64u: string): Uint8Array {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64u.length / 4) * 4, '=');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function verifyUnlockToken(token: string, secret: string): Promise<{ slug: string; exp: number } | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const expectedSig = await crypto.subtle.sign('HMAC', key, enc.encode(payloadB64));
  const expectedB64 = toBase64Url(new Uint8Array(expectedSig));
  if (expectedB64 !== sigB64) return null;

  try {
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64)));
    if (!parsed || typeof parsed.slug !== 'string' || typeof parsed.exp !== 'number') return null;
    if (Math.floor(Date.now() / 1000) > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function sanitizeText(input: string): string {
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const tokenSecret = Deno.env.get('UNLOCK_TOKEN_SECRET');

    if (!supabaseUrl || !serviceRoleKey || !tokenSecret) {
      return jsonResponse({ ok: false, error: 'Server secrets are not configured.' }, 500);
    }

    const body = await req.json().catch(() => null);
    const unlockToken = typeof body?.unlockToken === 'string' ? body.unlockToken.trim() : '';
    const rawName = typeof body?.displayName === 'string' ? body.displayName : '';
    const rawMessage = typeof body?.message === 'string' ? body.message : '';

    if (!unlockToken) {
      return jsonResponse({ ok: false, error: 'Phiên mở khóa không hợp lệ. Vui lòng mở khóa thiệp trước.' }, 401);
    }

    const tokenData = await verifyUnlockToken(unlockToken, tokenSecret);
    if (!tokenData) {
      return jsonResponse({ ok: false, error: 'Phiên mở khóa đã hết hạn. Vui lòng tải lại trang và mở khóa lại.' }, 401);
    }

    const displayName = sanitizeText(rawName).slice(0, MAX_NAME_LENGTH) || 'Hà Phương';
    const message = sanitizeText(rawMessage);

    if (!message) {
      return jsonResponse({ ok: false, error: 'Vui lòng nhập lời hồi đáp trước khi gửi nhé.' }, 400);
    }
    if (message.length > MAX_MESSAGE_LENGTH) {
      return jsonResponse({ ok: false, error: `Lời nhắn tối đa ${MAX_MESSAGE_LENGTH} ký tự.` }, 400);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    // Rate-limit reply submissions per IP hash
    const rawIp =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('cf-connecting-ip') ||
      'unknown';
    const rateKey = await sha256Hex(`reply:${tokenData.slug}:${rawIp}:${tokenSecret.slice(0, 8)}`);

    const { data: rateRow } = await supabaseAdmin
      .from('unlock_attempts')
      .select('last_attempt_at')
      .eq('identifier_hash', rateKey)
      .maybeSingle();

    const now = new Date();
    if (rateRow?.last_attempt_at) {
      const elapsedSec = (now.getTime() - new Date(rateRow.last_attempt_at).getTime()) / 1000;
      if (elapsedSec < REPLY_COOLDOWN_SECONDS) {
        const waitSec = Math.ceil(REPLY_COOLDOWN_SECONDS - elapsedSec);
        return jsonResponse(
          { ok: false, error: `Bạn vừa gửi một lời nhắn rồi, hãy đợi ${waitSec} giây nữa nhé.` },
          429
        );
      }
    }

    const { error: insertErr } = await supabaseAdmin.from('guest_replies').insert({
      site_slug: tokenData.slug,
      display_name: displayName,
      message,
      status: 'new'
    });

    if (insertErr) {
      return jsonResponse({ ok: false, error: 'Không thể lưu lời nhắn lên đám mây. Vui lòng thử lại.' }, 500);
    }

    await supabaseAdmin.from('unlock_attempts').upsert(
      {
        identifier_hash: rateKey,
        failed_attempts: 0,
        last_attempt_at: now.toISOString(),
        blocked_until: null,
        expires_at: new Date(now.getTime() + 60 * 60 * 1000).toISOString()
      },
      { onConflict: 'identifier_hash' }
    );

    return jsonResponse({
      ok: true,
      message: 'Đã gửi lời nhắn của bạn. Cảm ơn vì đã hồi đáp! ❤️'
    });
  } catch (_) {
    return jsonResponse({ ok: false, error: 'Đã xảy ra lỗi khi gửi hồi đáp.' }, 500);
  }
});
