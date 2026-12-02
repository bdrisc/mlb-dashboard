import {useEffect,useState} from 'react'
import {publicFull} from './api'
type Row={label:string;pa:number;pitches?:number;share_pct?:number|null;avg_velocity?:number|null;avg:number|null;slg:number|null;xwoba:number|null;swing_pct:number|null;chase_pct:number|null;whiff_pct:number|null;hard_hit_pct:number|null;barrel_pct:number|null;avg_ev:number|null}
type Count={count:string;tracked:number;swings:number;whiffs:number;swing_pct:number|null;whiff_pct:number|null}
type Data={mlbam_id:number;season:number;families:Row[];platoon:Row[];counts:Count[]}
const common=[['pa','PA'],['avg','AVG'],['slg','SLG'],['xwoba','xwOBA'],['swing_pct','Swing%'],['chase_pct','Chase%'],['whiff_pct','Whiff%'],['hard_hit_pct','HH%'],['barrel_pct','Barrel%'],['avg_ev','Avg EV']] as const
function fmt(k:string,v:number|null|undefined){if(v==null)return '—';if(k==='pa'||k==='pitches')return v.toLocaleString('en-US');if(['avg','slg','xwoba'].includes(k))return v.toFixed(3).replace(/^0\./,'.');if(k==='share_pct')return v.toFixed(1)+'%';if(k.endsWith('_pct'))return (v*100).toFixed(1)+'%';return v.toFixed(1)}
function Table({rows,family=false}:{rows:Row[];family?:boolean}){
 const cols:ReadonlyArray<readonly [keyof Row,string]>=family?[['pitches','Pitches'],['avg_velocity','Avg Velo'],['share_pct','Share'],...common]:common
 return <div className="table-scroll" tabIndex={0} role="region" aria-label={family?'Pitch family performance':'Platoon splits'}><table className="summary-arsenal-table summary-hitter-table"><thead><tr><th scope="col">{family?'Group':'Opponent'}</th>{cols.map(([k,label])=><th key={k} scope="col">{label}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.label}><th scope="row">{r.label}</th>{cols.map(([k])=><td key={k}>{fmt(k,r[k] as number|null|undefined)}</td>)}</tr>)}</tbody></table></div>
}
export function FallbackHitterSections({playerId,season}:{playerId:number;season:number}){
 const [data,setData]=useState<Data|null>(null)
 useEffect(()=>{if(!publicFull)return;let active=true;setData(null);fetch('/release-data/fallback-hitters/'+playerId+'-'+season+'.json',{signal:AbortSignal.timeout(12000)}).then(r=>{if(!r.ok)throw Error('Unavailable');return r.json()}).then((v:Data)=>{if(active&&v.mlbam_id===playerId&&v.season===season&&Array.isArray(v.families)&&Array.isArray(v.platoon)&&Array.isArray(v.counts))setData(v)}).catch(()=>{});return()=>{active=false}},[playerId,season])
 if(!data)return null
 return <>
 <details className="summary-report-section" open><summary>Pitch Family Performance</summary><div className="summary-report-body"><div className="summary-arsenal-usage">{data.families.map(r=><div className="summary-usage-row" key={r.label}><span>{r.label}</span><div className="summary-usage-track"><div style={{width:(r.share_pct??0)+'%',background:'#358b96'}}/></div><strong>{fmt('share_pct',r.share_pct)}</strong></div>)}</div><Table rows={data.families} family/></div></details>
 <details className="summary-report-section" open><summary>Platoon Splits</summary><div className="summary-report-body"><Table rows={data.platoon}/></div></details>
 <details className="summary-report-section" open><summary>Swing Decisions by Count</summary><div className="summary-report-body">
 <div className="summary-count-legend"><span><i style={{background:'#087f8c'}}/>Swing%</span><span><i style={{background:'#d18a36'}}/>Whiff%</span></div>
 <div className="summary-count-scroll"><svg viewBox="0 0 640 222" role="img" aria-label="Swing rate and whiff rate by pre-pitch count">
 {[0,25,50,75,100].map(v=><g key={v}><line x1="42" x2="630" y1={184-v*1.65} y2={184-v*1.65} stroke="#dce1e6"/><text x="36" y={188-v*1.65} textAnchor="end">{v}%</text></g>)}
 {data.counts.map((c,i)=><g key={c.count}>{c.swing_pct!=null&&<rect x={48+i*49} y={184-c.swing_pct*165} width="16" height={c.swing_pct*165} fill="#087f8c"><title>{c.count}: Swing {fmt('swing_pct',c.swing_pct)}</title></rect>}{c.whiff_pct!=null&&<rect x={67+i*49} y={184-c.whiff_pct*165} width="16" height={c.whiff_pct*165} fill="#d18a36"><title>{c.count}: Whiff {fmt('whiff_pct',c.whiff_pct)}</title></rect>}<text x={65+i*49} y="202" textAnchor="middle">{c.count}</text></g>)}
 </svg></div><div className="summary-count-samples">{data.counts.map(c=><div key={c.count} title={c.swings+' swings · '+c.whiffs+' whiffs'}><strong>{c.count}</strong><span>{c.tracked.toLocaleString('en-US')} pitches</span><small>{fmt('swing_pct',c.swing_pct)} / {fmt('whiff_pct',c.whiff_pct)}</small></div>)}</div>
 </div></details>
 </>
}
