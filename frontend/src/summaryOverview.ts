import type {MetricCell,SeasonSummary} from './types'

type Spec={key:string;label:string;digits:number;statuses:string[];suffix?:string}
const hitter:Spec[]=[
 {key:'fg_wrc_plus',label:'wRC+',digits:0,statuses:['published_full_season']},
 {key:'woba_fg_weights',label:'wOBA',digits:3,statuses:['ok']},
 {key:'xwoba',label:'xwOBA',digits:3,statuses:['ok']},
 {key:'forecast_woba',label:'2027 Proj. wOBA',digits:3,statuses:[]},
 {key:'decision_plus',label:'Decision+',digits:0,statuses:['retrospective_export']},
 {key:'respected_plus',label:'Respected+',digits:0,statuses:['retrospective_export']},
 {key:'contact_rate',label:'cSwing+',digits:0,statuses:[]},
 {key:'xwobacon',label:'dSwing+',digits:0,statuses:[]},
]
const pitcher:Spec[]=[
 {key:'era',label:'ERA',digits:2,statuses:['ok']},
 {key:'xera',label:'xERA',digits:2,statuses:['ok']},
 {key:'k_minus_bb_pct',label:'K-BB%',digits:1,statuses:['ok'],suffix:'%'},
 {key:'stuff_plus',label:'Stuff+',digits:0,statuses:['ok']},
 {key:'location_plus',label:'Location+',digits:0,statuses:['ok']},
 {key:'pitching_plus',label:'Pitching+',digits:0,statuses:['ok']},
]
type SwingProfile={side:'L'|'R';contact_rate:number|null;xwobacon:number|null}
type SwingData={mlbam_id:number;season:number;profiles:SwingProfile[];model_status:string}
type ProjectionData={mlbam_id:number;season:number;projection_2027:number|null}
export type OverviewValue={side?:'L'|'R';value:number|null}
export type OverviewCard={key:string;label:string;digits:number;suffix?:string;values:OverviewValue[];previous?:{season:number;value:number;change:number}}
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)
function accepted(cell:MetricCell|undefined,spec:Spec):number|null{
 return cell&&spec.statuses.includes(cell.status)&&finite(cell.value)?cell.value:null
}
// Fallback summaries do not carry certified league ranks or per-year qualification
// receipts. Never infer findings, historical deltas, or percentile colors from them.
export function summaryOverview(row:SeasonSummary,swing:SwingData|null,projection:ProjectionData|null):OverviewCard[]{
 const e=row.overview_evidence
 const evidence=e&&e.role===row.role&&e.mlbam_id===row.mlbam_id&&e.season===row.season?e:undefined
 const sources:Record<string,string>={fg_wrc_plus:'fangraphs',woba_fg_weights:'hitter_analysis',xwoba:'published_baseball_savant',era:'MLB Stats API',xera:'savant',k_minus_bb_pct:'pitcher_profile'}
 const matchingSwing=row.role==='hitter'&&swing?.mlbam_id===row.mlbam_id&&swing.season===row.season&&swing.model_status==='season_side_descriptive'
 const matchingProjection=row.role==='hitter'&&row.season===2026&&projection?.mlbam_id===row.mlbam_id&&projection.season===row.season
 return (row.role==='hitter'?hitter:pitcher).map(spec=>{
  let values:OverviewValue[]=[{value:accepted(row.metrics[spec.key],spec)}]
  if(spec.key==='era'){
   const era=evidence?.values?.era
   if(era?.source==='MLB Stats API'&&finite(era.value)&&era.value>=0)values=[{value:era.value}]
  }
  if(spec.key==='forecast_woba')values=[{value:matchingProjection&&finite(projection.projection_2027)?projection.projection_2027:null}]
  if(matchingSwing&&(spec.key==='contact_rate'||spec.key==='xwobacon')){
   const key=spec.key
   const profiles=swing.profiles.filter(p=>p.side==='L'||p.side==='R')
   // A malformed duplicate batting-side row is not a legitimate model profile.
   if(profiles.length&&new Set(profiles.map(p=>p.side)).size===profiles.length){
    values=[...profiles].sort((a,b)=>a.side.localeCompare(b.side)).map(p=>({side:p.side,value:finite(p[key])?p[key]:null}))
   }
  }
  const card:OverviewCard={key:spec.key,label:spec.label,digits:spec.digits,suffix:spec.suffix,values}
  const pair=evidence?.comparisons?.[spec.key],v=values[0]?.value,source=sources[spec.key]
  const actualSource=spec.key==='era'?evidence?.values?.era?.source:row.metrics[spec.key]?.source
  if(row.season===2026&&pair?.season===2025&&source&&actualSource===source&&pair.source===source&&finite(v)&&finite(pair.current)&&finite(pair.previous)&&Math.abs(v-pair.current)<=1e-9){
   card.previous={season:2025,value:pair.previous,change:Number((v-pair.previous).toFixed(spec.digits))}
  }
  return card
 })
}
export function overviewValue(card:OverviewCard,value:number|null){
 if(!finite(value))return '—'
 const formatted=value.toFixed(card.digits)
 return (card.digits===3?formatted.replace(/^0\./,'.'):formatted)+(card.suffix??'')
}

const detailedSources:Record<string,string>={
 woba_fg_weights:'hitter_analysis',bb_pct:'hitter_analysis',chase_pct:'hitter_analysis',
 z_contact_pct:'hitter_analysis',xwoba:'published_baseball_savant',
 k_minus_bb_pct:'pitcher_profile',walk_pct:'pitcher_profile',xera:'savant',xwoba_against:'savant',
}
export function metricHistory(row:SeasonSummary,key:string,format:string){
 const e=row.overview_evidence
 if(row.season!==2026||!e||e.role!==row.role||e.season!==row.season||e.mlbam_id!==row.mlbam_id)return null
 const cell=row.metrics[key],pair=e.comparisons?.[key]
 const source=['whiff_pct','barrel_pct','hard_hit_pct'].includes(key)?(row.role==='hitter'?'hitter_analysis':'pitcher_profile'):detailedSources[key]
 const allowed=row.role==='hitter'?['woba_fg_weights','bb_pct','chase_pct','z_contact_pct','xwoba','whiff_pct','barrel_pct','hard_hit_pct']:['k_minus_bb_pct','walk_pct','xera','xwoba_against','whiff_pct','barrel_pct','hard_hit_pct']
 if(!allowed.includes(key)||!source||cell?.status!=='ok'||cell.source!==source||!pair||pair.season!==2025||pair.source!==source||!finite(cell.value)||!finite(pair.current)||!finite(pair.previous)||Math.abs(cell.value-pair.current)>1e-9)return null
 const percent=format==='fraction_pct'||format==='percent',scale=format==='fraction_pct'?100:1
 const digits=percent?1:format==='ratio'?3:2
 const delta=Number(((pair.current-pair.previous)*scale).toFixed(digits))
 const prior=(pair.previous*scale).toFixed(digits)
 return '2025: '+(format==='ratio'?prior.replace(/^0\./,'.'):prior)+(percent?'%':'')+' ('+(delta>0?'+':delta<0?'−':'')+Math.abs(delta).toFixed(digits)+(percent?' pp':'')+')'
}
