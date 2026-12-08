import {readFileSync,writeFileSync,mkdirSync,rmSync,readdirSync,statSync,existsSync} from 'node:fs'
import {resolve,dirname,relative} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {loadSupplement} from './hitter-supplement.mjs'
import {loadPitcherSupplement} from './pitcher-supplement.mjs'
import {loadSwingSupplement} from './swing-supplement.mjs'
import {loadProjection} from './projection-supplement.mjs'
import {loadTunnelingReview} from './tunneling-review.mjs'
import {pathToFileURL} from 'node:url'

const archive='public-release/snapshot.json.gz'
const generated='.public-release-generated'
const output='dist-public-full'
const expected={hitter_2025:673,hitter_2026:662,pitcher_2025:873,pitcher_2026:868}
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex')
const permitted=/^(?:teams\.json|summary\.json|analytics\.json|teams\/[1-9]\d*\.json|boards\/(?:hitter|pitcher)-(?:2025|2026)\.json|players\/[1-9]\d*(?:-summaries)?\.json)$/
export function validatePackage(pkg){
  assert.deepEqual(Object.keys(pkg).sort(),['files','info','sha256'])
  const {info,files,sha256}=pkg
  assert.equal(info.schema_version,1)
  assert.equal(info.edition,'public')
  assert.equal(info.authorization,'owner-directed-public-release')
  assert.equal(info.third_party_clearance,'unverified')
  assert.deepEqual(info.counts,expected)
  assert.equal(info.teams,30);assert.equal(info.reports,100)
  assert(Number.isSafeInteger(info.players)&&info.players>0)
  const paths=Object.keys(files).sort()
  assert.deepEqual(paths,Object.keys(sha256).sort())
  assert.equal(paths.length,info.file_count)
  for(const p of paths){
    assert(permitted.test(p),'Unexpected path: '+p)
    assert(typeof files[p]==='string'&&hash(files[p])===sha256[p],'Hash mismatch: '+p)
  }
  const read=p=>JSON.parse(files[p])
  const teams=read('teams.json').teams
  assert.equal(teams.length,30);assert.equal(new Set(teams.map(t=>t.id)).size,30)
  const reports=read('analytics.json')
  assert.equal(reports.edition,'public');assert.equal(reports.records.length,100)
  const original=JSON.parse(readFileSync('src/publicReportManifest.json','utf8')).records
  const key=r=>r.role+':'+r.mlbam_id+':'+r.season+':'+r.name
  assert.deepEqual(reports.records.map(key).sort(),original.map(key).sort())
  for(const r of reports.records){
    const prefix=r.role==='hitter'?'https://mlb-hitter-dashboard-flask.onrender.com/hitter-dashboard?hitter_id=':'https://mlb-pitch-intelligence.onrender.com/savant-card?pitcher_id='
    assert.equal(r.url,prefix+r.mlbam_id+'&season=2026');assert.equal(r.embed_url,null)
  }
  const needed=new Set(['teams.json','summary.json','analytics.json'])
  const playerIds=new Set()
  for(const t of teams){
    const p='teams/'+t.id+'.json';needed.add(p);const d=read(p)
    assert.deepEqual(d.team,t);assert.equal(d.roster.length,t.roster_count||0)
    for(const r of d.roster)playerIds.add(r.id)
  }
  for(const r of reports.records)playerIds.add(r.mlbam_id)
  for(const [k,n] of Object.entries(expected)){
    const p='boards/'+k.replace('_','-')+'.json';needed.add(p);const d=read(p)
    assert.equal(d.edition,'public');assert.equal(d.records.length,n)
    for(const r of d.records)playerIds.add(r.mlbam_id)
  }
  assert.equal(playerIds.size,info.players)
  let total=0
  for(const id of playerIds){
    const p='players/'+id+'.json',s='players/'+id+'-summaries.json'
    needed.add(p);needed.add(s)
    assert.equal(read(p).player.id,id)
    const stats=read(s);assert.equal(stats.edition,'public')
    assert(stats.records.every(r=>r.mlbam_id===id));total+=stats.records.length
  }
  assert.equal(total,3076)
  assert.deepEqual([...needed].sort(),paths)
  return pkg
}
function load(){return validatePackage(JSON.parse(gunzipSync(readFileSync(archive),{maxOutputLength:150_000_000}).toString('utf8')))}
function list(root){return readdirSync(root,{recursive:true}).map(String).filter(p=>statSync(resolve(root,p)).isFile()).map(p=>p.replaceAll('\\','/')).sort()}
function prepare(pkg,supplement,destination=generated){
  rmSync(destination,{recursive:true,force:true})
  for(const [p,s] of Object.entries({...pkg.files,...supplement})){
    const target=resolve(destination,'release-data',p);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,s,'utf8')
  }
  writeFileSync(resolve(destination,'release-data','release-info.json'),JSON.stringify(pkg.info),'utf8')
}
function verify(pkg,supplement){
  const root=resolve(output,'release-data')
  assert.deepEqual(list(root),[...Object.keys(pkg.files),...Object.keys(supplement),'release-info.json'].sort())
  for(const [p,s] of Object.entries({...pkg.files,...supplement}))assert.equal(readFileSync(resolve(root,p),'utf8'),s)
  assert.deepEqual(JSON.parse(readFileSync(resolve(root,'release-info.json'),'utf8')),pkg.info)
  assert(existsSync(resolve(output,'index.html')))
  for(const p of list(output))assert(p==='index.html'||/^assets\/[\w.-]+\.(js|css)$/.test(p)||p.startsWith('release-data/'),'Unexpected build asset '+p)
  assert(!existsSync(resolve(output,'review-data')))
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const pkg=load()
  const hitters=loadSupplement(pkg,archive)
  const pitchers=loadPitcherSupplement(pkg,archive)
  const swing=loadSwingSupplement(pkg,archive)
  const projection=loadProjection(pkg,archive)
  const supplement={...hitters,...pitchers,...swing,...projection}
  if(process.argv[2]==='prepare-tunneling-review'){
    assert(Object.keys(pitchers).length>0,'Existing pitcher supplement required')
    const review=loadTunnelingReview(pkg,pitchers,process.argv[3])
    prepare(pkg,{...supplement,...review.files},'.tunneling-review')
    writeFileSync('.tunneling-review/audit.json',JSON.stringify(review.report,null,2),'utf8')
    console.log(JSON.stringify(review.report,null,2))
  }
  else if(process.argv[2]==='prepare')prepare(pkg,supplement)
  else if(process.argv[2]==='verify')verify(pkg,supplement)
  else throw Error('Expected prepare or verify')
  console.log(JSON.stringify({status:'PASS',stage:process.argv[2],...pkg.info,hitter_supplement_records:Object.keys(hitters).length,pitcher_supplement_records:Object.keys(pitchers).length,swing_supplement_records:Object.keys(swing).length,projection_records:Object.keys(projection).length}))
}
