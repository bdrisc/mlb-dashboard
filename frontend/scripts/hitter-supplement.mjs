import {readFileSync,existsSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const path='public-release/hitter-supplement.json.gz'
const keys=(o,k)=>assert.deepEqual(Object.keys(o).sort(),[...k].sort())
const int=v=>assert(Number.isSafeInteger(v)&&v>=0)
const num=v=>assert(v===null||typeof v==='number'&&Number.isFinite(v))
const rate=v=>assert(v===null||typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1)
const metrics=['avg','slg','xwoba','swing_pct','chase_pct','whiff_pct','hard_hit_pct','barrel_pct','avg_ev']
export function validateSupplement(s,pkg,baseHash){
 keys(s,['schema_version','base_sha256','authorization','third_party_clearance','records'])
 assert.equal(s.schema_version,1);assert.equal(s.base_sha256,baseHash)
 assert.equal(s.authorization,'owner-directed-public-release');assert.equal(s.third_party_clearance,'unverified')
 const covered=new Set(JSON.parse(pkg.files['analytics.json']).records.map(r=>r.mlbam_id))
 const expected=new Map()
 for(const y of [2025,2026])for(const r of JSON.parse(pkg.files['boards/hitter-'+y+'.json']).records)if(!covered.has(r.mlbam_id))expected.set(r.mlbam_id+'-'+y,r)
 assert.deepEqual(Object.keys(s.records).sort(),[...expected.keys()].sort())
 const out={}
 for(const [k,r] of Object.entries(s.records)){
  const source=expected.get(k)
  keys(r,['mlbam_id','season','pitch_rows','families','platoon','counts'])
  assert.equal(r.mlbam_id,source.mlbam_id);assert.equal(r.season,source.season);assert.equal(r.pitch_rows,source.metrics.count_pitches.value)
  int(r.pitch_rows)
  assert(Array.isArray(r.families)&&r.families.length>0&&r.families.length<=20)
  assert(Array.isArray(r.platoon)&&r.platoon.length<=2)
  const verifyMetric=m=>{for(const key of metrics){num(m[key]);if(key.endsWith('_pct'))rate(m[key])}}
  for(const g of r.families){keys(g,['label','pitches','avg_velocity','share_pct','pa',...metrics]);assert(typeof g.label==='string'&&g.label.length>0&&g.label.length<=80);int(g.pitches);int(g.pa);num(g.avg_velocity);num(g.share_pct);assert(g.share_pct===null||g.share_pct>=0&&g.share_pct<=100);verifyMetric(g)}
  assert.equal(new Set(r.families.map(g=>g.label)).size,r.families.length)
  assert.equal(r.families.reduce((a,g)=>a+g.pitches,0),r.pitch_rows)
  for(const g of r.platoon){keys(g,['label','pa',...metrics]);assert(['RHP','LHP'].includes(g.label));int(g.pa);verifyMetric(g)}
  assert.equal(new Set(r.platoon.map(g=>g.label)).size,r.platoon.length)
  assert(Array.isArray(r.counts)&&r.counts.length===12)
  for(const [i,c] of r.counts.entries()){keys(c,['count','tracked','swings','whiffs','swing_pct','whiff_pct']);assert.equal(c.count,Math.floor(i/3)+'-'+i%3);int(c.tracked);int(c.swings);int(c.whiffs);assert(c.whiffs<=c.swings&&c.swings<=c.tracked);rate(c.swing_pct);rate(c.whiff_pct);for(const [key,n,d] of [['swing_pct','swings','tracked'],['whiff_pct','whiffs','swings']]){if(!c[d])assert.equal(c[key],null);else assert(c[key]!==null&&Math.abs(c[key]-c[n]/c[d])<=.000001)}}
  assert(r.counts.reduce((a,c)=>a+c.tracked,0)<=r.pitch_rows)
  out['fallback-hitters/'+k+'.json']=JSON.stringify(r)
 }
 return out
}
export function loadSupplement(pkg,baseArchive){
 if(!existsSync(path))return {}
 return validateSupplement(JSON.parse(gunzipSync(readFileSync(path),{maxOutputLength:40_000_000}).toString('utf8')),pkg,createHash('sha256').update(readFileSync(baseArchive)).digest('hex'))
}
