import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function readAuthTime(token: string): number | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(Buffer.from(normalized, 'base64').toString('utf8')) as { auth_time?: unknown };
    const authTime = Number(claims.auth_time);
    return Number.isFinite(authTime) ? authTime : null;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  // Prevent cross-site form/fetch submissions. The route is same-origin only.
  const origin = request.headers.get('origin');
  if (!origin || origin !== request.nextUrl.origin) {
    return json(403, { error: 'This deletion request must come from the NEXUS APEX site.' });
  }

  const authorization = request.headers.get('authorization') ?? '';
  const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!accessToken) return json(401, { error: 'A recently re-authenticated session is required.' });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) return json(503, { error: 'Account deletion is not configured.' });

  // This is the exact access token returned by signInWithPassword, not a potentially
  // stale cookie session. getUser(token) validates it with Supabase Auth before use.
  const verifier = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: userError } = await verifier.auth.getUser(accessToken);
  if (userError || !user) return json(401, { error: 'Your re-authenticated session could not be verified. Sign in again.' });

  const authTime = readAuthTime(accessToken);
  const now = Math.floor(Date.now() / 1000);
  if (authTime === null || authTime > now + 30 || now - authTime > 5 * 60) {
    return json(401, { error: 'Recent password re-authentication is required. Re-enter your password and try again.' });
  }

  let response: Response;
  try {
    response = await fetch(`${supabaseUrl.replace(/\/$/, '')}/functions/v1/delete-account`, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
      cache: 'no-store',
    });
  } catch {
    return json(502, { error: 'The secure deletion service could not be reached. Your account was not confirmed deleted.' });
  }

  const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (!response.ok || payload?.success !== true) {
    const message = typeof payload?.error === 'string' ? payload.error : 'The secure deletion service did not confirm completion.';
    return json(response.status >= 400 && response.status < 600 ? response.status : 502, { error: message });
  }

  return json(200, { success: true });
}
