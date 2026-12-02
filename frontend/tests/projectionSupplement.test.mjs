import {test} from 'node:test'
import assert from 'node:assert/strict'
import {validateProjection} from '../scripts/projection-supplement.mjs'
const r={mlbam_id:123,season:2026,metrics:{count_pitches:{value:20}}}
const pkg={files:{'analytics.json':JSON.stringify({records:[]}),'boards/hitter-2025.json':JSON.stringify({records:[]}),'boards/hitter-2026.json':JSON.stringify({records:[r]})}}
const s=()=>({schema_version:1,base_sha256:'base',authorization:'owner-directed-public-release',third_party_clearance:'unverified',records:{'123-2026':{mlbam_id:123,season:2026,pitch_rows:20,projection_2027:.345}}})
test('retains only forecast fields and exact coverage',()=>{const x=s();assert.equal(JSON.parse(validateProjection(x,pkg,'base')['fallback-projections/123-2026.json']).projection_2027,.345);x.records['123-2026'].projection_2027=null;validateProjection(x,pkg,'base');x.records['123-2026'].spray=[];assert.throws(()=>validateProjection(x,pkg,'base'))})
test('rejects stale base and invalid projection',()=>{assert.throws(()=>validateProjection(s(),pkg,'stale'));const x=s();x.records['123-2026'].projection_2027=2;assert.throws(()=>validateProjection(x,pkg,'base'))})
