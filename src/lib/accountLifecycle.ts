export type KeyValueStorage = Pick<Storage, 'length' | 'key' | 'removeItem'>;

export async function performLogout(options:{isAuthenticated:boolean;signOut:()=>Promise<unknown>;storage:Pick<Storage,'removeItem'>}):Promise<void>{
  if(options.isAuthenticated){const result=await options.signOut();if(result&&typeof result==='object'&&'error'in result&&(result as {error:unknown}).error)throw (result as {error:unknown}).error;}
  options.storage.removeItem('nexus-guest-mode');
}

export async function deleteRegisteredAccount(options:{userId:string;email:string;password:string;reauthenticate:(email:string,password:string)=>Promise<{userId:string|null;accessToken?:string|null;error?:unknown}>;requestDeletion:(accessToken:string,password:string)=>Promise<{success:boolean;error?:unknown}>}):Promise<void>{
  const reauth=await options.reauthenticate(options.email,options.password);
  if(reauth.error||reauth.userId!==options.userId)throw new Error('Re-authentication failed. Check your password and try again.');
  if(!reauth.accessToken)throw new Error('Your active session could not be verified. Sign in again and retry.');
  const result=await options.requestDeletion(reauth.accessToken,options.password);
  if(result.error)throw result.error instanceof Error?result.error:new Error('Secure account deletion failed. Your account remains active.');
  if(!result.success)throw new Error('The account deletion service did not confirm completion.');
}

export function clearLocalWorkspace(storage:KeyValueStorage):void{
  const keys:string[]=[];
  for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key?.startsWith('nexus-'))keys.push(key)}
  for(const key of keys)storage.removeItem(key);
}
