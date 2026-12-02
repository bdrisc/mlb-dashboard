import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, publicReportsOnly, publicFull, staticReview } from './api'
import type { DashboardCoverage, DashboardRecord } from './types'

export function useCoverage() {
  const [data, setData] = useState<DashboardCoverage | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    api.analytics().then(v => { if (active) setData(v) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [])
  return { data, failed }
}

export function reportPath(report: DashboardRecord) {
  return '/reports/'+report.role+'/'+report.mlbam_id+'/'+report.season
}
export function AnalyticsDirectory() {
  const { data, failed } = useCoverage()
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('all')
  const [season, setSeason] = useState('all')
  const isPublic = publicReportsOnly || publicFull || staticReview || data?.edition === 'public'
  const query = search.trim().toLowerCase()
  const rows = (data?.records ?? []).filter(r =>
    (role === 'all' || role === r.role) && (isPublic || season === 'all' || season === String(r.season)) &&
    (r.name.toLowerCase().includes(query) || String(r.mlbam_id).includes(query)))
    .sort((a,b) => a.name.localeCompare(b.name) || b.season-a.season || a.role.localeCompare(b.role))
  return <div className="report-directory">
    <Link to="/" className="back-link">{publicReportsOnly?'← Overview':'← All organizations'}</Link>
    <div className="page-heading"><div><h1>Hitter & pitcher reports</h1>
      <p>{isPublic ? 'Examples of 50 hitters and 50 pitchers in 2026.' : 'Pitch-backed local player-season reports; generate the manifest from your full dashboards.'}</p></div></div>
    <section className="content-panel">
      <div className="panel-top directory-panel-top"><h2>Report directory</h2><span className="directory-count" aria-live="polite">{data?.status === 'ready' ? `${rows.length.toLocaleString('en-US')} reports` : '—'}</span></div>
      <div className="toolbar directory-toolbar">
        <label className="directory-search">Search player<input type="search" placeholder="Name or MLBAM ID" value={search} onChange={e=>setSearch(e.target.value)} /></label>
        <label>Player type<select value={role} onChange={e=>setRole(e.target.value)}><option value="all">All players</option><option value="hitter">Hitters</option><option value="pitcher">Pitchers</option></select></label>
        {!isPublic && <label>Season<select value={season} onChange={e=>setSeason(e.target.value)}><option value="all">All seasons</option>{data?.seasons.map(y=><option key={y} value={String(y)}>{y}</option>)}</select></label>}
      </div>
      {!data && !failed && <p className="report-content">Loading reports…</p>}
      {(failed || data?.status === 'unavailable') && <p className="report-content">{isPublic?'Public report directory unavailable.':'Coverage unavailable. Generate the manifest or check the Hub API.'}</p>}
      {data?.status === 'ready' && <><div className="table-scroll"><table className="roster-table directory-table"><thead><tr><th scope="col">Player</th><th scope="col">MLBAM ID</th><th scope="col">Player type</th><th scope="col">Season</th><th scope="col">Report</th></tr></thead>
        <tbody>{rows.map(r=><tr key={r.mlbam_id+'-'+r.role+'-'+r.season}><td><Link className="directory-player" to={publicReportsOnly?reportPath(r):'/players/'+r.mlbam_id}>{r.name}</Link></td><td className="directory-id">{r.mlbam_id}</td><td>{r.role === "hitter" ? "Hitter" : "Pitcher"}</td><td>{r.season}</td><td><Link className="directory-report-link" to={reportPath(r)} aria-label={`View ${r.name}'s ${r.season} ${r.role} report`}>View report →</Link></td></tr>)}</tbody></table></div>
        {!rows.length && <p className="report-content">No reports match these filters.</p>}</>}
    </section>
  </div>
}
