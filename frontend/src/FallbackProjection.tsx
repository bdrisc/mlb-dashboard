import {useEffect,useState} from 'react'
import {publicFull} from './api'
type Data={mlbam_id:number;season:number;projection_2027:number|null}
export function useProjectionSupplement(id:number,season:number,enabled:boolean){
 const [data,setData]=useState<Data|null>(null)
 useEffect(()=>{if(!publicFull||!enabled)return;let active=true;setData(null);fetch('/release-data/fallback-projections/'+id+'-'+season+'.json',{signal:AbortSignal.timeout(12000)}).then(r=>{if(!r.ok)throw Error('Unavailable');return r.json()}).then((v:Data)=>{if(active&&v.mlbam_id===id&&v.season===season)setData(v)}).catch(()=>{});return()=>{active=false}},[id,season,enabled])
 return enabled&&data&&data.mlbam_id===id&&data.season===season?data:null
}
export function FallbackProjection({data}:{data:Data|null}){
 if(!data)return null
 return <details className="summary-report-section" open><summary>2027 wOBA Projection</summary><div className="summary-report-body summary-forecast"><div className="summary-report-stat"><span>Projected wOBA</span><strong>{data.projection_2027===null?'—':data.projection_2027.toFixed(3).replace(/^0\./,'.')}</strong></div></div></details>
}
