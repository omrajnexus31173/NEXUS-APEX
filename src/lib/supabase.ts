import { createBrowserClient } from '@supabase/ssr';
import { createGuestSupabaseAdapter } from '@/lib/guestAdapter';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const supabaseConfigured = Boolean(url && key);
const realClient = supabaseConfigured ? createBrowserClient(url!, key!) : null;
function guestEnabled(){if(typeof window==='undefined')return false;try{return localStorage.getItem('nexus-guest-mode')==='on'}catch{return false}}
export const supabase = realClient ? new Proxy(realClient,{get(target,property,receiver){if(!guestEnabled())return Reflect.get(target,property,receiver);const local=createGuestSupabaseAdapter() as unknown as typeof target;if(property==='auth'){const actual=Reflect.get(target,property,receiver) as typeof target.auth;return new Proxy(local.auth,{get(auth,key){if(key==='getSession'||key==='onAuthStateChange')return Reflect.get(actual,key,actual).bind(actual);return Reflect.get(auth,key,auth)}})}return Reflect.get(local,property,local)}}) : null;
