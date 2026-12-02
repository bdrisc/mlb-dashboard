import {test} from 'node:test'
import assert from 'node:assert/strict'
import {publicEmbedUrl} from '../src/publicEmbed.ts'

const origin='https://my-mlb-hub.onrender.com'
const hitter={role:'hitter',mlbam_id:691718,name:'Example',season:2026,url:'https://mlb-hitter-dashboard-flask.onrender.com/hitter-dashboard?hitter_id=691718&season=2026',embed_url:null}
const pitcher={role:'pitcher',mlbam_id:519242,name:'Example',season:2026,url:'https://mlb-pitch-intelligence.onrender.com/savant-card?pitcher_id=519242&season=2026',embed_url:null}
test('only exact hosted report URLs on exact Hub origin',()=>{
  for(const record of [hitter,pitcher]){
    assert.equal(publicEmbedUrl(record,origin),record.url+'&hub_embed=1')
    for(const other of ['http://localhost:5174','http://127.0.0.1:5175',origin+'.evil.test','http://my-mlb-hub.onrender.com'])assert.equal(publicEmbedUrl(record,other),null)
    for(const changed of [{season:2025},{url:record.url+'&extra=1'},{mlbam_id:0},{mlbam_id:1},{url:'http://127.0.0.1:5000/hitter-dashboard'},{role:'other'}])assert.equal(publicEmbedUrl({...record,...changed},origin),null)
  }
})
