import {useEffect,useState} from 'react'
import {publicFull} from './api'
type Metric={value:number|null;source:'savant'|'local';sample:number}
type Profile={side:'L'|'R';contact_rate:number|null;xwobacon:number|null}
type Data={mlbam_id:number;season:number;metrics:Record<string,Metric>;profiles:Profile[];model_status:string}
const fields=[['attack_angle','Attack Angle','°'],['tilt','Swing Path Tilt','°'],['attack_direction','Attack Direction','°'],['contact_x','Contact Position X',' in'],['contact_y','Contact Position Y',' in']] as const
export function useSwingSupplement(playerId:number,season:number,enabled:boolean){
 const [data,setData]=useState<Data|null>(null)
 useEffect(()=>{if(!publicFull||!enabled)return;let active=true;setData(null);fetch('/release-data/fallback-swing/'+playerId+'-'+season+'.json',{signal:AbortSignal.timeout(12000)}).then(r=>{if(!r.ok)throw Error('Unavailable');return r.json()}).then((v:Data)=>{if(active&&v.mlbam_id===playerId&&v.season===season&&v.metrics&&Array.isArray(v.profiles))setData(v)}).catch(()=>{});return()=>{active=false}},[playerId,season,enabled])
 return enabled&&data&&data.mlbam_id===playerId&&data.season===season?data:null
}
export function SwingTrackingCards({data}:{data:Data}){
 return <>
 {fields.map(([k,label,unit])=>{const m=data.metrics[k];const value=m.value===null?'—':m.value.toFixed(1)+unit;return <div className="summary-report-stat" key={k} title={m.source==='savant'?'Baseball Savant regular season · '+m.sample.toLocaleString('en-US')+' competitive swings overall; metric-specific sample may differ':'Local calculation · '+m.sample.toLocaleString('en-US')+' measured competitive swings'}><dt>{label}</dt><dd>{value}</dd></div>})}
 {([['contact_rate','cSwing+','Model-supported contact ability'],['xwobacon','dSwing+','Model-supported damage on contact']] as const).map(([k,label,definition])=><div className="summary-report-stat summary-swing-plus" key={k} title={data.profiles.length?definition+' · Player-held-out same-season descriptive index; 100 = reference mean, 10 = one standard deviation. Not a forecast.': 'No eligible full-season batting-side model profile.'}><dt>{label}</dt><dd>{data.profiles.length?data.profiles.map(p=><span key={p.side} className="summary-swing-value">{data.profiles.length>1&&<small>{p.side}HH</small>}<strong>{p[k]===null?'—':p[k].toFixed(0)}</strong></span>):'—'}</dd></div>)}
 </>
}
