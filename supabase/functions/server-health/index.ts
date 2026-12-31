// Supabase Edge Function: server-health
// Non-sensitive runtime check for TEST SERVER CONNECTION in Server Control Center.
// Returns boolean flags indicating whether Edge Functions & required secrets are configured.
// Never returns any secret value, password, or private data.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const hasUrl = Boolean(Deno.env.get('SUPABASE_URL'));
  const hasServiceRole = Boolean(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
  const hasSitePassword = Boolean(Deno.env.get('SITE_PASSWORD'));
  const hasTokenSecret = Boolean(Deno.env.get('UNLOCK_TOKEN_SECRET'));
  const hasAdminCode = Boolean(Deno.env.get('ADMIN_ACCESS_CODE'));

  return new Response(
    JSON.stringify({
      ok: true,
      edge_runtime: 'active',
      secrets_ready: {
        site_password: hasSitePassword,
        unlock_token_secret: hasTokenSecret,
        admin_access_code: hasAdminCode,
        supabase_env: hasUrl && hasServiceRole
      },
      checked_at: new Date().toISOString()
    }),
    {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' }
    }
  );
});
