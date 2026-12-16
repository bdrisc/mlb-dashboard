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
export type OverviewCard={key:string;label:string;digits:number;suffix?:string;values:OverviewValue[]}
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)
function accepted(cell:MetricCell|undefined,spec:Spec):number|null{
 return cell&&spec.statuses.includes(cell.status)&&finite(cell.value)?cell.value:null
}
// Fallback summaries do not carry certified league ranks or per-year qualification
// receipts. Never infer findings, historical deltas, or percentile colors from them.
export function summaryOverview(row:SeasonSummary,swing:SwingData|null,projection:ProjectionData|null):OverviewCard[]{
 const matchingSwing=row.role==='hitter'&&swing?.mlbam_id===row.mlbam_id&&swing.season===row.season&&swing.model_status==='season_side_descriptive'
 const matchingProjection=row.role==='hitter'&&row.season===2026&&projection?.mlbam_id===row.mlbam_id&&projection.season===row.season
 return (row.role==='hitter'?hitter:pitcher).map(spec=>{
  let values:OverviewValue[]=[{value:accepted(row.metrics[spec.key],spec)}]
  if(spec.key==='forecast_woba')values=[{value:matchingProjection&&finite(projection.projection_2027)?projection.projection_2027:null}]
  if(matchingSwing&&(spec.key==='contact_rate'||spec.key==='xwobacon')){
   const key=spec.key
   const profiles=swing.profiles.filter(p=>p.side==='L'||p.side==='R')
   // A malformed duplicate batting-side row is not a legitimate model profile.
   if(profiles.length&&new Set(profiles.map(p=>p.side)).size===profiles.length){
    values=[...profiles].sort((a,b)=>a.side.localeCompare(b.side)).map(p=>({side:p.side,value:finite(p[key])?p[key]:null}))
   }
  }
  return {key:spec.key,label:spec.label,digits:spec.digits,suffix:spec.suffix,values}
 })
}
export function overviewValue(card:OverviewCard,value:number|null){
 if(!finite(value))return '—'
 const formatted=value.toFixed(card.digits)
 return (card.digits===3?formatted.replace(/^0\./,'.'):formatted)+(card.suffix??'')
}
