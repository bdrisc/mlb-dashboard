import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PRESETS,defaultView,visibleColumns,toggleColumn,metricLabel} from '../src/leaderboardColumns.ts'
const catalog=JSON.parse(readFileSync(new URL('../../backend/app/season_metrics.json',import.meta.url),'utf8'))
test('every preset uses valid unique catalog keys and overview stays unchanged',()=>{
  for(const role of ['hitter','pitcher']){
    const keys=new Set(catalog[role].map(d=>d.key))
    for(const p of PRESETS[role]){
      assert.ok(p.keys.length>0)
      assert.equal(new Set(p.keys).size,p.keys.length)
      assert.ok(p.keys.every(k=>keys.has(k)),p.label)
    }
    const expected=role==='hitter'?['count_pa','avg','obp','slg','xwoba','fg_wrc_plus','decision_plus','respected_plus']:['count_pitches','woba_against','xwoba_against','fip','stuff_plus','location_plus','pitching_plus','k_minus_bb_pct']
    assert.deepEqual(visibleColumns(role,defaultView(),catalog[role]).map(d=>d.key),catalog[role].filter(d=>expected.includes(d.key)).map(d=>d.key))
  }
})
test('available metrics only, all and empty custom views, no forced sort column',()=>{
  const defs=catalog.hitter.filter(d=>d.key!=='decision_plus')
  assert.ok(!visibleColumns('hitter',defaultView(),defs).some(d=>d.key==='decision_plus'))
  assert.equal(visibleColumns('hitter',{preset:'all',keys:[]},defs).length,defs.length)
  assert.equal(visibleColumns('hitter',{preset:'custom',keys:[]},defs).length,0)
  const custom=toggleColumn('hitter',defaultView(),defs,'count_pa',false)
  assert.ok(!visibleColumns('hitter',custom,defs).some(d=>d.key==='count_pa'))
  assert.ok(custom.keys.includes('decision_plus'))
  assert.ok(visibleColumns('hitter',custom,catalog.hitter).some(d=>d.key==='decision_plus'))
  const next=toggleColumn('hitter',custom,defs,'count_hr',true)
  assert.ok(visibleColumns('hitter',next,defs).some(d=>d.key==='count_hr'))
})

test('metric display labels omit source suffixes without modifying catalog definitions',()=>{
  for(const [input,expected] of [['wOBA (calculated)','wOBA'],['Bat speed (local)','Bat speed'],['Bat speed (Savant)','Bat speed'],['AVG (FG)','AVG'],['Fast Swing% (savant)','Fast Swing%'],['Release point SD (in)','Release point SD (in)'],['Batters faced (PA)','Batters faced (PA)'],['Stuff+','Stuff+']])assert.equal(metricLabel(input),expected)
  for(const defs of Object.values(catalog))for(const d of defs){const original=d.label;metricLabel(d.label);assert.equal(d.label,original)}
})
