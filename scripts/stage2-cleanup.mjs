#!/usr/bin/env node
/** Delete only marker-prefixed Stage 2 test fixtures owned by the authenticated account. */
import { readFile } from 'node:fs/promises';
import { stdin, stdout } from 'node:process';

function parseEnv(text){const env={};for(const line of text.split(/\r?\n/)){const m=line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);if(m)env[m[1]]=m[2].replace(/^['"]|['"]$/g,'')}return env}
function hiddenPrompt(label){if(!stdin.isTTY||typeof stdin.setRawMode!=='function')throw new Error('Run this script from an interactive terminal so the token is hidden.');return new Promise((resolve,reject)=>{stdout.write(label);let value='';const cleanup=()=>{stdin.off('data',onData);stdin.setRawMode(false);stdin.pause();stdout.write('\n')};const onData=chunk=>{for(const char of chunk.toString('utf8')){if(char==='\u0003'){cleanup();reject(new Error('Cancelled.'));return}if(char==='\r'||char==='\n'){cleanup();resolve(value.trim().replace(/^Bearer\s+/i,''));return}if(char==='\u007f'||char==='\b')value=value.slice(0,-1);else if(char!=='\u001b')value+=char}value=value.replace(/\[200~/g,'').replace(/\[201~/g,'')};stdin.setRawMode(true);stdin.on('data',onData);stdin.resume()})}
const env=parseEnv(await readFile('.env.local','utf8'));
const base=(env.NEXT_PUBLIC_SUPABASE_URL??'').replace(/\/$/,'');
const apiKey=env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY??env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if(!base||!apiKey)throw new Error('Supabase URL/publishable key missing from .env.local; values were not printed.');
const token=await hiddenPrompt('Paste the owning test account access token (input hidden): ');
const marker=await new Promise(resolve=>{stdout.write('Exact test marker (S2TEST-…): ');stdin.setEncoding('utf8');stdin.once('data',v=>resolve(v.trim()));stdin.resume()});
if(!/^S2TEST-[A-F0-9-]{20,60}$/.test(marker))throw new Error('Marker format rejected. Expected the exact S2TEST marker printed by the test run.');
const sub=token.split('.')[1];let owner;try{owner=JSON.parse(Buffer.from(sub,'base64url').toString('utf8')).sub}catch{}
if(typeof owner!=='string')throw new Error('Access token was not a valid JWT. No token was printed.');
async function call(method,table,params,body){const headers={apikey:apiKey,authorization:`Bearer ${token}`,accept:'application/json'};if(body!==undefined){headers['content-type']='application/json';headers.prefer='return=representation'}const response=await fetch(`${base}/rest/v1/${table}?${params}`,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});const text=await response.text();let parsed=null;try{parsed=text?JSON.parse(text):null}catch{}if(!response.ok)throw new Error(`${table}: ${parsed?.code??response.status} ${parsed?.message??response.statusText}`);return parsed}
const q=(fields,filters)=>{const p=new URLSearchParams({select:fields,user_id:`eq.${owner}`,...filters});return p.toString()};
async function find(table,field,columns='id'){return call('GET',table,q(columns,{[field]:`${field==='body'?'ilike':'like'}.${field==='body'?'*':''}${marker}*`}))??[]}
async function deleteIds(table,ids){let count=0;for(const row of ids){const deleted=await call('DELETE',table,q('id',{id:`eq.${row.id}`}));count+=Array.isArray(deleted)?deleted.length:0}return count}
const totals={};
async function removeBy(table,field,columns='id'){const found=await find(table,field,columns);totals[table]=(totals[table]??0)+await deleteIds(table,found);return found}
// Remove dependent rows before their parents. Every selector is scoped by user_id and marker-derived IDs.
try {
 await removeBy('wealth_goal_entries','note');
 await removeBy('focus_sessions','label');
 await removeBy('lectures','title');
 await removeBy('tasks','title');
 await removeBy('calendar_events','title');
 const habits=await removeBy('habits','name');
 const habitIds=habits.map(r=>r.id);
 if(habitIds.length){const ids=await call('GET','habit_logs',q('id',{habit_id:`in.(${habitIds.join(',')})`}));totals.habit_logs=await deleteIds('habit_logs',ids??[])}
 const subjects=await removeBy('subjects','name');
 const subjectIds=subjects.map(r=>r.id);
 if(subjectIds.length){for(const table of ['attendance_records','chapters']){const ids=await call('GET',table,q('id',{subject_id:`in.(${subjectIds.join(',')})`}));totals[table]=await deleteIds(table,ids??[])}}
 await removeBy('projects','title');
 await removeBy('goals','title');
 await removeBy('transactions','title');
 await removeBy('budgets','name');
 await removeBy('savings_goals','name');
 await removeBy('notes','title');
 await removeBy('automation_rules','name');
 await removeBy('wealth_goals','title');
 const notices=await call('GET','notifications',q('id',{or:`(title.ilike.*${marker}*,body.ilike.*${marker}*)`}));
 totals.notifications=await deleteIds('notifications',notices??[]);
 const checks=[['automation_rules','name'],['focus_sessions','label'],['lectures','title'],['tasks','title'],['calendar_events','title'],['habits','name'],['subjects','name'],['projects','title'],['goals','title'],['transactions','title'],['budgets','name'],['savings_goals','name'],['notes','title'],['wealth_goal_entries','note'],['wealth_goals','title']];
 const leftovers=[];for(const [table,field] of checks){if((await find(table,field)).length)leftovers.push(table)}
 const remainingNotices=await call('GET','notifications',q('id',{or:`(title.ilike.*${marker}*,body.ilike.*${marker}*)`}));if((remainingNotices??[]).length)leftovers.push('notifications');
 if(leftovers.length)throw new Error(`Marker-matched rows remain in: ${[...new Set(leftovers)].join(', ')}`);
 console.log(`Deleted only marker-matched rows for the signed-in account (${marker}):`);
 for(const [table,count] of Object.entries(totals))console.log(`  ${table}: ${count}`);
 console.log('No service-role credentials were used. Check the modules/timeline once more for any remaining test records.');
} catch(error){console.error(`Cleanup stopped safely: ${error.message}`);process.exitCode=1}
