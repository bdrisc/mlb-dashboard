import {readFileSync,existsSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const path='public-release/pitcher-supplement.json.gz'
const keys=(o,k)=>assert.deepEqual(Object.keys(o).sort(),[...k].sort())
const int=v=>assert(Number.isSafeInteger(v)&&v>=0)
const num=v=>assert(v===null||typeof v==='number'&&Number.isFinite(v))
const txt=v=>assert(v===null||typeof v==='string'&&v.length<=100)
const fields={arsenal:'pitch_count usage_pct run_value_per_100 expected_run_value_per_100 stuff_plus location_plus pitching_plus avg_velocity avg_effective_velocity max_velocity avg_spin avg_spin_axis spin_efficiency_pct avg_arm_angle horizontal_break vertical_break release_extension avg_release_height avg_release_side release_point_sd_inches hb_vs_avg ivb_vs_avg vaa vaa_adj haa haaaa whiff_pct zone_whiff_pct out_of_zone_whiff_pct swstr_pct putaway_pct csw_pct zone_pct chase_pct barrel_pct'.split(' '),platoon:'pitch_count plate_appearances whiff_pct chase_pct strikeout_pct walk_pct hard_hit_pct gb_pct fb_pct ld_pct pu_pct xwoba_on_contact fip xfip siera'.split(' '),tto:'pitch_count plate_appearances strikeout_pct walk_pct k_minus_bb_pct whiff_pct xwoba_against run_value_per_100'.split(' '),separation:'velocity_gap_mph horizontal_difference_inches vertical_difference_inches movement_gap_inches release_gap_inches late_separation_inches'.split(' ')}
const numeric=(r,ks)=>{for(const k of ks){num(r[k]);if(['pitch_count','plate_appearances'].includes(k))int(r[k]);if(k.endsWith('_pct')&&k!=='k_minus_bb_pct')assert(r[k]===null||r[k]>=0&&r[k]<=100)}}
const pitch=(r,ks)=>{keys(r,['pitch_type','pitch_name',...ks]);txt(r.pitch_type);txt(r.pitch_name);numeric(r,ks)}
export function validatePitcherSupplement(s,pkg,baseHash){
 keys(s,['schema_version','base_sha256','authorization','third_party_clearance','records'])
 assert.equal(s.schema_version,1);assert.equal(s.base_sha256,baseHash);assert.equal(s.authorization,'owner-directed-public-release');assert.equal(s.third_party_clearance,'unverified')
 const covered=new Set(JSON.parse(pkg.files['analytics.json']).records.map(r=>r.mlbam_id))
 const expected=new Map()
 for(const y of [2025,2026])for(const r of JSON.parse(pkg.files['boards/pitcher-'+y+'.json']).records)if(!covered.has(r.mlbam_id))expected.set(r.mlbam_id+'-'+y,r)
 assert.deepEqual(Object.keys(s.records).sort(),[...expected.keys()].sort())
 const out={}
 for(const [k,r] of Object.entries(s.records)){
  const source=expected.get(k)
  keys(r,['mlbam_id','season','pitch_rows','xwoba_on_contact','arsenal','platoon','tto','tto_mix','usage','roles','separation'])
  assert.equal(r.mlbam_id,source.mlbam_id);assert.equal(r.season,source.season);assert.equal(r.pitch_rows,source.metrics.count_pitches.value);int(r.pitch_rows);num(r.xwoba_on_contact)
  for(const key of ['arsenal','platoon','tto','tto_mix','usage','roles','separation'])assert(Array.isArray(r[key]))
  assert(r.arsenal.length>0&&r.arsenal.length<=100);for(const p of r.arsenal)pitch(p,fields.arsenal)
  assert.equal(r.arsenal.reduce((a,p)=>a+p.pitch_count,0),r.pitch_rows)
  assert(r.platoon.length<=2);for(const p of r.platoon){keys(p,['label',...fields.platoon]);assert(['vs RHH','vs LHH'].includes(p.label));numeric(p,fields.platoon)}
  assert(r.tto.length<=4);for(const p of r.tto){keys(p,['label','turn',...fields.tto]);int(p.turn);assert(p.turn>=1&&p.turn<=4);txt(p.label);numeric(p,fields.tto)}
  assert(r.tto.reduce((a,p)=>a+p.pitch_count,0)<=r.pitch_rows)
  for(const p of r.tto_mix){keys(p,['label','turn','pitch_count','pitches']);txt(p.label);int(p.turn);int(p.pitch_count);assert(Array.isArray(p.pitches));for(const q of p.pitches)pitch(q,['pitch_count','usage_pct']);assert.equal(p.pitches.reduce((a,q)=>a+q.pitch_count,0),p.pitch_count)}
  for(const p of r.usage){keys(p,['count','pitch_type','pitch_name','pitch_count','usage_pct']);assert(/^[0-3]-[0-2]$/.test(p.count));txt(p.pitch_type);txt(p.pitch_name);numeric(p,['pitch_count','usage_pct'])}
  assert.equal(r.usage.reduce((a,p)=>a+p.pitch_count,0),r.pitch_rows)
  assert(r.roles.length<=7);for(const p of r.roles){keys(p,['label','metric','most_effective','best_vs_peers','cells']);txt(p.label);txt(p.metric);for(const x of ['most_effective','best_vs_peers']){assert(Array.isArray(p[x]));p[x].forEach(txt)}assert(Array.isArray(p.cells));for(const c of p.cells){keys(c,['pitch_type','value','percentile','sample','minimum','peer_count','status']);txt(c.pitch_type);num(c.value);num(c.percentile);assert(c.percentile===null||c.percentile>=0&&c.percentile<=100);int(c.sample);int(c.minimum);int(c.peer_count);txt(c.status)}}
  for(const p of r.separation){keys(p,['pitch_a','pitch_b',...fields.separation]);txt(p.pitch_a);txt(p.pitch_b);numeric(p,fields.separation)}
  out['fallback-pitchers/'+k+'.json']=JSON.stringify(r)
 }
 return out
}
export function loadPitcherSupplement(pkg,baseArchive){
 if(!existsSync(path))return {}
 return validatePitcherSupplement(JSON.parse(gunzipSync(readFileSync(path),{maxOutputLength:100_000_000}).toString('utf8')),pkg,createHash('sha256').update(readFileSync(baseArchive)).digest('hex'))
}
