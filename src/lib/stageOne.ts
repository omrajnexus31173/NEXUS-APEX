export type ChallengeDay={checked_on:string;progress:number};
export type ChallengeSummary={elapsed:number;doneDays:number;progress:number;streak:number;checked:boolean;todayProgress:number;complete:boolean};
export function summarizeChallenge(startsOn:string,durationDays:number,targetPerDay:number,checkins:ChallengeDay[],today=new Date()):ChallengeSummary{
 const dayKey=(date:Date)=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
 const dayStart=(date:Date)=>new Date(date.getFullYear(),date.getMonth(),date.getDate());
 const start=dayStart(new Date(`${startsOn}T12:00:00`));
 const elapsed=Math.max(0,Math.min(durationDays,Math.floor((dayStart(today).getTime()-start.getTime())/86400000)+1));
 const todayKey=dayKey(today);
 const validCheckins=checkins.filter(c=>c.checked_on>=dayKey(start)&&c.checked_on<=todayKey);
 const completedDays=new Set(validCheckins.filter(c=>c.progress>=targetPerDay).map(c=>c.checked_on)).size;
 const doneUnits=validCheckins.reduce((sum,c)=>sum+Math.min(c.progress,targetPerDay),0);
 const progress=Math.min(100,Math.round(doneUnits/(durationDays*targetPerDay)*100));
 let streak=0;const cursor=new Date(today);
 for(let i=0;i<durationDays;i++){if(validCheckins.some(c=>c.checked_on===dayKey(cursor)&&c.progress>=targetPerDay))streak++;else if(i>0)break;cursor.setDate(cursor.getDate()-1)}
 const todayProgress=validCheckins.find(c=>c.checked_on===todayKey)?.progress??0;
 return {elapsed,doneDays:completedDays,progress,streak,checked:todayProgress>=targetPerDay,todayProgress,complete:completedDays>=durationDays};
}
export function totalFocusMinutes(sessions:{completed_seconds:number}[]){return sessions.reduce((total,session)=>total+Math.max(0,session.completed_seconds),0)/60;}
