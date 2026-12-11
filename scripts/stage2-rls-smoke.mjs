#!/usr/bin/env node
/**
 * Owner-isolation smoke test against the configured Supabase project.
 * Tokens are read with terminal echo disabled and are never printed or persisted.
 * Run only with two dedicated, confirmed test accounts; this script creates and cleans
 * uniquely named temporary records owned by account A.
 */
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { stdin, stdout } from 'node:process';

function parseEnv(text) {
  const result={};
  for (const line of text.split(/\r?\n/)) {
    const m=line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) result[m[1]]=m[2].replace(/^['"]|['"]$/g,'');
  }
  return result;
}
function hiddenPrompt(label) {
  if (!stdin.isTTY || typeof stdin.setRawMode!=='function') throw new Error('Run this script in an interactive terminal so access tokens can be entered without echo.');
  return new Promise((resolve,reject)=>{
    stdout.write(label);
    let value='';
    const cleanup=()=>{stdin.off('data',onData);stdin.setRawMode(false);stdin.pause();stdout.write('\n')};
    const onData=chunk=>{
      for (const char of chunk.toString('utf8')) {
        if (char==='\u0003') {cleanup();reject(new Error('Cancelled.'));return}
        if (char==='\r'||char==='\n') {cleanup();resolve(value.trim());return}
        if (char==='\u007f'||char==='\b') value=value.slice(0,-1);
        else if(char!=='\u001b') value+=char;
      }
      value=value.replace(/\[200~/g,'').replace(/\[201~/g,'');
    };
    stdin.setRawMode(true);stdin.on('data',onData);stdin.resume();
  });
}
function userIdFromJwt(token) {
  const part=token.split('.')[1];
  if (!part) throw new Error('One access token is not a JWT. Sign in again and copy the current access token.');
  try {const payload=JSON.parse(Buffer.from(part,'base64url').toString('utf8'));if(typeof payload.sub!=='string')throw 0;return payload.sub}
  catch {throw new Error('Could not read the account id from one access token. No token was printed.');}
}
function assert(condition,message){if(!condition)throw new Error(message)}

const env=parseEnv(await readFile('.env.local','utf8'));
const base=(env.NEXT_PUBLIC_SUPABASE_URL??'').replace(/\/$/,'');
const apiKey=env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY??env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if(!base||!apiKey)throw new Error('The configured Supabase URL and publishable key were not found in .env.local. Values are not printed.');
const tokenA=(await hiddenPrompt('Paste Account A test-session access token (input hidden): ')).replace(/^Bearer\s+/i,'');
const tokenB=(await hiddenPrompt('Paste Account B test-session access token (input hidden): ')).replace(/^Bearer\s+/i,'');
const userA=userIdFromJwt(tokenA), userB=userIdFromJwt(tokenB);
assert(userA!==userB,'The two tokens belong to the same account. Use two separate test-account sessions.');
const nonce=`S2TEST-${randomUUID().toUpperCase()}`;
console.log(`Temporary smoke-test marker: ${nonce}`);
const owned={rules:[],tasks:[],goals:[],transactions:[],entries:[],notifications:[]};

async function request(token,method,path,body,prefer='return=representation') {
  const headers={apikey:apiKey,authorization:`Bearer ${token}`,accept:'application/json'};
  if(body!==undefined){headers['content-type']='application/json';headers.prefer=prefer}
  const response=await fetch(`${base}/rest/v1/${path}`,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  const text=await response.text();
  let data=null;try{data=text?JSON.parse(text):null}catch{data=text}
  if(!response.ok){const error=typeof data==='object'&&data?`${data.code??response.status}: ${data.message??response.statusText}`:`${response.status}: request rejected`;throw Object.assign(new Error(error),{status:response.status,data})}
  return data;
}
async function rows(token,table,query='select=*') {return request(token,'GET',`${table}?${query}`)}
async function insert(token,table,row) {const result=await request(token,'POST',`${table}?select=*`,row);return Array.isArray(result)?result[0]:result}
async function patch(token,table,id,changes) {return request(token,'PATCH',`${table}?id=eq.${encodeURIComponent(id)}&select=*`,changes)}
async function remove(token,table,id) {return request(token,'DELETE',`${table}?id=eq.${encodeURIComponent(id)}`)}
const report=[];const pass=(label)=>report.push({check:label,result:'PASS'});
let thrown=null;const cleanupFailures=[];
try {
  const rule=await insert(tokenA,'automation_rules',{user_id:userA,name:`${nonce} deadline`,trigger_type:'deadline',trigger_config:{days_before:1},condition_config:{},action_config:{type:'in_app_notification',title:'Stage 2 verification',message:`${nonce} · {{item}}`},enabled:true});
  owned.rules.push(rule.id);assert(rule?.id,'Account A could not create its automation fixture.');
  const task=await insert(tokenA,'tasks',{user_id:userA,title:`${nonce} task`,description:'Temporary Stage 2 verification record',status:'todo',priority:'low',due_at:new Date(Date.now()+60*60*1000).toISOString()});
  owned.tasks.push(task.id);assert(task?.id,'Account A could not create its due-task fixture.');
  const runs=await rows(tokenA,'automation_runs',`select=id,rule_id,status,message,error_message&rule_id=eq.${rule.id}`);
  assert(Array.isArray(runs)&&runs.some(r=>r.status==='sent'),'A matching due-task rule did not produce a sent execution-history row.');
  const notificationRows=await rows(tokenA,'notifications',`select=id,title,body&title=eq.Stage%202%20verification`);
  for(const n of notificationRows.filter(row=>String(row.body).includes(nonce)))owned.notifications.push(n.id);
  assert(owned.notifications.length>0,'The successful automation run did not create its in-app notification.');
  pass('Account A creates a real deadline rule and due task; owner-scoped record-change execution creates history');

  const beforeManual=runs.length;
  await request(tokenA,'POST','rpc/execute_due_automations',{p_rule_id:rule.id},'return=representation');
  const afterManual=await rows(tokenA,'automation_runs',`select=id,rule_id,status&rule_id=eq.${rule.id}`);
  assert(afterManual.length===beforeManual,'Rechecking the same task created a duplicate run; idempotency failed.');
  pass('Authenticated on-demand execution is idempotent for an already-recorded occurrence');

  const goal=await insert(tokenA,'wealth_goals',{user_id:userA,goal_type:'savings',title:`${nonce} goal`,description:'Temporary Stage 2 verification record',target_amount:500,current_amount:0});
  owned.goals.push(goal.id);assert(goal?.id,'Account A could not create its wealth-goal fixture.');
  const tx=await insert(tokenA,'transactions',{user_id:userA,title:`${nonce} transaction`,description:'Temporary linked test transaction',amount:25,kind:'expense',category:'Stage 2 test',occurred_on:new Date().toISOString().slice(0,10)});
  owned.transactions.push(tx.id);assert(tx?.id,'Account A could not create its transaction fixture.');
  const entry=await insert(tokenA,'wealth_goal_entries',{user_id:userA,goal_id:goal.id,entry_type:'contribution',amount:25,source_transaction_id:tx.id,note:`${nonce} linked entry`,happened_on:new Date().toISOString().slice(0,10)});
  owned.entries.push(entry.id);assert(entry?.id,'Account A could not link its existing transaction.');
  const goalAfter=await rows(tokenA,'wealth_goals',`select=id,current_amount&id=eq.${goal.id}`);
  const txAfter=await rows(tokenA,'transactions',`select=id&title=eq.${encodeURIComponent(tx.title)}`);
  assert(Number(goalAfter[0]?.current_amount)===25,'Wealth ledger did not apply the contribution amount.');
  assert(txAfter.length===1&&txAfter[0].id===tx.id,'Linking progress duplicated or altered the source transaction.');
  pass('Wealth entry updates the saved balance while referencing the one existing transaction');

  const bRules=await rows(tokenB,'automation_rules',`select=id&id=eq.${rule.id}`);
  const bGoals=await rows(tokenB,'wealth_goals',`select=id&id=eq.${goal.id}`);
  const bEntries=await rows(tokenB,'wealth_goal_entries',`select=id&id=eq.${entry.id}`);
  const bRuns=await rows(tokenB,'automation_runs',`select=id&id=eq.${runs[0].id}`);
  const bTasks=await rows(tokenB,'tasks',`select=id&id=eq.${task.id}`);
  const bTransactions=await rows(tokenB,'transactions',`select=id&id=eq.${tx.id}`);
  const bNotifications=await rows(tokenB,'notifications',`select=id&id=eq.${owned.notifications[0]}`);
  assert(bRules.length===0&&bGoals.length===0&&bEntries.length===0&&bRuns.length===0&&bTasks.length===0&&bTransactions.length===0&&bNotifications.length===0,'Account B could read Account A test records.');
  pass('Account B cannot read Account A automation, run history, notification, task, transaction, goal or ledger records');

  let crossInsertDenied=false;
  try {const foreign=await insert(tokenB,'automation_rules',{user_id:userA,name:`${nonce} cross-owner insert`,trigger_type:'deadline',trigger_config:{days_before:1},condition_config:{},action_config:{type:'in_app_notification'},enabled:true});if(foreign?.id)owned.rules.push(foreign.id)} catch(error) {crossInsertDenied=error.status===401||error.status===403||error.data?.code==='42501'}
  assert(crossInsertDenied,'Account B automation insert did not fail with an RLS/authorization denial.');
  crossInsertDenied=false;
  try {const foreign=await insert(tokenB,'wealth_goal_entries',{user_id:userA,goal_id:goal.id,entry_type:'contribution',amount:1,note:`${nonce} cross-owner insert`,happened_on:new Date().toISOString().slice(0,10)});if(foreign?.id)owned.entries.push(foreign.id)} catch(error) {crossInsertDenied=error.status===401||error.status===403||error.data?.code==='42501'}
  assert(crossInsertDenied,'Account B wealth-entry insert did not fail with an RLS/authorization denial.');
  pass('Account B cannot create new automation or wealth entries under Account A ownership');

  await patch(tokenB,'automation_rules',rule.id,{enabled:false});
  await remove(tokenB,'automation_rules',rule.id);
  await patch(tokenB,'tasks',task.id,{title:`${nonce} unauthorized task edit`});
  await remove(tokenB,'tasks',task.id);
  await patch(tokenB,'wealth_goals',goal.id,{title:`${nonce} unauthorized edit`});
  await remove(tokenB,'wealth_goal_entries',entry.id);
  await remove(tokenB,'wealth_goals',goal.id);
  await remove(tokenB,'transactions',tx.id);
  await remove(tokenB,'notifications',owned.notifications[0]);
  const ownerRule=await rows(tokenA,'automation_rules',`select=id,name,enabled&id=eq.${rule.id}`);
  const ownerGoal=await rows(tokenA,'wealth_goals',`select=id,title,current_amount&id=eq.${goal.id}`);
  const ownerEntry=await rows(tokenA,'wealth_goal_entries',`select=id&goal_id=eq.${goal.id}`);
  const ownerTask=await rows(tokenA,'tasks',`select=id,title&id=eq.${task.id}`);
  const ownerTx=await rows(tokenA,'transactions',`select=id&id=eq.${tx.id}`);
  const ownerNotice=await rows(tokenA,'notifications',`select=id&id=eq.${owned.notifications[0]}`);
  assert(ownerRule.length===1&&ownerRule[0].enabled===true,'Account B changed or deleted Account A automation.');
  assert(ownerGoal.length===1&&ownerGoal[0].title===goal.title&&Number(ownerGoal[0].current_amount)===25,'Account B changed or deleted Account A wealth goal.');
  assert(ownerEntry.some(r=>r.id===entry.id),'Account B deleted Account A wealth entry.');
  assert(ownerTask.length===1&&ownerTask[0].title===task.title,'Account B changed or deleted Account A task.');
  assert(ownerTx.length===1&&ownerNotice.length===1,'Account B deleted Account A transaction or notification.');
  pass('Account B cannot update or delete Account A test records; Account A data remained intact');

  const aRunsBefore=(await rows(tokenA,'automation_runs',`select=id&rule_id=eq.${rule.id}`)).length;
  await request(tokenB,'POST','rpc/execute_due_automations',{p_rule_id:rule.id},'return=representation');
  let crossMatchRejected=false;
  try {await request(tokenB,'POST','rpc/record_automation_match',{p_rule_id:rule.id,p_occurrence_key:`${nonce}-cross-account`,p_title:'Unauthorized test',p_body:nonce})} catch(error) {crossMatchRejected=error.status===401||error.status===403||(error.status===400&&error.data?.message==='Automation is unavailable')}
  const aRunsAfter=(await rows(tokenA,'automation_runs',`select=id&rule_id=eq.${rule.id}`)).length;
  assert(crossMatchRejected,'Account B was not rejected when attempting to record a match for Account A.');
  assert(aRunsAfter===aRunsBefore,'Account B caused Account A automation history to change.');
  pass('Account B cannot execute Account A automation or directly record its match/history');
} catch(error) {thrown=error}
finally {
  // Discover by this run's random marker too, covering a lost HTTP response after a committed insert.
  for(const [table,ids,filter] of [
    ['wealth_goal_entries',owned.entries,`note=like.${nonce}*`],['wealth_goals',owned.goals,`title=like.${nonce}*`],
    ['transactions',owned.transactions,`title=like.${nonce}*`],['tasks',owned.tasks,`title=like.${nonce}*`],
    ['automation_rules',owned.rules,`name=like.${nonce}*`],['notifications',owned.notifications,`body=ilike.*${nonce}*`],
  ]) {
    try {for(const row of await rows(tokenA,table,`select=id&${filter}`))if(row.id&&!ids.includes(row.id))ids.push(row.id)} catch {cleanupFailures.push(`${table}:discovery failed`)}
  }
  // All cleanup is performed with Account A's own token; the script never uses admin/service credentials.
  for(const [table,ids] of [['wealth_goal_entries',owned.entries],['wealth_goals',owned.goals],['transactions',owned.transactions],['tasks',owned.tasks],['automation_rules',owned.rules],['notifications',owned.notifications]]) {
    for(const id of ids.reverse())try{await remove(tokenA,table,id)}catch{cleanupFailures.push(table)}
  }
  for(const [table,ids] of [['automation_rules',owned.rules],['tasks',owned.tasks],['wealth_goals',owned.goals],['wealth_goal_entries',owned.entries],['transactions',owned.transactions],['notifications',owned.notifications]]) {
    for(const id of ids)try{const left=await rows(tokenA,table,`select=id&id=eq.${id}`);if(left.length)cleanupFailures.push(`${table}:record remains`)}catch{cleanupFailures.push(`${table}:cleanup verification failed`)}
  }
}
for(const item of report)console.log(`${item.result}  ${item.check}`);
if(cleanupFailures.length){console.error(`CLEANUP FAILURE  ${[...new Set(cleanupFailures)].join(', ')}`);process.exitCode=1}
if(thrown){console.error(`FAIL  ${thrown.message}`);process.exitCode=1}
if(!thrown&&!cleanupFailures.length)console.log('Cleanup verified using Account A owner permissions. No tokens or record payloads are printed.');
