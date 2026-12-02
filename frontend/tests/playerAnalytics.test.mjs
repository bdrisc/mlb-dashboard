import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {playerAnalyticsView} from '../src/playerAnalytics.ts'
import {publicEmbedUrl} from '../src/publicEmbed.ts'
const manifest=JSON.parse(readFileSync(new URL('../../backend/app/public_dashboard_manifest.json',import.meta.url),'utf8'))
// The committed manifest stores identities; the coverage API constructs report URLs.
const records=manifest.records.map(r=>({...r,url:(r.role==='hitter'?'https://mlb-hitter-dashboard-flask.onrender.com/hitter-dashboard?hitter_id=':'https://mlb-pitch-intelligence.onrender.com/savant-card?pitcher_id=')+r.mlbam_id+'&season='+r.season,embed_url:null}))
const publicCoverage={edition:'public',status:'ready',seasons:[2026],source:'test',records}
test('every public manifest player gets dashboard instead of summary',()=>{
  assert.equal(manifest.records.length,100)
  for(const r of records){
    const view=playerAnalyticsView(publicCoverage,false,r.mlbam_id)
    assert.equal(view.kind,'dashboard')
    assert.equal(view.edition,'public')
    assert.ok(view.reports.some(x=>x.role===r.role&&x.season===r.season))
    assert.ok(view.reports.every(x=>x.mlbam_id===r.mlbam_id))
    assert.equal(publicEmbedUrl(r,'https://my-mlb-hub.onrender.com'),r.url+'&hub_embed=1')
    assert.equal(publicEmbedUrl(r,'http://127.0.0.1:5178'),null)
  }
  assert.equal(playerAnalyticsView(publicCoverage,false,-1).kind,'summary')
})
test('private selection supports all manifest seasons and two-way players, newest first',()=>{
  const record={mlbam_id:123,name:'Example',role:'hitter',season:2025,url:'http://127.0.0.1:5000/example',embed_url:'http://127.0.0.1:5000/example'}
  const coverage={edition:'private',status:'ready',seasons:[2025,2026],source:'test',records:[record,{...record,mlbam_id:456},{...record,season:2026,role:'pitcher'},{...record,season:2026}]}
  const view=playerAnalyticsView(coverage,false,123)
  assert.equal(view.kind,'dashboard')
  assert.deepEqual(view.reports.map(r=>[r.season,r.role]),[[2026,'hitter'],[2026,'pitcher'],[2025,'hitter']])
  assert.equal(view.reports[2].embed_url,record.embed_url)
  assert.equal(playerAnalyticsView(coverage,false,789).kind,'summary')
})
test('loading or unavailable coverage is never classified as no dashboard',()=>{
  assert.equal(playerAnalyticsView(null,false,1).kind,'loading')
  assert.equal(playerAnalyticsView(null,true,1).kind,'unavailable')
  assert.equal(playerAnalyticsView({...publicCoverage,status:'unavailable'},false,1).kind,'unavailable')
})
