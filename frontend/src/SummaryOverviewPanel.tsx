import {useRef} from 'react'
import type {CSSProperties} from 'react'
import type {SeasonSummary} from './types'
import {summaryOverview,overviewValue} from './summaryOverview'
import {summaryFindings,ordinalPercentile} from './summaryFindings'
import type {useSwingSupplement} from './FallbackSwingTracking'
import type {useProjectionSupplement} from './FallbackProjection'

export function SummaryOverview({row,swing,projection}:{row:SeasonSummary;swing:ReturnType<typeof useSwingSupplement>;projection:ReturnType<typeof useProjectionSupplement>}){
 const panel=useRef<HTMLDetailsElement>(null)
 const cards=summaryOverview(row,swing,projection)
 const findings=summaryFindings(row)
 function reveal(key:string){
  const root=panel.current?.closest('.summary-report-surface')
  const target=Array.from(root?.querySelectorAll<HTMLElement>('[data-overview-metric]')??[]).find(e=>e.dataset.overviewMetric===key)
  if(!target)return
  const details=target.closest('details')
  if(details)details.open=true
  target.style.scrollMarginTop='85px'
  target.scrollIntoView({block:'start'})
  target.focus({preventScroll:true})
 }
 return <details ref={panel} className="summary-report-section summary-overview-panel" data-role={row.role} open>
  <summary>{row.role==='hitter'?'Hitter':'Pitcher'} Overview</summary>
  <div className="summary-report-body">
   <p className="summary-snapshot-note">{row.season} · Full season</p>
   <dl className="summary-stat-grid" style={{'--stat-columns':row.role==='hitter'?4:3} as CSSProperties}>
    {cards.map(c=><div key={c.key} className="summary-report-stat"><dt>{c.label}</dt><dd>{c.values.map((v,i)=><span key={v.side??i} className="summary-swing-value">{v.side&&<small>{v.side}HH </small>}<strong>{overviewValue(c,v.value)}</strong></span>)}</dd>{c.previous&&<small className="summary-overview-prior">{c.previous.season}: {overviewValue(c,c.previous.value)} ({c.previous.change>0?'+':''}{c.previous.change.toFixed(c.digits)}{c.suffix==='%'?' pp':''})</small>}</div>)}
   </dl>
   <div className="summary-finding-availability">
    {([['strengths','Notable Strengths'],['investigate','Areas to Investigate']] as const).map(([key,label])=><section key={key}><h3>{label}</h3>
      {findings[key].length?findings[key].map(f=><button type="button" className="summary-finding-link" key={f.key} title={`Direction-adjusted percentile (higher is better): ${f.percentile.toFixed(1)}; ${f.sample.toLocaleString('en-US')} opportunities; ${f.peer_count} qualified peers${f.percentile>=75&&f.percentile<85?'; secondary strength threshold':f.percentile>15&&f.percentile<=25?'; secondary investigation threshold':''}. View supporting statistic.`} onClick={()=>reveal(f.key)}><strong>{f.label}</strong><small>{f.display} · {ordinalPercentile(f.percentile)} percentile</small></button>):<p>No qualified notable finding available for this summary.</p>}
    </section>)}
   </div>
  </div>
 </details>
}
