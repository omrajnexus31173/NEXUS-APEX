export type WealthPlan = { goal_type: 'savings'|'emergency_fund'|'debt'|'milestone'; target_amount: number; current_amount: number };
export type WealthSummary = { saved: number; debtRemaining: number; debtPaid: number };

export function goalProgress(goal: WealthPlan): number {
  const target=Number(goal.target_amount), current=Number(goal.current_amount);
  if (!Number.isFinite(target)||target<=0||!Number.isFinite(current)) return 0;
  const ratio=goal.goal_type==='debt' ? 1-current/target : current/target;
  return Math.max(0,Math.min(100,Math.round(ratio*100)));
}

export function summarizeWealthGoals(goals: WealthPlan[]): WealthSummary {
  return goals.reduce<WealthSummary>((summary,goal)=>{
    const target=Number(goal.target_amount), current=Number(goal.current_amount);
    if (!Number.isFinite(target)||!Number.isFinite(current)) return summary;
    if (goal.goal_type==='debt') {
      summary.debtRemaining+=current;
      summary.debtPaid+=Math.max(0,target-current);
    } else summary.saved+=current;
    return summary;
  },{saved:0,debtRemaining:0,debtPaid:0});
}

export type TimelineItem={key:string;date:string;[key:string]:unknown};
export function uniqueTimeline<T extends TimelineItem>(records:T[]):T[] {
  const bySource=new Map<string,T>();
  for (const record of records) {
    if (!record.key||!record.date||!Number.isFinite(new Date(record.date).getTime())) continue;
    const previous=bySource.get(record.key);
    if (!previous||new Date(record.date).getTime()>new Date(previous.date).getTime()) bySource.set(record.key,record);
  }
  return [...bySource.values()].sort((a,b)=>new Date(b.date).getTime()-new Date(a.date).getTime());
}
