import type {CSSProperties} from 'react'
import type {SeasonSummary} from './types'
import {summaryOverview,overviewValue} from './summaryOverview'
import type {useSwingSupplement} from './FallbackSwingTracking'
import type {useProjectionSupplement} from './FallbackProjection'

export function SummaryOverview({row,swing,projection}:{row:SeasonSummary;swing:ReturnType<typeof useSwingSupplement>;projection:ReturnType<typeof useProjectionSupplement>}){
 const cards=summaryOverview(row,swing,projection)
 return <details className="summary-report-section" open>
  <summary>{row.role==='hitter'?'Hitter':'Pitcher'} Overview</summary>
  <div className="summary-report-body">
   <p className="summary-snapshot-note">{row.season} · Full season</p>
   <dl className="summary-stat-grid" style={{'--stat-columns':row.role==='hitter'?4:3} as CSSProperties}>
    {cards.map(c=><div key={c.key} className="summary-report-stat"><dt>{c.label}</dt><dd>{c.values.map((v,i)=><span key={v.side??i} className="summary-swing-value">{v.side&&<small>{v.side}HH </small>}<strong>{overviewValue(c,v.value)}</strong></span>)}</dd>{c.previous&&<small className="summary-overview-prior">{c.previous.season}: {overviewValue(c,c.previous.value)} ({c.previous.change>0?'+':''}{c.previous.change.toFixed(c.digits)}{c.suffix==='%'?' pp':''})</small>}</div>)}
   </dl>
   <div className="summary-finding-availability">
    <section><h3>Notable Strengths</h3><p>Qualified league comparisons unavailable in this summary.</p></section>
    <section><h3>Areas to Investigate</h3><p>Qualified league comparisons unavailable in this summary.</p></section>
   </div>
  </div>
 </details>
}
