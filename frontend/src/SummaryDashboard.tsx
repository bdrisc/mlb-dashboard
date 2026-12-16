import {useRef,useState} from 'react'
import {FallbackHitterSections} from './FallbackHitterSections'
import {SwingTrackingCards,useSwingSupplement} from './FallbackSwingTracking'
import {FallbackProjection,useProjectionSupplement} from './FallbackProjection'
import {SummaryOverview} from './SummaryOverviewPanel'
import {metricHistory} from './summaryOverview'
import {SummarySectionNav} from './SummarySectionNav'
import {FallbackPitcherSections,usePitcherSupplement} from './FallbackPitcherSections'
import type {CSSProperties} from 'react'
import type {MetricCell,MetricDefinition,SeasonSummary} from './types'
import {primarySummary,summaryPercent,summaryLabel,ARSENAL_VIEWS,ARSENAL_LABELS,arsenalValue} from './summaryLayout'

type Pitch=SeasonSummary['arsenal'][number]
const palette=['#cf4446','#e3a13b','#429d91','#5277b2','#8963a8','#c87d9f','#8a9e45','#79959f']
const pitchName=(p:Pitch)=>String(p.pitch_name??p.pitch_type??'Unknown')
function pitchColor(p:Pitch,i:number){const colors:Record<string,string>={FF:'#d94b50',SI:'#e7983b',FC:'#9b6abd',SL:'#e4bb45',ST:'#b49a42',CU:'#527fb7',KC:'#7855a1',CH:'#44a58e',FS:'#46a5bc',SV:'#a45e83',KN:'#8c9a65'};return colors[String(p.pitch_type)]??palette[i%palette.length]}
function numeric(v:unknown):v is number{return typeof v==='number'&&Number.isFinite(v)}
function Arsenal({row,movementOnly=false}:{row:SeasonSummary;movementOnly?:boolean}){
 const [view,setView]=useState<typeof ARSENAL_VIEWS[number]['id']>('results')
 const pitches=[...row.arsenal].sort((a,b)=>(numeric(b.usage_pct)?b.usage_pct:0)-(numeric(a.usage_pct)?a.usage_pct:0))
 const columns=['pitch_name','pitch_count','usage_pct',...(ARSENAL_VIEWS.find(v=>v.id===view)??ARSENAL_VIEWS[0]).keys]
 const points=pitches.map((p,i)=>({p,i})).filter(({p})=>numeric(p.horizontal_break)&&numeric(p.vertical_break))
 const bound=Math.max(20,Math.ceil(Math.max(0,...points.flatMap(({p})=>[Math.abs(Number(p.horizontal_break)),Math.abs(Number(p.vertical_break))]))/5)*5)
 const X=(v:number)=>48+(v+bound)/(2*bound)*210,Y=(v:number)=>18+(bound-v)/(2*bound)*210
 return <>
  {!movementOnly&&<details className="summary-report-section" open><summary>Arsenal Performance</summary><div className="summary-report-body">
    <div className="summary-arsenal-usage">{pitches.filter(p=>numeric(p.usage_pct)&&p.usage_pct>=0).map((p,i)=><div key={i} className="summary-usage-row"><span>{pitchName(p)}</span><div className="summary-usage-track"><div style={{width:Math.min(100,Number(p.usage_pct))+'%',background:pitchColor(p,pitches.indexOf(p))}}/></div><strong>{arsenalValue('usage_pct',p.usage_pct)}</strong></div>)}</div>
    <div className="summary-arsenal-tabs" role="group" aria-label="Arsenal table view">{ARSENAL_VIEWS.map(v=><button key={v.id} type="button" aria-pressed={view===v.id} onClick={()=>setView(v.id)}>{v.label}</button>)}</div>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Arsenal performance table"><table className="summary-arsenal-table"><thead><tr>{columns.map(k=><th scope="col" key={k}>{ARSENAL_LABELS[k]}</th>)}</tr></thead><tbody>{pitches.map((p,i)=><tr key={i}>{columns.map(k=>k==='pitch_name'?<th scope="row" key={k}><span className="summary-pitch-dot" style={{background:pitchColor(p,i)}}/>{pitchName(p)}</th>:<td key={k}>{arsenalValue(k,p[k])}</td>)}</tr>)}</tbody></table></div>
  </div></details>}
  {!!points.length&&<details className="summary-report-section" open><summary>Shape and Usage</summary><div className="summary-report-body summary-movement"><h3>Movement Profile</h3>
   <svg viewBox="0 0 290 264" role="img" aria-label="Season-average pitch movement in source horizontal break coordinates">
     {[-bound,-bound/2,0,bound/2,bound].map(v=><g key={v}><line x1={X(v)} x2={X(v)} y1={18} y2={228} stroke={v===0?'#8899a2':'#dce1e6'}/><line x1={48} x2={258} y1={Y(v)} y2={Y(v)} stroke={v===0?'#8899a2':'#dce1e6'}/><text x={X(v)} y={242} textAnchor="middle">{v}</text><text x={39} y={Y(v)+3} textAnchor="end">{v}</text></g>)}
     <text x="153" y="258" textAnchor="middle">Horizontal break (in)</text><text transform="translate(12 123) rotate(-90)" textAnchor="middle">IVB (in)</text>
     {points.map(({p,i})=><circle key={i} cx={X(Number(p.horizontal_break))} cy={Y(Number(p.vertical_break))} r="6" fill={pitchColor(p,i)} stroke="#fff" strokeWidth="1.5"><title>{pitchName(p)}: HB {arsenalValue('horizontal_break',p.horizontal_break)}, IVB {arsenalValue('vertical_break',p.vertical_break)}</title></circle>)}
   </svg><div className="summary-movement-legend">{points.map(({p,i})=><span key={i}><i style={{background:pitchColor(p,i)}}/>{pitchName(p)}</span>)}</div>
  </div></details>}
 </>
}
export function SummaryDashboard({row,defs,format,provenance}:{row:SeasonSummary;defs:MetricDefinition[];format:(c:MetricCell|undefined,d:MetricDefinition)=>string;provenance:(c:MetricCell|undefined,d:MetricDefinition)=>string}){
 const surface=useRef<HTMLDivElement>(null)
 const {groups,references}=primarySummary(row,defs)
 const pitcherData=usePitcherSupplement(row.mlbam_id,row.season,row.role==='pitcher')
 const swingData=useSwingSupplement(row.mlbam_id,row.season,row.role==='hitter')
 const projectionData=useProjectionSupplement(row.mlbam_id,row.season,row.role==='hitter')
 if(pitcherData){const group=groups.find(g=>g.title==='Contact Quality Allowed');if(group)group.metrics.push({key:'xwoba_on_contact',label:'xwOBAcon',group:'Contact Quality Allowed',format:'ratio',source:'Pitcher dashboard'})}
 const cell=(d:MetricDefinition):MetricCell|undefined=>d.key==='xwoba_on_contact'&&pitcherData?{value:pitcherData.xwoba_on_contact,status:pitcherData.xwoba_on_contact==null?'not_available':'ok'}:row.metrics[d.key]
 function shown(d:MetricDefinition){
  const v=cell(d)?.value
  if(typeof v==='number'&&Number.isFinite(v)){
   if(row.role==='pitcher'&&['fip','xfip','siera','xera'].includes(d.key))return v.toFixed(2)
   if(['decision_plus','respected_plus','stuff_plus','location_plus','pitching_plus','fg_wrc_plus'].includes(d.key))return Math.round(v).toLocaleString('en-US')
   if(['avg_swing_length','savant_avg_swing_length'].includes(d.key))return v.toFixed(2)
  }
  return format(cell(d),d)
 }
 function tiles(metrics:MetricDefinition[],columns:number,advanced=false){
  return <dl className="summary-stat-grid" style={{'--stat-columns':columns} as CSSProperties}>{metrics.map(d=><div key={d.key} className="summary-report-stat" data-overview-metric={d.key} tabIndex={-1} title={provenance(cell(d),d)}><dt>{summaryLabel(d)}</dt><dd>{shown(d)}</dd>{metricHistory(row,d.key,d.format)&&<small className="summary-overview-prior">{metricHistory(row,d.key,d.format)}</small>}</div>)}{advanced&&swingData&&<SwingTrackingCards data={swingData}/>}</dl>
 }
 return <div ref={surface} className={'summary-report-surface'+(row.role==='pitcher'?' summary-pitcher-original':'')}>
  <div className="summary-sample-line"><span>Full season · {row.teams.join(', ')||'Team unavailable'}</span><span>Season summary</span></div>
  <SummarySectionNav surface={surface}/>
  <SummaryOverview row={row} swing={swingData} projection={projectionData}/>
  <details className="summary-report-section" open><summary>Performance Metrics</summary><div className={'summary-report-body summary-performance-grid summary-role-'+row.role}>
    {groups.map(g=>{
      const batted=g.title==='Batted Ball Profile'||g.title==='Batted-Ball Profile'
      const overall=row.role==='hitter'&&g.title==='Overall Results'
      const counts=g.metrics.filter(d=>d.key.startsWith('count_')||d.key==='fg_pa')
      const rates=g.metrics.filter(d=>!counts.includes(d))
      return <section key={g.title} className={'summary-performance-group'+(g.wide?' summary-wide':'')} data-metric-count={row.role==='pitcher'?g.metrics.length:undefined} data-pitcher-group={row.role==='pitcher'?g.title:undefined}><h3>{g.title}</h3>
       {batted?<dl className="summary-distribution">{g.metrics.map(d=>{const pct=summaryPercent(row,d);return <div key={d.key} title={provenance(row.metrics[d.key],d)}><dt>{summaryLabel(d)}</dt><dd><span className="summary-distribution-track">{pct!==null&&<i style={{width:pct+'%'}}/>}</span><strong>{shown(d)}</strong></dd></div>})}</dl>:overall?<>{counts.length>0&&tiles(counts,8)}{rates.length>0&&tiles(rates,9)}</>:tiles(g.metrics,g.title==='Bat Tracking'&&swingData?5:g.wide?Math.min(8,g.metrics.length):Math.min(4,g.metrics.length),g.title==='Bat Tracking')}
      </section>
    })}
  </div></details>
  {row.role==='pitcher'&&pitcherData&&<FallbackPitcherSections data={pitcherData}/>}
  {row.role==='pitcher'&&row.arsenal.length>0&&<Arsenal row={row} movementOnly={!!pitcherData}/>}
  {row.role==='hitter'&&<FallbackHitterSections key={row.mlbam_id+'-'+row.season} playerId={row.mlbam_id} season={row.season}/>}
  {row.role==='hitter'&&<FallbackProjection data={projectionData}/>}
  {references.length>0&&<details className="summary-report-section summary-source-section"><summary>Alternate Source Statistics</summary><div className="summary-report-body"><div className="table-scroll" role="region" aria-label="Alternate source statistics" tabIndex={0}><table className="summary-arsenal-table summary-reference-table"><thead><tr><th scope="col">Metric</th><th scope="col">Source</th><th scope="col">Value</th></tr></thead><tbody>{references.map(d=><tr key={d.key} title={provenance(row.metrics[d.key],d)}><th scope="row">{summaryLabel(d)}</th><td>{d.source==='fangraphs'?'FanGraphs':d.source==='savant'?'Baseball Savant':'Dashboard calculation'}</td><td>{shown(d)}</td></tr>)}</tbody></table></div></div></details>}
  <p className="summary-snapshot-note">Full-season aggregate statistics.</p>
 </div>
}
