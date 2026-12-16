import type {SeasonSummary,SummaryFinding} from './types'

const specs:Record<SeasonSummary['role'],Record<string,[string,string,string]>>={
 hitter:{
  woba_fg_weights:['Offensive production','production','ratio'],bb_pct:['Walk rate','discipline','fraction'],
  chase_pct:['Swing decisions outside the zone','discipline','fraction'],whiff_pct:['Swing-and-miss rate','contact','fraction'],
  z_contact_pct:['In-zone contact','contact','fraction'],barrel_pct:['Barrel rate','damage','fraction'],
  hard_hit_pct:['Hard-hit rate','damage','fraction'],xwoba:['Expected offensive production','production','ratio'],
 },
 pitcher:{
  k_minus_bb_pct:['Strikeout-minus-walk rate','command_results','percent'],walk_pct:['Walk rate','command_results','percent'],
  whiff_pct:['Swing-and-miss ability','miss','percent'],hard_hit_pct:['Hard-contact prevention','damage','percent'],
  barrel_pct:['Barrel prevention','damage','percent'],xwoba_against:['Expected outcomes allowed','production','ratio'],
 },
}
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)
export function summaryFindings(row:SeasonSummary){
 const e=row.overview_evidence
 const items: (SummaryFinding&{label:string;family:string;display:string})[]=[]
 if(e&&e.role===row.role&&e.season===row.season&&e.mlbam_id===row.mlbam_id&&Array.isArray(e.findings)){
  for(const f of e.findings){
   const spec=specs[row.role][f.key],cell=row.metrics[f.key]
   if(!spec||!cell||cell.status!=='ok'||cell.source!==f.source||!finite(cell.value)||cell.value!==f.value||
      !finite(f.percentile)||f.percentile<0||f.percentile>100||!Number.isSafeInteger(f.sample)||f.sample<20||
      !Number.isSafeInteger(f.peer_count)||f.peer_count<20||
      !(f.percentile>=75||f.percentile<=15))continue
   const [label,family,format]=spec
   const display=format==='ratio'?f.value.toFixed(3).replace(/^0\./,'.'):(format==='fraction'?f.value*100:f.value).toFixed(1)+'%'
   items.push({...f,label,family,display})
  }
 }
 function select(positive:boolean,minimum=85,limit=3){
  const seen=new Set<string>(),out:typeof items=[]
  for(const f of items.filter(x=>positive?x.percentile>=minimum:x.percentile<=15)
    .sort((a,b)=>(positive?b.percentile-a.percentile:a.percentile-b.percentile)||b.sample-a.sample||a.key.localeCompare(b.key))){
   if(seen.has(f.family))continue
   seen.add(f.family);out.push(f)
   if(out.length===limit)break
  }
  return out
 }
 const primary=select(true)
 return {strengths:primary.length?primary:select(true,75,1),investigate:select(false)}
}

export function ordinalPercentile(p:number){
 const n=Math.round(p),suffix=n%100>=11&&n%100<=13?'th':n%10===1?'st':n%10===2?'nd':n%10===3?'rd':'th'
 return n+suffix
}
