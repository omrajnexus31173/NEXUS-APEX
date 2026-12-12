'use client';

import { useState } from 'react';
import { AlertTriangle, LoaderCircle, LogOut, ShieldAlert, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { clearLocalWorkspace, deleteRegisteredAccount } from '@/lib/accountLifecycle';

export default function AccountDangerZone({ userId, email, guest, onLogout, onAccountDeleted }: { userId: string | null; email: string; guest: boolean; onLogout: () => void; onAccountDeleted: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function close() {
    if (busy) return;
    setOpen(false);
    setConfirmation('');
    setPassword('');
    setError('');
  }

  async function requestServerDeletion(accessToken: string): Promise<{ success: boolean; error?: unknown }> {
    let response: Response;
    try {
      response = await fetch('/api/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: '{}',
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } catch {
      return { success: false, error: new Error('Could not reach the secure deletion route. Your account remains active.') };
    }
    const payload = await response.json().catch(() => null) as { success?: boolean; error?: string } | null;
    if (!response.ok) {
      return { success: false, error: new Error(`${payload?.error ?? 'Secure account deletion failed.'} (HTTP ${response.status})`) };
    }
    if (payload?.success !== true) {
      return { success: false, error: new Error(payload?.error ?? 'The deletion service did not confirm completion.') };
    }
    return { success: true };
  }

  async function deleteAccount() {
    if (busy || confirmation !== 'DELETE') return;
    setBusy(true);
    setError('');
    if (guest) {
      try {
        clearLocalWorkspace(localStorage);
        onAccountDeleted('Guest data was permanently deleted from this device.');
      } catch {
        setError('Local guest data could not be fully removed. Please retry.');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!userId) {
      setError('Your account session could not be verified. Sign in again before deleting.');
      setBusy(false);
      return;
    }
    if (!supabase) {
      setError('Secure account deletion is unavailable. Please try again later.');
      setBusy(false);
      return;
    }
    const client = supabase;
    if (!email || !password) {
      setError('Enter your account password to re-authenticate before deletion.');
      setBusy(false);
      return;
    }
    try {
      await deleteRegisteredAccount({
        userId,
        email,
        password,
        reauthenticate: async (accountEmail, accountPassword) => {
          const { data, error: reauthError } = await client.auth.signInWithPassword({ email: accountEmail, password: accountPassword });
          return { userId: data.user?.id ?? null, accessToken: data.session?.access_token ?? null, error: reauthError ?? undefined };
        },
        requestDeletion: requestServerDeletion,
      });
      try { await client.auth.signOut({ scope: 'local' }); } catch { /* Server confirmed deletion; local sign-out is best effort. */ }
      clearLocalWorkspace(localStorage);
      onAccountDeleted('Your account and its associated personal data have been permanently deleted.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Account deletion could not be completed. Your account remains active.');
    } finally {
      setBusy(false);
    }
  }

 return <section className="account-danger-zone" aria-labelledby="danger-zone-heading"><div className="danger-zone-heading"><span><ShieldAlert size={18}/></span><div><small>ACCOUNT CONTROLS</small><h2 id="danger-zone-heading">Danger Zone</h2></div></div><p>Logging out ends this session but keeps your account and saved information. Deleting permanently removes your account and its data{guest?' from this device':''} and cannot be undone.</p><div className="danger-zone-actions"><button type="button" className="danger-logout" onClick={onLogout} disabled={busy}><LogOut size={15}/>Log out</button><button type="button" className="danger-delete" onClick={()=>{setOpen(true);setError('')}} disabled={busy}><Trash2 size={15}/>Delete {guest?'guest data':'account'}</button></div>
 {open&&<div className="danger-modal-backdrop" role="presentation"><section className="danger-modal" role="dialog" aria-modal="true" aria-labelledby="delete-title"><div className="danger-modal-icon"><AlertTriangle size={21}/></div><h2 id="delete-title">{guest?'Permanently delete guest data?':'Permanently delete your account?'}</h2><p>{guest?'This permanently clears the guest profile and all NEXUS APEX data stored in this browser. It does not affect a signed-in account.':'This permanently deletes your Supabase Auth account, profile, records, automations, challenges and private uploaded files. This cannot be undone.'} {guest?'There is no recovery once deleted.':'Your records are removed only after the secure deletion service verifies your account and stages your private files.'}</p>{!guest&&<label className="danger-field">Account password<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Re-enter your password"/></label>}<label className="danger-field">Type <strong>DELETE</strong> to confirm<input autoComplete="off" value={confirmation} onChange={e=>setConfirmation(e.target.value)} placeholder="DELETE"/></label>{error&&<div className="danger-error" role="alert">{error}</div>}<div className="danger-modal-actions"><button type="button" className="danger-cancel" onClick={close} disabled={busy}>Cancel</button><button type="button" className="danger-confirm" disabled={busy||confirmation!=='DELETE'||(!guest&&!password)} onClick={()=>void deleteAccount()}>{busy?<><LoaderCircle className="spin" size={15}/>Deleting…</>:<><Trash2 size={15}/>Permanently delete</>}</button></div></section></div>}
 </section>
}
