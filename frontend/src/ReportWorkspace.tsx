import {useEffect,useRef,useState} from 'react'
import type {ReactNode} from 'react'
import {Link,useNavigate,useParams} from 'react-router-dom'
import {ArrowLeft,ExternalLink,Maximize,RefreshCw,Minimize} from 'lucide-react'
import {reportPath,useCoverage} from './DashboardReports'
import type {DashboardRecord} from './types'
import {publicReportsOnly} from './api'
import {publicEmbedUrl} from './publicEmbed'
import {PlayerSeasonStats} from './SeasonStats'
import {playerAnalyticsView} from './playerAnalytics'

function ReportPanel({report,edition,profile=false,selector}:{report:DashboardRecord;edition:'private'|'public';profile?:boolean;selector?:ReactNode}){
  const embedUrl=edition==='public'?publicEmbedUrl(report,window.location.origin):report.embed_url
  const [reload,setReload]=useState(0)
  const [wide,setWide]=useState(false)
  const panel=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const handler=()=>setWide(document.fullscreenElement===panel.current)
    document.addEventListener('fullscreenchange',handler)
    return ()=>document.removeEventListener('fullscreenchange',handler)
  },[])
  async function toggleFull(){
    if(document.fullscreenElement===panel.current)await document.exitFullscreen().catch(()=>{})
    else if(panel.current?.requestFullscreen)await panel.current.requestFullscreen().catch(()=>{})
  }
  return <section className={profile?'report-workspace-panel profile-dashboard':'content-panel report-workspace-panel'} ref={panel}>
    <div className="panel-top report-workspace-top">{selector??<div>{!profile&&<div className="eyebrow">DETAILED ANALYTICS</div>}<h2>{report.season} {report.role==='hitter'?'Hitting':'Pitching'} {profile?'Dashboard':'report'}</h2></div>}
      <div className="report-workspace-actions">
        {embedUrl&&<><button type="button" onClick={()=>setReload(v=>v+1)}><RefreshCw size={15}/> Reload report</button>
        <button type="button" onClick={()=>void toggleFull()}>{wide?<Minimize size={15}/>:<Maximize size={15}/>} {wide?'Exit fullscreen':'Fullscreen'}</button></>}
        <a href={report.url} target="_blank" rel="noopener noreferrer" className="back-link">Open standalone <ExternalLink size={15}/></a>
      </div></div>
    {embedUrl?<><iframe key={embedUrl+'-'+reload} className="report-frame" title={report.name+' '+report.season+' '+report.role+' analytics'} src={embedUrl} allow="fullscreen" allowFullScreen referrerPolicy="no-referrer"/>
</>:
      <div className="blank-state"><h3>{edition==='public'?'Hosted detailed report':'Local embedding is not enabled'}</h3><p>{edition==='public'?'Hosted embedding is restricted to the live MLB Hub domain. From this local review, use the original hosted report.':'Start the local dashboard launcher and enable HUB_PRIVATE_EMBED=1 in the Hub to view it here.'}</p><a className="back-link" href={report.url} target="_blank" rel="noopener noreferrer">Open {report.name} report <ExternalLink size={16}/></a></div>}
  </section>
}

// The profile and report directory share the same original dashboard renderer.
export function PlayerAnalytics({playerId}:{playerId:number}){
  const {data,failed}=useCoverage()
  const [selection,setSelection]=useState('')
  const view=playerAnalyticsView(data,failed,playerId)
  if(view.kind==='loading')return <section className="content-panel report-content" aria-live="polite">Loading player analytics…</section>
  if(view.kind==='unavailable')return <section className="content-panel report-content"><h2>Player analytics unavailable</h2><p>Detailed report coverage could not be checked. Reload the page to try again.</p><Link className="back-link" to="/analytics">Report directory →</Link></section>
  if(view.kind==='summary')return <div className="player-analytics"><PlayerSeasonStats playerId={playerId}/></div>
  const report=view.reports.find(r=>reportPath(r)===selection)??view.reports[0]
  return <div className="player-analytics">
    <ReportPanel key={reportPath(report)} report={report} edition={view.edition} profile selector={view.reports.length>1?<label className="profile-dashboard-selector">Dashboard<select value={reportPath(report)} onChange={e=>setSelection(e.target.value)}>{view.reports.map(r=><option key={reportPath(r)} value={reportPath(r)}>{r.season} {r.role==='hitter'?'Hitting':'Pitching'} Dashboard</option>)}</select></label>:undefined}/>
  </div>
}

export function ReportWorkspace(){
  const {role='',playerId='',season=''}=useParams()
  const {data,failed}=useCoverage()
  const navigate=useNavigate()
  const [search,setSearch]=useState('')
  const report=data?.records.find(r=>r.role===role&&String(r.mlbam_id)===playerId&&String(r.season)===season)
  useEffect(()=>setSearch(''),[role,playerId,season])
  if(failed||data?.status==='unavailable')return <div className="blank-state"><h2>Report coverage unavailable</h2><Link to="/analytics">Back to report directory</Link></div>
  if(!data)return <div className="blank-state">Loading report workspace…</div>
  if(!report)return <div className="blank-state"><h2>Detailed report not available</h2><p>This player, role and season is not in the current edition's coverage manifest.</p><Link to="/analytics">Browse covered reports</Link>{!publicReportsOnly&&<> · <Link to="/leaderboards">Browse statistical summaries</Link></>}</div>
  const playerReports=data.records.filter(r=>r.mlbam_id===report.mlbam_id).sort((a,b)=>b.season-a.season||a.role.localeCompare(b.role))
  const candidates=data.records.filter(r=>r.role===report.role&&r.season===report.season&&(r.mlbam_id===report.mlbam_id||r.name.toLowerCase().includes(search.trim().toLowerCase())||String(r.mlbam_id).includes(search.trim()))).sort((a,b)=>a.name.localeCompare(b.name)||a.mlbam_id-b.mlbam_id)
  return <>
    <div className="workspace-navigation"><Link to="/analytics" className="back-link"><ArrowLeft size={15}/> Report directory</Link>{!publicReportsOnly&&<><Link className="back-link" to={'/players/'+report.mlbam_id}>Player profile →</Link><Link className="back-link" to="/leaderboards">Season leaderboards →</Link></>}</div>
    <div className="page-heading"><div><div className="eyebrow">ANALYTICS WORKSPACE / {data.edition.toUpperCase()}</div><h1>{report.name}</h1><p>MLBAM {report.mlbam_id} · {report.season} · {report.role==='hitter'?'Hitting':'Pitching'}</p></div></div>
    <section className="content-panel workspace-switcher"><div className="toolbar stats-toolbar">
      <label>Season / role <select value={reportPath(report)} onChange={e=>navigate(e.target.value)}>{playerReports.map(r=><option key={reportPath(r)} value={reportPath(r)}>{r.season} {r.role==='hitter'?'Hitting':'Pitching'}</option>)}</select></label>
      <label>Find another player <input aria-label="Find another player" placeholder="Name or ID" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      <label>Player <select aria-label="Switch report player" value={reportPath(report)} onChange={e=>navigate(e.target.value)}>{candidates.map(r=><option key={reportPath(r)} value={reportPath(r)}>{r.name}</option>)}</select></label>
      <span className="outline-tag">{candidates.length} matching reports</span>
    </div></section>
    <ReportPanel key={reportPath(report)} report={report} edition={data.edition}/>
  </>
}
