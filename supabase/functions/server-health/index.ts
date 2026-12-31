// Supabase Edge Function: server-health
// Verifies Database connectivity, health_check() RPC, required tables, Storage bucket,
// and server secrets readiness — returning ONLY non-sensitive boolean flags & safe diagnostics.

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
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function jsonResponse(req: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      'Content-Type': 'application/json; charset=utf-8'
    }
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders(req) });
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    return jsonResponse(req, { ok: false, error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const hasSitePassword = Boolean(Deno.env.get('SITE_PASSWORD'));
  const hasTokenSecret = Boolean(Deno.env.get('UNLOCK_TOKEN_SECRET'));
  const hasAdminCode = Boolean(Deno.env.get('ADMIN_ACCESS_CODE'));

  const secretsReady = {
    site_password: hasSitePassword,
    unlock_token_secret: hasTokenSecret,
    admin_access_code: hasAdminCode,
    supabase_env: Boolean(supabaseUrl && serviceRoleKey)
  };

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(
      req,
      {
        ok: false,
        edge_runtime: 'active',
        database_ready: false,
        storage_ready: false,
        error_type: 'config_error',
        error: 'Missing Supabase server environment variables.',
        secrets_ready: secretsReady,
        checked_at: new Date().toISOString()
      },
      500
    );
  }

  try {
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const { data: hc, error: hcErr } = await supabaseAdmin.rpc('health_check');
    let databaseReady = false;
    let tables: Record<string, boolean> | null = null;
    let rlsEnabledTables = 0;
    let dbErrorType: string | null = null;
    let dbErrorMessage: string | null = null;

    if (hcErr) {
      dbErrorType = hcErr.code === '42501' ? 'permission_error' : 'service_error';
      dbErrorMessage = hcErr.code === '42501'
        ? 'Permission denied executing health_check RPC.'
        : 'health_check RPC unavailable or database query failed.';
    } else if (hc && typeof hc === 'object') {
      const hcObj = hc as Record<string, unknown>;
      databaseReady = Boolean(hcObj.ok);
      tables = (hcObj.tables as Record<string, boolean>) || null;
      rlsEnabledTables = Number(hcObj.rls_enabled_tables || 0);
      if (!databaseReady) {
        dbErrorType = 'schema_incomplete';
        dbErrorMessage = 'One or more required tables are missing.';
      }
    }

    const { data: bucketData, error: bucketErr } = await supabaseAdmin.storage.getBucket('new-year-media');
    let storageReady = false;
    let storageErrorType: string | null = null;
    let storageErrorMessage: string | null = null;

    if (bucketErr) {
      const msg = String(bucketErr.message || '').toLowerCase();
      storageErrorType = msg.includes('permission') || msg.includes('unauthorized') ? 'permission_error' : 'service_error';
      storageErrorMessage = 'Storage bucket new-year-media not found or inaccessible.';
    } else if (bucketData) {
      storageReady = true;
    }

    const allServicesOk = databaseReady && storageReady && hasSitePassword && hasTokenSecret;

    return jsonResponse(req, {
      ok: allServicesOk,
      edge_runtime: 'active',
      database_ready: databaseReady,
      tables,
      rls_enabled_tables: rlsEnabledTables,
      storage_ready: storageReady,
      storage_public: bucketData ? Boolean(bucketData.public) : null,
      diagnostics: {
        db_error_type: dbErrorType,
        db_error_message: dbErrorMessage,
        storage_error_type: storageErrorType,
        storage_error_message: storageErrorMessage
      },
      secrets_ready: secretsReady,
      checked_at: new Date().toISOString()
    });
  } catch (_) {
    return jsonResponse(
      req,
      {
        ok: false,
        edge_runtime: 'active',
        database_ready: false,
        storage_ready: false,
        error_type: 'service_error',
        error: 'Internal error running server-health diagnostics.',
        secrets_ready: secretsReady,
        checked_at: new Date().toISOString()
      },
      500
    );
  }
});
