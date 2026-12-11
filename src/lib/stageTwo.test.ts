import { describe, expect, it } from 'vitest';
import { goalProgress, summarizeWealthGoals, uniqueTimeline } from './stageTwo';

describe('wealth calculations',()=>{
 it('uses balance remaining for debt progress and funded balance for savings',()=>{
  expect(goalProgress({goal_type:'debt',target_amount:1000,current_amount:650})).toBe(35);
  expect(goalProgress({goal_type:'savings',target_amount:1000,current_amount:650})).toBe(65);
 });
 it('clamps progress and guards invalid targets',()=>{
  expect(goalProgress({goal_type:'savings',target_amount:100,current_amount:120})).toBe(100);
  expect(goalProgress({goal_type:'debt',target_amount:100,current_amount:120})).toBe(0);
  expect(goalProgress({goal_type:'savings',target_amount:0,current_amount:50})).toBe(0);
 });
 it('summarizes debt separately from savings and emergency reserves',()=>{
  expect(summarizeWealthGoals([
   {goal_type:'savings',target_amount:2000,current_amount:500},
   {goal_type:'emergency_fund',target_amount:5000,current_amount:1000},
   {goal_type:'debt',target_amount:3000,current_amount:1800},
  ])).toEqual({saved:1500,debtRemaining:1800,debtPaid:1200});
 });
});

describe('timeline normalization',()=>{
 it('deduplicates repeated source ids, discards invalid dates and sorts newest first',()=>{
  const items=uniqueTimeline([
   {key:'task:1',date:'2025-01-01T00:00:00Z',title:'older'},
   {key:'task:1',date:'2025-01-02T00:00:00Z',title:'newer'},
   {key:'focus:2',date:'2025-01-03T00:00:00Z',title:'focus'},
   {key:'bad',date:'not a date',title:'invalid'},
  ]);
  expect(items.map(item=>item.title)).toEqual(['focus','newer']);
 });
});
