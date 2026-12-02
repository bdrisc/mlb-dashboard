import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {SUMMARY_GROUPS,summaryGroups,ARSENAL_VIEWS,arsenalValue,primarySummary,summaryPercent,summaryLabel} from '../src/summaryLayout.ts'
const catalog=JSON.parse(readFileSync(new URL('../../backend/app/season_metrics.json',import.meta.url),'utf8'))
test('role-specific layout preserves every available metric exactly once',()=>{
 for(const role of ['hitter','pitcher']){
  const valid=new Set(catalog[role].map(d=>d.key))
  const keys=SUMMARY_GROUPS[role].flatMap(g=>g.keys)
  assert.equal(new Set(keys).size,keys.length)
  assert.ok(keys.every(k=>valid.has(k)))
  for(const defs of [catalog[role],catalog[role].filter(d=>d.key!=='decision_plus')]){
   const result=summaryGroups(role,defs).flatMap(g=>g.metrics.map(d=>d.key))
   assert.equal(result.length,defs.length)
   assert.deepEqual(new Set(result),new Set(defs.map(d=>d.key)))
  }
 }
})
test('arsenal views use only exported fields; nulls stay unavailable',()=>{
 const allowed=new Set(['run_value_per_100','whiff_pct','avg_velocity','avg_spin','horizontal_break','vertical_break','stuff_plus','location_plus','pitching_plus'])
 assert.ok(ARSENAL_VIEWS.flatMap(v=>v.keys).every(k=>allowed.has(k)))
 assert.equal(arsenalValue('usage_pct',null),'—')
 assert.equal(arsenalValue('usage_pct',35.2),'35.2%')
 assert.equal(arsenalValue('pitch_count',1234),'1,234')
})

test('primary hitter metrics use one source per label and omit extra sections',()=>{
 const defs=catalog.hitter
 const metrics=Object.fromEntries(defs.map(d=>[d.key,{value:1,status:'ok'}]))
 const row={role:'hitter',metrics}
 const layout=primarySummary(row,defs)
 const primary=layout.groups.flatMap(g=>g.metrics)
 assert.equal(new Set(primary.map(summaryLabel)).size,primary.length)
 assert.equal(layout.references.length,0)
 assert.ok(!layout.groups.some(g=>['FanGraphs Statistics','Sample','Additional Statistics'].includes(g.title)))
 assert.ok(!primary.some(d=>['fg_wrc_plus','fg_war','fg_off','fg_bsr','fg_def','fg_wraa','fg_wsb','count_pitches'].includes(d.key)))
 assert.ok(primary.some(d=>d.key==='savant_avg_bat_speed'))
 assert.ok(!primary.some(d=>d.key==='avg_bat_speed'))
 assert.ok(primary.some(d=>d.key==='woba_fg_weights'))
 metrics.savant_avg_bat_speed.value=null
 metrics.woba_fg_weights.value=null
 const next=primarySummary(row,defs).groups.flatMap(g=>g.metrics)
 assert.ok(next.some(d=>d.key==='avg_bat_speed'))
 assert.ok(next.some(d=>d.key==='fg_woba'))
 assert.equal(summaryPercent({metrics:{ground_ball_pct:{value:.37}}},defs.find(d=>d.key==='ground_ball_pct')),37)
 assert.equal(summaryPercent({metrics:{}},defs.find(d=>d.key==='ground_ball_pct')),null)
})
