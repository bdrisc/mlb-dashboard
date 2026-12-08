type Metric={value:number|null;n:number;percentile?:number|null;peer_n?:number}
type Reference={value:number|null;peer_n:number}
const cards=[
 ['xz_distance','23.8-ft physical separation','in',2],
 ['angle_150','150-ms angular separation','°',3],
 ['angle_distance','23.8-ft angular separation','°',3],
 ['mean_150','Early-flight mean angle','°',3],
 ['plate_sep','Plate separation','in',2],
 ['gain','Late separation gain','in',2],
 ['flight_delta','Flight time differential','ms',1],
] as const
type MetricKey=typeof cards[number][0]
type RankedKey='xz_distance'|'angle_150'|'angle_distance'|'mean_150'
type NeutralKey='plate_sep'|'gain'|'flight_delta'
export type TunnelingData={status:'no_pairs'}|{status:'ok';pairs:number;coverage_150:number;metrics:Record<MetricKey,Metric>;league_medians:Record<NeutralKey,Reference>}
const ranked=new Set<MetricKey>(['xz_distance','angle_150','angle_distance','mean_150'] satisfies RankedKey[])
const valid=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)
const format=(v:unknown,unit:string,digits:number)=>valid(v)?v.toFixed(digits)+' '+unit:'—'

export function FallbackTunneling({data,season}:{data?:TunnelingData;season:number}){
 return <details className="summary-report-section" open><summary>Pitch Tunneling</summary><div className="summary-report-body">
 {data?.status==='ok'?<>
 <div className="fallback-tunneling-grid" aria-label={season+' full-season pitch tunneling statistics'}>
 {cards.map(([key,label,unit,digits])=>{
  const m=data.metrics[key]
  const isRanked=ranked.has(key)
  const pct=m.percentile
  const eligible=isRanked&&valid(pct)&&pct>=0&&pct<=100&&m.n>=100&&data.metrics.angle_150.n>=100&&(m.peer_n??0)>=20
  const reference=!isRanked?data.league_medians[key as NeutralKey]:undefined
  const description=season+' full regular season · '+data.pairs.toLocaleString('en-US')+' consecutive pairs · '+(100*data.coverage_150).toFixed(1)+'% 150-ms coverage. Valid pairs for this metric: '+m.n.toLocaleString('en-US')+'.'+(isRanked?' Higher percentile means smaller observed separation, not effectiveness. '+(m.peer_n??0)+' qualified peers.':' MLB median of qualified pitcher-season means; larger is not inherently better.')
  return <div className="fallback-tunneling-card" key={key} title={description} tabIndex={0} aria-label={label+'. '+format(m.value,unit,digits)+'. '+(isRanked?'Percentile: '+(eligible&&valid(pct)?pct.toFixed(1):'unavailable'):'MLB median: '+format(reference?.value,unit,digits))+'. '+description}>
   <span>{label}</span><strong>{format(m.value,unit,digits)}</strong>
   {isRanked?<>{eligible&&valid(pct)&&<progress max={100} value={pct} aria-label={label+' percentile'}/>}<small>Percentile: {eligible&&valid(pct)?pct.toFixed(1):'—'}</small></>:<small>MLB median: {reference&&(reference.peer_n>=20)?format(reference.value,unit,digits):'—'}</small>}
  </div>
 })}
 </div>
 <p className="summary-snapshot-note">Full regular season · Percentiles compare trajectory similarity, not effectiveness.</p>
 </>:<p className="summary-snapshot-note">{data?.status==='no_pairs'?'No qualifying consecutive pitch pairs recorded for this season.':'Validated tunneling statistics are unavailable for this season.'}</p>}
 </div></details>
}
