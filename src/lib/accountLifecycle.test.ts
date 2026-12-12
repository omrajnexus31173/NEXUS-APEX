import { describe, expect, it, vi } from 'vitest';
import { clearLocalWorkspace, deleteRegisteredAccount, performLogout } from './accountLifecycle';

function storage(seed:Record<string,string>={}){
 const values=new Map(Object.entries(seed));
 return {values,key(index:number){return [...values.keys()][index]??null},removeItem(key:string){values.delete(key)},get length(){return values.size}};
}

describe('account session lifecycle',()=>{
 it('logs out a guest without calling Supabase and keeps local data',async()=>{
  const local=storage({'nexus-guest-mode':'on','nexus-guest-profile':'saved','nexus-records':'saved'});const signOut=vi.fn(async()=>({}));
  await performLogout({isAuthenticated:false,signOut,storage:local});
  expect(signOut).not.toHaveBeenCalled();expect(local.values.has('nexus-guest-mode')).toBe(false);expect(local.values.get('nexus-guest-profile')).toBe('saved');expect(local.values.get('nexus-records')).toBe('saved');
 });
 it('keeps an authenticated session active when sign-out fails',async()=>{
  const local=storage({'nexus-guest-mode':'off'});const signOut=vi.fn(async()=>({error:new Error('network')}));
  await expect(performLogout({isAuthenticated:true,signOut,storage:local})).rejects.toThrow('network');
  expect(local.values.has('nexus-guest-mode')).toBe(true);
 });
 it('calls Supabase for registered logout and clears the guest marker after success',async()=>{
  const local=storage({'nexus-guest-mode':'on'});const signOut=vi.fn(async()=>({error:null}));
  await performLogout({isAuthenticated:true,signOut,storage:local});
  expect(signOut).toHaveBeenCalledOnce();expect(local.values.has('nexus-guest-mode')).toBe(false);
 });
 it('permanent guest deletion removes NEXUS local data but leaves unrelated auth storage alone',()=>{
  const local=storage({'nexus-guest-profile':'saved','nexus-records':'saved','nexus-theme':'dark','sb-project-auth-token':'session','other-app-data':'keep'});
  clearLocalWorkspace(local);
  expect(local.values.has('nexus-guest-profile')).toBe(false);expect(local.values.has('nexus-records')).toBe(false);expect(local.values.has('nexus-theme')).toBe(false);expect(local.values.get('sb-project-auth-token')).toBe('session');expect(local.values.get('other-app-data')).toBe('keep');
 });
 it('requires matching-user re-authentication before calling registered deletion',async()=>{
  const events:string[]=[];
  await deleteRegisteredAccount({userId:'owner-a',email:'a@example.test',password:'correct-password',reauthenticate:async(email,password)=>{events.push(`reauth:${email}:${password}`);return {userId:'owner-a',accessToken:'fresh-token'}},requestDeletion:async(token,password)=>{events.push(`delete:${token}:${password}`);return {success:true}}});
  expect(events).toEqual(['reauth:a@example.test:correct-password','delete:fresh-token:correct-password']);
 });
 it('never invokes registered deletion when re-authentication resolves to another user',async()=>{
  const requestDeletion=vi.fn(async()=>({success:true}));
  await expect(deleteRegisteredAccount({userId:'owner-a',email:'a@example.test',password:'password',reauthenticate:async()=>({userId:'owner-b',accessToken:'fresh-token'}),requestDeletion})).rejects.toThrow('Re-authentication failed');
  expect(requestDeletion).not.toHaveBeenCalled();
 });
 it('does not delete when password re-authentication returns no fresh access token',async()=>{
  const requestDeletion=vi.fn(async()=>({success:true}));
  await expect(deleteRegisteredAccount({userId:'owner-a',email:'a@example.test',password:'password',reauthenticate:async()=>({userId:'owner-a'}),requestDeletion})).rejects.toThrow('active session could not be verified');
  expect(requestDeletion).not.toHaveBeenCalled();
 });
 it('reports remote deletion failures without claiming success',async()=>{
  await expect(deleteRegisteredAccount({userId:'owner-a',email:'a@example.test',password:'password',reauthenticate:async()=>({userId:'owner-a',accessToken:'fresh-token'}),requestDeletion:async()=>({success:false,error:new Error('service unavailable')})})).rejects.toThrow('service unavailable');
 });
});
