import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'

const sha=b=>createHash('sha256').update(b).digest('hex')
const PIN={
 manifest:'106f8ee0509a08effbc6fe8651e51a9619a5604a5fc617a95629321e5355a464',
 summary:'6fd0e3739f44350aa6511d78cf56881cf6378fd769d92f7534788efba6fe8047',
 audit:'18b05dff5b8c7e87d839aeda18e15e21421ff1e2ab68f4994144658ca1dc1db7',
 report:'db81b19b3584ebca68a3c30010016e49e3f7b45fd1dbaba7f052fa3c37d4fdf8',
 leaderboards:'320734dbdd5dec8cb88c2e755fc75c28374e7e6985e3805161ab4f104446bc04',
}
const ranked=['xz_distance','angle_150','angle_distance','mean_150']
const neutral=['plate_sep','gain','flight_delta']
const metrics=[...ranked,...neutral]
const int=n=>Number.isSafeInteger(n)&&n>=0
const number=n=>typeof n==='number'&&Number.isFinite(n)
const policy={min_reference_pairs:100,min_metric_pairs:100,min_peers:20}

export function leagueMedians(rows){
 const out={}
 for(const key of neutral){
  const values=Object.values(rows).filter(r=>r.metrics.angle_150.n>=100&&r.metrics[key].n>=100&&number(r.metrics[key].value)).map(r=>r.metrics[key].value).sort((a,b)=>a-b)
  const n=values.length
  out[key]={value:n<20?null:(n%2?values[(n-1)/2]:(values[n/2-1]+values[n/2])/2),peer_n:n}
 }
 return out
}
function project(row,pitches){
 assert(int(row.pairs)&&row.pairs>0&&row.pairs<pitches,'Invalid pair denominator')
 assert(number(row.coverage_150)&&row.coverage_150>=0&&row.coverage_150<=1)
 const out={}
 for(const key of metrics){
  const m=row.metrics[key]
  assert(m&&int(m.n)&&m.n<=row.pairs&&(m.value===null||number(m.value)))
  assert.equal(m.value===null,m.n===0,'Metric missingness mismatch')
  assert(key==='gain'||m.value===null||m.value>=0)
  out[key]={value:m.value,n:m.n}
  if(ranked.includes(key)){
   assert(int(m.peer_n)&&m.peer_n<=1741)
   assert(m.percentile===null||number(m.percentile)&&m.percentile>=0&&m.percentile<=100)
   if(m.percentile!==null)assert(m.n>=100&&row.metrics.angle_150.n>=100&&m.peer_n>=20,'Ineligible percentile')
   out[key].percentile=m.percentile
   out[key].peer_n=m.peer_n
  }
 }
 assert(Math.abs(row.coverage_150-out.angle_150.n/row.pairs)<1e-9)
 return {pairs:row.pairs,coverage_150:row.coverage_150,metrics:out}
}

