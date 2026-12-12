import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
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

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) return json(503, { error: 'Account deletion is not configured.' });

  const cookieStore = await cookies();
  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() { return cookieStore.getAll(); },
      setAll(values: Array<{ name: string; value: string; options?: import('@supabase/ssr').CookieOptions }>) {
        for (const { name, value, options } of values) cookieStore.set(name, value, options);
      },
    },
  });

  // getUser validates the session against Supabase Auth. Never accept a caller-supplied user ID.
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return json(401, { error: 'Your session could not be verified. Sign in again.' });
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session || session.user.id !== user.id) {
    return json(401, { error: 'Your active session could not be confirmed. Sign in again.' });
  }

  const authTime = readAuthTime(session.access_token);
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
        Authorization: `Bearer ${session.access_token}`,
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
