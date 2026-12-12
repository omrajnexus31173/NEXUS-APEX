import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const MAX_BACKUP_BYTES = 512 * 1024 * 1024;
type SavedObject = { bucket: string; path: string; body: Uint8Array; contentType: string };

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
async function listOwnedObjects(admin: ReturnType<typeof createClient>, bucket: string, ownerId: string): Promise<Array<{ path: string; contentType: string }>> {
  const found: Array<{ path: string; contentType: string }> = [];
  async function walk(folder: string): Promise<void> {
    let offset = 0;
    while (true) {
      const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
      if (error) throw new Error(`Could not inspect private storage bucket ${bucket}.`);
      const entries = data ?? [];
      for (const item of entries) {
        const path = folder ? `${folder}/${item.name}` : item.name;
        if (!folder && item.name !== ownerId) continue;
        if (item.id === null) await walk(path);
        else found.push({ path, contentType: String(item.metadata?.mimetype ?? "application/octet-stream") });
      }
      if (entries.length < 1000) break;
      offset += entries.length;
    }
  }
  await walk("");
  return found;
}
async function restoreObjects(admin: ReturnType<typeof createClient>, objects: SavedObject[]): Promise<boolean> {
  let ok = true;
  for (const object of objects) {
    const { error } = await admin.storage.from(object.bucket).upload(object.path, object.body, { upsert: true, contentType: object.contentType });
    if (error) ok = false;
  }
  return ok;
}

Deno.serve(async (request) => {
  try {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "POST") return json(405, { error: "Method not allowed." });

  const authorization = request.headers.get("Authorization") ?? "";
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!accessToken) return json(401, { error: "Sign in again before deleting your account." });

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !serviceKey || !anonKey) return json(500, { error: "Secure account deletion is not configured." });
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const verifier = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: userError } = await verifier.auth.getUser(accessToken);
  if (userError || !user) return json(401, { error: "Your session could not be verified. Sign in again." });

  // Authentication identity comes only from the signature-verified bearer token.
  // Re-check the entered password against Auth now, scoped to that verified identity.
  let body: { password?: unknown };
  try { body = await request.json(); } catch { return json(400, { error: "Password re-authentication is required." }); }
  if (typeof body.password !== "string" || body.password.length === 0 || !user.email) {
    return json(400, { error: "Enter your account password to confirm deletion." });
  }
  const reauthClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: reauthData, error: reauthError } = await reauthClient.auth.signInWithPassword({ email: user.email, password: body.password });
  if (reauthError || !reauthData.user || reauthData.user.id !== user.id || !reauthData.session) {
    return json(401, { error: "Password re-authentication failed. Check your password and try again." });
  }

  const saved: SavedObject[] = [];
  try {
    const { data: buckets, error: bucketError } = await admin.storage.listBuckets();
    if (bucketError) throw new Error("Could not inspect private storage.");
    const candidates: Array<{ bucket: string; path: string; contentType: string }> = [];
    for (const bucket of buckets ?? []) {
      const objects = await listOwnedObjects(admin, bucket.id, user.id);
      candidates.push(...objects.map((object) => ({ bucket: bucket.id, ...object })));
    }

    let totalBytes = 0;
    for (const object of candidates) {
      const { data, error } = await admin.storage.from(object.bucket).download(object.path);
      if (error || !data) throw new Error("Could not stage all of your private files; nothing has been deleted.");
      const body = new Uint8Array(await data.arrayBuffer());
      totalBytes += body.byteLength;
      if (totalBytes > MAX_BACKUP_BYTES) throw new Error("Your private files exceed the safe deletion staging limit. Contact support to complete deletion safely.");
      saved.push({ ...object, body, contentType: data.type || object.contentType });
    }

    // Stage all bytes first, then remove objects. If a storage or Auth deletion fails,
    // restore the user's files before reporting failure. Database rows remain untouched
    // until the final Auth deletion, whose FK cascades are transactional in Postgres.
    const byBucket = new Map<string, SavedObject[]>();
    for (const object of saved) byBucket.set(object.bucket, [...(byBucket.get(object.bucket) ?? []), object]);
    for (const [bucket, objects] of byBucket) {
      for (let offset = 0; offset < objects.length; offset += 100) {
        const paths = objects.slice(offset, offset + 100).map((object) => object.path);
        const { error } = await admin.storage.from(bucket).remove(paths);
        if (error) {
          const restored = await restoreObjects(admin, saved);
          return json(500, { error: restored ? "Private file removal failed; files were restored and your account is unchanged." : "Private file removal failed and automatic restoration was incomplete. Contact support before retrying." });
        }
      }
    }

    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) {
      const restored = await restoreObjects(admin, saved);
      return json(500, { error: restored ? "Account deletion failed; private files were restored and your account is unchanged." : "Account deletion failed and automatic file restoration was incomplete. Contact support." });
    }
    return json(200, { success: true });
  } catch (error) {
    if (saved.length) {
      const restored = await restoreObjects(admin, saved);
      return json(500, { error: restored ? (error instanceof Error ? error.message : "Deletion could not be completed; files were restored.") : "Deletion could not be completed and file restoration was incomplete. Contact support." });
    }
    return json(500, { error: error instanceof Error ? error.message : "Account deletion could not be completed. Your account is unchanged." });
  }
  } catch (error) {
    return json(500, { error: error instanceof Error ? error.message : "The deletion service encountered an unexpected error." });
  }
});