// Exact snapshot/shard identity and denominator checks precede projection.
// Input validation is separate from I/O so fixture tests can exercise it.
export function projectTunneling(pkg,summary,manifest,pitcherFiles){
 assert.equal(summary.schema,'tunneling-export-1');assert.equal(summary.scope,'FULL')
 assert.equal(manifest.schema,'tunneling-export-1');assert.equal(manifest.status,'PASS');assert.equal(manifest.coverage,'all')
 for(const [k,v] of Object.entries(policy))assert.equal(summary.policy[k],v)
 assert.deepEqual([...summary.policy.percentile_metrics].sort(),[...ranked].sort())
 const shards=new Map()
 for(const r of manifest.files){
  assert([2025,2026].includes(r.season)&&int(r.pitcher)&&r.pitcher>0&&int(r.rows)&&r.rows>0)
  const k=r.pitcher+'-'+r.season;assert(!shards.has(k),'Duplicate shard');shards.set(k,r.rows)
 }
 const covered=new Set(JSON.parse(pkg.files['analytics.json']).records.map(r=>r.mlbam_id))
 const boards=new Map(),out={},report={board_rows:0,summary_rows:0,fallback_rows:0,with_metrics:0,without_pairs:[],full_reports_excluded:0,metric_values_verified:0,percentile_values_verified:0,league_medians:{}}
 for(const year of [2025,2026]){
  const rows=summary.seasons[String(year)];assert(rows)
  const medians=leagueMedians(rows);report.league_medians[year]=medians
  for(const [id,row] of Object.entries(rows)){
   const k=id+'-'+year;assert(shards.has(k),'Summary without shard: '+k);project(row,shards.get(k));report.summary_rows++
  }
  for(const r of JSON.parse(pkg.files['boards/pitcher-'+year+'.json']).records){
   const k=r.mlbam_id+'-'+year
   assert(!boards.has(k),'Duplicate board row');boards.set(k,r.metrics.count_pitches.value)
   assert.equal(shards.get(k),r.metrics.count_pitches.value,'Pitch count mismatch: '+k)
   report.board_rows++
   if(covered.has(r.mlbam_id)){report.full_reports_excluded++;continue}
   const path='fallback-pitchers/'+k+'.json';assert(typeof pitcherFiles[path]==='string','Missing fallback profile: '+k)
   const existing=JSON.parse(pitcherFiles[path]);assert.equal(existing.mlbam_id,r.mlbam_id);assert.equal(existing.season,year);assert.equal(existing.pitch_rows,shards.get(k))
   const source=rows[String(r.mlbam_id)]
   const data=source?{status:'ok',...project(source,shards.get(k)),league_medians:medians}:{status:'no_pairs'}
   out[path]=JSON.stringify({...existing,tunneling:data})
   report.fallback_rows++
   if(source){
    report.with_metrics++
    const replay=JSON.parse(out[path]).tunneling
    for(const key of metrics){assert.equal(replay.metrics[key].value,source.metrics[key].value);assert.equal(replay.metrics[key].n,source.metrics[key].n);report.metric_values_verified++}
    for(const key of ranked){assert.equal(replay.metrics[key].percentile,source.metrics[key].percentile);assert.equal(replay.metrics[key].peer_n,source.metrics[key].peer_n);report.percentile_values_verified++}
    assert.equal(replay.pairs,source.pairs);assert.equal(replay.coverage_150,source.coverage_150)
    assert.deepEqual(replay.league_medians,medians)
   }else report.without_pairs.push(k)
  }
 }
 assert.equal(boards.size,shards.size,'Board/shard population mismatch')
 assert.equal(Object.keys(out).length,Object.keys(pitcherFiles).length,'Fallback population mismatch')
 return {files:out,report}
}
export function loadTunnelingReview(pkg,pitcherFiles,site){
 assert(site,'Supply local Phase 8B site candidate directory')
 const manifestBytes=readFileSync(join(site,'assets','manifest.json'))
 const summaryBytes=readFileSync(join(site,'assets','pitcher_tunneling_summary.json'))
 assert.equal(sha(manifestBytes),PIN.manifest,'Unknown candidate manifest')
 assert.equal(sha(summaryBytes),PIN.summary,'Unknown canonical summary')
 const manifest=JSON.parse(manifestBytes),summary=JSON.parse(summaryBytes)
 assert.equal(manifest.leaderboards.summary_sha256,PIN.summary)
 assert.equal(manifest.source_audit_sha256,PIN.audit)
 assert.equal(summary.source_report_sha256,PIN.report)
 assert.equal(summary.source_leaderboards_sha256,PIN.leaderboards)
 const result=projectTunneling(pkg,summary,manifest,pitcherFiles)
 assert.equal(result.report.summary_rows,1740);assert.equal(result.report.board_rows,1741)
 return {...result,report:{status:'PASS',scope:'localhost-only',public_release_approved:false,manifest_sha256:PIN.manifest,summary_sha256:PIN.summary,...result.report}}
}
