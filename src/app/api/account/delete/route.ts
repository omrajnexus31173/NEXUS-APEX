import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (!origin || origin !== request.nextUrl.origin) {
    return json(403, { error: 'This deletion request must come from the NEXUS APEX site.' });
  }

  const authorization = request.headers.get('authorization') ?? '';
  const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!accessToken) return json(401, { error: 'Sign in again before deleting your account.' });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) return json(503, { error: 'Account deletion is not configured.' });

  const verifier = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: userError } = await verifier.auth.getUser(accessToken);
  if (userError || !user) return json(401, { error: 'Your session could not be verified. Sign in again.' });

  let body: { password?: unknown };
  try {
    body = await request.json();
  } catch {
    return json(400, { error: 'A password re-authentication is required.' });
  }
  if (typeof body.password !== 'string' || body.password.length === 0) {
    return json(400, { error: 'Enter your account password to confirm deletion.' });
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
      body: JSON.stringify({ password: body.password }),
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
