import {test} from 'node:test'
import assert from 'node:assert/strict'
import {summaryOverview,overviewValue,metricHistory} from '../src/summaryOverview.ts'
import {summaryFindings} from '../src/summaryFindings.ts'
const row={role:'hitter',mlbam_id:10,season:2026,name:'Test',teams:[],arsenal:[],metrics:{
 fg_wrc_plus:{value:125,status:'published_full_season'},woba_fg_weights:{value:.351,status:'ok'},
 xwoba:{value:.371,status:'incomplete_source'},decision_plus:{value:112,status:'retrospective_export'},
 respected_plus:{value:108,status:'not_qualified'}}}
test('eight approved cards; exact status gates and no inferred comparisons',()=>{
 const c=summaryOverview(row,null,null)
 assert.equal(c.length,8)
 assert.equal(c[0].values[0].value,125)
 assert.equal(c[1].values[0].value,.351)
 assert.equal(c[2].values[0].value,null)
 assert.equal(c[4].values[0].value,112)
 assert.equal(c[5].values[0].value,null)
 assert.equal(overviewValue(c[1],.351),'.351')
 assert.ok(c.every(v=>!('previous' in v)))
})
test('swing and projection require matching player, season and model scope',()=>{
 const swing={mlbam_id:10,season:2026,model_status:'season_side_descriptive',profiles:[{side:'R',contact_rate:110,xwobacon:107},{side:'L',contact_rate:99,xwobacon:null}]}
 const projection={mlbam_id:10,season:2026,projection_2027:.359}
 const c=summaryOverview(row,swing,projection)
 assert.deepEqual(c[6].values,[{side:'L',value:99},{side:'R',value:110}])
 assert.equal(c[3].values[0].value,.359)
 assert.equal(summaryOverview(row,{...swing,mlbam_id:11},{...projection,season:2025})[3].values[0].value,null)
 assert.equal(summaryOverview(row,{...swing,model_status:'not_qualified'},null)[6].values[0].value,null)
 assert.equal(summaryOverview(row,{...swing,profiles:[swing.profiles[0],swing.profiles[0]]},null)[6].values[0].value,null)
})
test('six pitcher cards, missing ERA is not estimated, zero is valid',()=>{
 const c=summaryOverview({...row,role:'pitcher',metrics:{xera:{value:3.2,status:'ok'},k_minus_bb_pct:{value:0,status:'ok'}}},null,null)
 assert.equal(c.length,6)
 assert.equal(c[0].values[0].value,null)
 assert.equal(c[1].values[0].value,3.2)
 assert.equal(overviewValue(c[2],0),'0.0%')
})


test('overview evidence must match role, player, season, source and live value',()=>{
 const r={...row,role:'pitcher',metrics:{xera:{value:3.2,status:'ok',source:'savant'}},
 overview_evidence:{role:'pitcher',mlbam_id:10,season:2026,
 values:{era:{value:3.1,source:'MLB Stats API'}},
 comparisons:{era:{current:3.1,previous:3.5,source:'MLB Stats API',season:2025},
 xera:{current:3.2,previous:3.9,source:'savant',season:2025}}}}
 let c=summaryOverview(r,null,null)
 assert.equal(c[0].values[0].value,3.1)
 assert.equal(c[0].previous.value,3.5)
 assert.equal(c[1].previous.value,3.9)
 r.overview_evidence.comparisons.xera.current=3.3
 assert.equal(summaryOverview(r,null,null)[1].previous,undefined)
 r.overview_evidence.mlbam_id=11
 c=summaryOverview(r,null,null)
 assert.equal(c[0].values[0].value,null)
 assert.equal(c[0].previous,undefined)
})

test('findings require a matching qualified metric and are not forced',()=>{
 const r={...row,metrics:{whiff_pct:{value:.2,status:'ok',source:'hitter_analysis'}},
 overview_evidence:{role:'hitter',mlbam_id:10,season:2026,values:{},comparisons:{},findings:[
 {key:'whiff_pct',value:.2,source:'hitter_analysis',percentile:90,sample:100,peer_count:240}]}}
 assert.equal(summaryFindings(r).strengths.length,1)
 r.overview_evidence.findings[0].sample=19
 assert.equal(summaryFindings(r).strengths.length,0)
 r.overview_evidence.findings[0].sample=100
 r.overview_evidence.findings[0].value=.21
 assert.equal(summaryFindings(r).strengths.length,0)
})

test('detailed history uses percentage points and rejects identity or source drift',()=>{
 const r={...row,metrics:{whiff_pct:{value:.23,status:'ok',source:'hitter_analysis'}},
 overview_evidence:{role:'hitter',mlbam_id:10,season:2026,values:{},comparisons:{whiff_pct:{current:.23,previous:.25,source:'hitter_analysis',season:2025}}}}
 assert.equal(metricHistory(r,'whiff_pct','fraction_pct'),'2025: 25.0% (−2.0 pp)')
 r.overview_evidence.comparisons.whiff_pct.source='other'
 assert.equal(metricHistory(r,'whiff_pct','fraction_pct'),null)
})

test('backup strength only if no primary and qualified',()=>{
 const r={...row,metrics:{whiff_pct:{value:.2,status:'ok',source:'hitter_analysis'}},overview_evidence:{role:'hitter',mlbam_id:10,season:2026,values:{},comparisons:{},findings:[{key:'whiff_pct',value:.2,source:'hitter_analysis',percentile:78,sample:100,peer_count:240}]}}
 assert.equal(summaryFindings(r).strengths.length,1)
 r.overview_evidence.findings[0].percentile=74.9
 assert.equal(summaryFindings(r).strengths.length,0)
 r.overview_evidence.findings[0].percentile=80
 r.overview_evidence.findings[0].sample=19
 assert.equal(summaryFindings(r).strengths.length,0)
 r.overview_evidence.findings[0].sample=100
 r.metrics.bb_pct={value:.1,status:'ok',source:'hitter_analysis'}
 r.overview_evidence.findings.push({key:'bb_pct',value:.1,source:'hitter_analysis',percentile:88,sample:100,peer_count:240})
 assert.deepEqual(summaryFindings(r).strengths.map(f=>f.key),['bb_pct'])
})

test('backup concern requires no primary, exact source, and qualified sample',()=>{
 const r={...row,metrics:{whiff_pct:{value:.2,status:'ok',source:'hitter_analysis'},bb_pct:{value:.1,status:'ok',source:'hitter_analysis'}},overview_evidence:{role:'hitter',mlbam_id:10,season:2026,values:{},comparisons:{},findings:[{key:'whiff_pct',value:.2,source:'hitter_analysis',percentile:20,sample:100,peer_count:240}]}}
 assert.equal(summaryFindings(r).investigate[0].label,'Whiff%')
 r.overview_evidence.findings[0].percentile=25.1
 assert.equal(summaryFindings(r).investigate.length,0)
 r.overview_evidence.findings[0].percentile=20
 r.overview_evidence.findings.push({key:'bb_pct',value:.1,source:'hitter_analysis',percentile:15,sample:100,peer_count:240})
 assert.deepEqual(summaryFindings(r).investigate.map(f=>f.key),['bb_pct'])
 r.overview_evidence.findings[0].sample=19
 r.overview_evidence.findings.pop()
 assert.equal(summaryFindings(r).investigate.length,0)
})
