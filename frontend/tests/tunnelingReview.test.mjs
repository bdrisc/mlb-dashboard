import {test} from 'node:test'
import assert from 'node:assert/strict'
import {projectTunneling,leagueMedians} from '../scripts/tunneling-review.mjs'
const ranked=['xz_distance','angle_150','angle_distance','mean_150'],neutral=['plate_sep','gain','flight_delta']
function row(value=3,n=110,peer=20){
 const metrics=Object.fromEntries([...ranked,...neutral].map(k=>[k,{value,n,...(ranked.includes(k)?{percentile:n>=100?50:null,peer_n:peer}:{})}]))
 return {pairs:120,coverage_150:n/120,metrics}
}
function fixture(){
 const rows=Object.fromEntries(Array.from({length:20},(_,i)=>[String(i+100),row(i+1)]))
 const summary={schema:'tunneling-export-1',scope:'FULL',policy:{min_reference_pairs:100,min_metric_pairs:100,min_peers:20,percentile_metrics:ranked},seasons:{2025:rows,2026:{}}}
 const ids=[...Object.keys(rows).map(Number),999]
 const manifest={schema:'tunneling-export-1',status:'PASS',coverage:'all',files:ids.map(pitcher=>({season:2025,pitcher,rows:200}))}
 const pkg={files:{'analytics.json':JSON.stringify({records:[{mlbam_id:100}]}),'boards/pitcher-2025.json':JSON.stringify({records:ids.map(mlbam_id=>({mlbam_id,season:2025,metrics:{count_pitches:{value:200}}}))}),'boards/pitcher-2026.json':JSON.stringify({records:[]})}}
 const files=Object.fromEntries(ids.filter(id=>id!==100).map(mlbam_id=>['fallback-pitchers/'+mlbam_id+'-2025.json',JSON.stringify({mlbam_id,season:2025,pitch_rows:200,arsenal:[],separation:[]})]))
 return {pkg,summary,manifest,files}
}
function run(f){return projectTunneling(f.pkg,f.summary,f.manifest,f.files)}
test('joins exact identity, preserves legacy fields, excludes full reports and retains no-pair status',()=>{
 const f=fixture(),r=run(f)
 assert.equal(r.report.fallback_rows,20);assert.equal(r.report.with_metrics,19)
 assert.equal(r.report.metric_values_verified,133);assert.equal(r.report.percentile_values_verified,76)
 assert.deepEqual(r.report.without_pairs,['999-2025'])
 assert(!r.files['fallback-pitchers/100-2025.json'])
 const x=JSON.parse(r.files['fallback-pitchers/101-2025.json'])
 assert.deepEqual(x.separation,[]);assert.deepEqual(x.tunneling.metrics,f.summary.seasons[2025][101].metrics)
 assert.equal(x.tunneling.league_medians.plate_sep.value,10.5)
 assert.deepEqual(JSON.parse(r.files['fallback-pitchers/999-2025.json']).tunneling,{status:'no_pairs'})
})
test('median qualification is metric-specific, full-season population, no fallback-only ranking',()=>{
 const f=fixture(),rows=f.summary.seasons[2025]
 rows[100].metrics.gain.n=99
 assert.deepEqual(leagueMedians(rows).gain,{value:null,peer_n:19})
 assert.deepEqual(leagueMedians(rows).plate_sep,{value:10.5,peer_n:20})
})
test('rejects snapshot/shard and identity mismatches',()=>{
 let f=fixture();f.manifest.files[0].rows=201;assert.throws(()=>run(f),/Pitch count mismatch/)
 f=fixture();delete f.files['fallback-pitchers/101-2025.json'];assert.throws(()=>run(f),/Missing fallback profile/)
 f=fixture();f.manifest.files.push(f.manifest.files[0]);assert.throws(()=>run(f),/Duplicate shard/)
 f=fixture();f.summary.seasons[2025][101].metrics.xz_distance.n=121;assert.throws(()=>run(f))
 f=fixture();f.summary.seasons[2025][101].metrics.xz_distance.n=99;assert.throws(()=>run(f),/Ineligible percentile/)
})
