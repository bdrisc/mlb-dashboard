import {readFileSync,existsSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const path='public-release/swing-supplement.json.gz'
const fields=['attack_angle','tilt','attack_direction','contact_x','contact_y']
const keys=(o,k)=>assert.deepEqual(Object.keys(o).sort(),[...k].sort())
const num=v=>assert(v===null||typeof v==='number'&&Number.isFinite(v))
const int=v=>assert(Number.isSafeInteger(v)&&v>=0)
export function validateSwingSupplement(s,pkg,baseHash){
 keys(s,['schema_version','base_sha256','authorization','third_party_clearance','records'])
 assert.equal(s.schema_version,1);assert.equal(s.base_sha256,baseHash)
 assert.equal(s.authorization,'owner-directed-public-release');assert.equal(s.third_party_clearance,'unverified')
 const covered=new Set(JSON.parse(pkg.files['analytics.json']).records.map(r=>r.mlbam_id))
 const expected=new Map()
 for(const y of [2025,2026])for(const r of JSON.parse(pkg.files['boards/hitter-'+y+'.json']).records)if(!covered.has(r.mlbam_id))expected.set(r.mlbam_id+'-'+y,r)
 assert.deepEqual(Object.keys(s.records).sort(),[...expected.keys()].sort())
 const out={}
 for(const [k,r] of Object.entries(s.records)){
  const src=expected.get(k)
  keys(r,['mlbam_id','season','pitch_rows','metrics','model_status','profiles'])
  assert.equal(r.mlbam_id,src.mlbam_id);assert.equal(r.season,src.season);assert.equal(r.pitch_rows,src.metrics.count_pitches.value);int(r.pitch_rows)
  keys(r.metrics,fields)
  for(const m of Object.values(r.metrics)){keys(m,['value','source','sample']);num(m.value);assert(['savant','local'].includes(m.source));int(m.sample)}
  assert(Array.isArray(r.profiles)&&r.profiles.length<=2)
  assert(['season_side_descriptive','no_eligible_model_profile'].includes(r.model_status))
  assert.equal(r.profiles.length>0,r.model_status==='season_side_descriptive')
  for(const p of r.profiles){keys(p,['side','contact_rate','xwobacon']);assert(['L','R'].includes(p.side));num(p.contact_rate);num(p.xwobacon)}
  assert.equal(new Set(r.profiles.map(p=>p.side)).size,r.profiles.length)
  out['fallback-swing/'+k+'.json']=JSON.stringify(r)
 }
 return out
}
export function loadSwingSupplement(pkg,baseArchive){
 if(!existsSync(path))return {}
 return validateSwingSupplement(JSON.parse(gunzipSync(readFileSync(path),{maxOutputLength:20_000_000}).toString('utf8')),pkg,createHash('sha256').update(readFileSync(baseArchive)).digest('hex'))
}
