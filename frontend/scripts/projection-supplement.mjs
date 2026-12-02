import {readFileSync,existsSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const keys=(o,k)=>assert.deepEqual(Object.keys(o).sort(),k.split(' ').sort())
export function validateProjection(s,pkg,baseHash){
 keys(s,'schema_version base_sha256 authorization third_party_clearance records')
 assert.equal(s.schema_version,1);assert.equal(s.base_sha256,baseHash);assert.equal(s.authorization,'owner-directed-public-release');assert.equal(s.third_party_clearance,'unverified')
 const covered=new Set(JSON.parse(pkg.files['analytics.json']).records.map(r=>r.mlbam_id)),expected=new Map()
 for(const y of [2025,2026])for(const r of JSON.parse(pkg.files['boards/hitter-'+y+'.json']).records)if(!covered.has(r.mlbam_id))expected.set(r.mlbam_id+'-'+y,r)
 assert.deepEqual(Object.keys(s.records).sort(),[...expected.keys()].sort())
 const out={},byId=new Map()
 for(const [k,r] of Object.entries(s.records)){
  keys(r,'mlbam_id season pitch_rows projection_2027')
  const e=expected.get(k);assert.equal(r.mlbam_id,e.mlbam_id);assert.equal(r.season,e.season);assert.equal(r.pitch_rows,e.metrics.count_pitches.value)
  const v=r.projection_2027;assert(v===null||typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1)
  if(byId.has(r.mlbam_id))assert.equal(v,byId.get(r.mlbam_id));byId.set(r.mlbam_id,v)
  out['fallback-projections/'+k+'.json']=JSON.stringify(r)
 }
 return out
}
export function loadProjection(pkg,baseArchive){
 const path='public-release/projection-supplement.json.gz'
 if(!existsSync(path))return {}
 return validateProjection(JSON.parse(gunzipSync(readFileSync(path),{maxOutputLength:5_000_000}).toString('utf8')),pkg,createHash('sha256').update(readFileSync(baseArchive)).digest('hex'))
}
