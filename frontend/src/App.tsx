import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowLeft, BarChart3, BookOpen, ChevronRight, CircleAlert, Layers3, Menu, PanelLeftClose, PanelLeftOpen, Search, Shield, Target, X } from 'lucide-react'
import { Link, NavLink, Route, Routes, useParams } from 'react-router-dom'
import { api, staticReview, publicReportsOnly, publicFull } from './api'
import { Leaderboards } from './SeasonStats'
import { ReportWorkspace, PlayerAnalytics } from './ReportWorkspace'
import { AnalyticsDirectory } from './DashboardReports'
import type { PlayerDetail, Summary, Team, TeamDetail } from './types'

const DIVISIONS = ['AL East', 'AL Central', 'AL West', 'NL East', 'NL Central', 'NL West']

function useQuery<T>(fetcher: () => Promise<T>, deps: unknown[] = []) {
  const [value, setValue] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setValue(null)
    fetcher().then(v => { if (!cancelled) setValue(v) })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Unable to load data') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return { value, error, loading }
}

function Initial({ message = 'Loading workspace…' }: { message?: string }) {
  return <div className="initial"><div className="spinner" /><span>{message}</span></div>
}

function ErrorMessage({ error }: { error: string }) {
  return <div className="error"><CircleAlert size={20} /><div><b>Unable to load this view</b><p>{error}. {publicFull||staticReview?'Check the static snapshot and reload.':'Check that the API is running and VITE_API_URL points to the correct port.'}</p></div></div>
}

function dateLabel(s: string | null) {
  if (!s) return 'Not synced'
  const d = new Date(s.length === 10 ? `${s}T12:00:00Z` : s)
  return Number.isNaN(d.valueOf()) ? s : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' })
}

function rosterUpdateLabel(s: string | null) {
  if (!s) return 'Not synced'
  const d = new Date(s)
  if (Number.isNaN(d.valueOf())) return s
  return new Intl.DateTimeFormat('en-US', {month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit', timeZone:'America/New_York', timeZoneName:'short'}).format(d)
}

function Shell({ children, teams }: { children: ReactNode; teams: Team[] }) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [desktopCollapsed, setDesktopCollapsed] = useState(false)
  const desktopClose = useRef<HTMLButtonElement>(null)
  const desktopOpen = useRef<HTMLButtonElement>(null)
  const focusAfterToggle = useRef(false)
  function toggleDesktop() {
    focusAfterToggle.current = true
    setDesktopCollapsed(v => !v)
  }
  useEffect(() => {
    if (!focusAfterToggle.current) return
    focusAfterToggle.current = false
    ;(desktopCollapsed ? desktopOpen.current : desktopClose.current)?.focus()
  }, [desktopCollapsed])
  const [search, setSearch] = useState('')
  const filtered = useMemo(() => teams.filter(t => `${t.name} ${t.abbreviation}`.toLowerCase().includes(search.trim().toLowerCase())), [teams, search])
  const navigation = <>
    <div className="sidebar-brand-row"><Link to="/" className="brand" onClick={() => setMobileOpen(false)}>
      <span className="brand-name">MLB Dashboard</span>
    </Link><button ref={desktopClose} type="button" className="desktop-sidebar-close" aria-label="Collapse sidebar" title="Collapse sidebar" aria-controls="dashboard-navigation" aria-expanded={!desktopCollapsed} onClick={toggleDesktop}><PanelLeftClose size={19}/></button></div>
    <div className="side-divider" />
    <NavLink className={({ isActive }) => `side-home ${isActive ? 'active' : ''}`} to="/" end onClick={() => setMobileOpen(false)}><Layers3 size={17} /> {publicReportsOnly?'Overview':'All organizations'} <ChevronRight size={15} /></NavLink>
    <NavLink className={({ isActive }) => `side-home ${isActive ? 'active' : ''}`} to="/analytics" onClick={() => setMobileOpen(false)}><BarChart3 size={17} /> Hitter & pitcher reports <ChevronRight size={15} /></NavLink>
    {!publicReportsOnly&&<><NavLink className={({ isActive }) => `side-home ${isActive ? 'active' : ''}`} to="/leaderboards" onClick={() => setMobileOpen(false)}><Target size={17} /> Season leaderboards <ChevronRight size={15} /></NavLink>
    <label className="side-search"><Search size={16} /><input aria-label="Find a team" placeholder="Find a team…" value={search} onChange={e => setSearch(e.target.value)} /></label>
    <div className="side-scroll">
      {DIVISIONS.map(div => {
        const group = filtered.filter(t => t.division === div)
        if (!group.length) return null
        return <div className="side-group" key={div}><div className="side-heading">{div}</div>{group.map(t => <NavLink key={t.id} to={`/teams/${t.id}`} onClick={() => setMobileOpen(false)} className={({ isActive }) => `side-team ${isActive ? 'active' : ''}`}><span className="side-abbr">{t.abbreviation}</span><span>{t.name}</span></NavLink>)}</div>
      })}
      {!filtered.length && <p className="side-no-results">No teams match your search.</p>}
    </div>
    </>}
    {publicReportsOnly&&<div className="side-group"><div className="side-heading">PUBLIC EDITION</div><p className="side-no-results">Detailed reports only. Full league summaries and rosters are not published in this edition.</p></div>}
    {publicFull&&<NavLink className={({isActive})=>`side-home ${isActive?'active':''}`} to="/sources" onClick={()=>setMobileOpen(false)}><BookOpen size={17}/> Sources & methodology <ChevronRight size={15}/></NavLink>}
    
  </>
  return <div className={`shell${desktopCollapsed ? ' sidebar-collapsed' : ''}`}>
    <aside id="dashboard-navigation" className={`sidebar ${mobileOpen ? 'open' : ''}`}><button type="button" className="mobile-close" aria-label="Close navigation" onClick={()=>setMobileOpen(false)}><X size={20}/></button>{navigation}</aside>
    {mobileOpen && <button className="mobile-overlay" aria-label="Close menu" onClick={() => setMobileOpen(false)} />}
    <div className="main-area">{desktopCollapsed&&<button ref={desktopOpen} type="button" className="desktop-sidebar-open" aria-label="Expand sidebar" title="Expand sidebar" aria-controls="dashboard-navigation" aria-expanded={false} onClick={toggleDesktop}><PanelLeftOpen size={19}/><span>Show menu</span></button>}<button type="button" className="mobile-menu" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Toggle team menu" aria-expanded={mobileOpen} aria-controls="dashboard-navigation"><Menu size={20}/><span>Menu</span></button><main className="main-content">{staticReview&&<div className="note-banner"><Shield size={18}/><div><strong>Local public release review — not approved for publication</strong><p>Read-only saved snapshots. Roster history is limited to the current saved 40-man snapshots. No private API or local dashboard is accessed.</p></div></div>}{children}{publicFull&&<footer className="public-disclaimer">Independent project. Not affiliated with MLB, its clubs or FanGraphs. <Link to="/sources">Data sources & methodology</Link></footer>}</main></div>
  </div>
}

function Home({ teams }: { teams: Team[] }) {
  const { value: summary, error } = useQuery<Summary>(api.summary, [])
  return <div className="dashboard-home">
    <div className="dashboard-home-heading"><h1>MLB Organizations</h1></div>
    <dl className="dashboard-overview">
      <div><dt>Teams</dt><dd>{summary?.teams ?? teams.length}</dd></div>
      <div><dt>Rosters synced</dt><dd>{summary ? `${summary.teams_with_rosters}/${summary.teams}` : '—'}</dd></div>
      <div><dt>Rostered players</dt><dd>{summary?.unique_rostered_players ?? '—'}</dd></div>
      <div><dt>Last roster update</dt><dd>{summary ? rosterUpdateLabel(summary.last_roster_sync_at) : '—'}</dd></div>
    </dl>
    {error && <ErrorMessage error={error} />}
    <div className="dashboard-leagues">
      {['AL','NL'].map(league=><div className="dashboard-league" key={league}>
        <h2>{league==='AL'?'American League':'National League'}</h2>
        {DIVISIONS.filter(div=>div.startsWith(league+' ')).map(div=><section className="dashboard-division" key={div} aria-label={div}>
          <h3>{div}</h3>
          <table className="dashboard-team-table">
            <thead><tr><th scope="col">Team</th><th scope="col">Roster count</th></tr></thead>
            <tbody>{teams.filter(t=>t.division===div).map(t=><tr key={t.id}><td><Link to={`/teams/${t.id}`}><span className="dashboard-team-abbr">{t.abbreviation}</span><span>{t.name}</span></Link></td><td>{t.roster_count ?? '—'}</td></tr>)}</tbody>
          </table>
        </section>)}
      </div>)}
    </div>
  </div>
}

function TeamPage() {
  const { teamId = '' } = useParams()
  const { value: data, error, loading } = useQuery<TeamDetail>(() => api.team(teamId), [teamId])
  const [filter, setFilter] = useState<'all' | 'pitcher' | 'hitter'>('all')
  const [search, setSearch] = useState('')
  if (loading) return <Initial message="Loading organization…" />
  if (error) return <ErrorMessage error={error} />
  if (!data) return null
  const { team, roster } = data
  const pitchers = roster.filter(p => p.position_type?.toLowerCase() === 'pitcher' || p.position === 'P')
  const query = search.trim().toLowerCase()
  const matches = roster.filter(p => {
    const isPitcher = p.position_type?.toLowerCase() === 'pitcher' || p.position === 'P'
    return (filter === 'all' || (filter === 'pitcher') === isPitcher) && `${p.full_name} ${p.position ?? ''} ${p.id}`.toLowerCase().includes(query)
  })
  const rosterAvailable = Boolean(team.roster_as_of)
  return <div className="organization-profile">
    <Link to="/" className="back-link"><ArrowLeft size={16} /> All organizations</Link>
    <div className="page-heading"><div><h1>{team.name}</h1><p>{team.league} · {team.division}</p></div></div>
    <dl className="dashboard-overview organization-overview">
      <div><dt>Rostered players</dt><dd>{rosterAvailable ? roster.length : '—'}</dd></div>
      <div><dt>Pitchers</dt><dd>{rosterAvailable ? pitchers.length : '—'}</dd></div>
      <div><dt>Position players</dt><dd>{rosterAvailable ? roster.length - pitchers.length : '—'}</dd></div>
      <div><dt>Last roster update</dt><dd>{team.roster_fetched_at ? rosterUpdateLabel(team.roster_fetched_at) : dateLabel(team.roster_as_of)}</dd></div>
    </dl>
    <section className="content-panel organization-roster">
      <div className="panel-top organization-panel-top"><h2>40-man roster</h2><span className="directory-count" aria-live="polite">{rosterAvailable ? `${matches.length} of ${roster.length} players` : '—'}</span></div>
      {!rosterAvailable ? <div className="blank-state"><h3>Roster unavailable</h3><p>No saved roster is available for this team.</p></div> : <>
        <div className="toolbar directory-toolbar organization-toolbar">
          <label className="directory-search">Search player<input type="search" placeholder="Name, position or MLBAM ID" value={search} onChange={e => setSearch(e.target.value)}/></label>
          <label>Player type<select value={filter} onChange={e => setFilter(e.target.value as 'all' | 'pitcher' | 'hitter')}><option value="all">All players</option><option value="pitcher">Pitchers</option><option value="hitter">Position players</option></select></label>
        </div>
        <div className="table-scroll organization-scroll" role="region" aria-label={`${team.name} 40-man roster`} tabIndex={0}>
          <table className="roster-table organization-table">
            <thead><tr><th scope="col">Player</th><th scope="col">MLBAM ID</th><th scope="col">Position</th><th scope="col">Bats</th><th scope="col">Throws</th><th scope="col">Status</th></tr></thead>
            <tbody>{matches.map(p => <tr key={p.id}>
              <th scope="row"><Link className="directory-player" to={`/players/${p.id}`}>{p.full_name}</Link></th>
              <td className="organization-id">{p.id}</td><td>{p.position || '—'}</td><td>{p.bats || '—'}</td><td>{p.throws || '—'}</td><td>{p.status || '—'}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {matches.length === 0 && <p className="report-content">No players match these filters.</p>}
      </>}
    </section>
  </div>
}

function PlayerPage() {
  const { playerId = '' } = useParams()
  const { value: data, error, loading } = useQuery<PlayerDetail>(() => api.player(playerId), [playerId])
  if (loading) return <Initial message="Loading player…" />
  if (error) return <ErrorMessage error={error} />
  if (!data) return null
  const { player, current_rosters } = data
  return <div className="player-profile">
    <Link to={current_rosters[0] ? `/teams/${current_rosters[0].team_id}` : '/'} className="back-link"><ArrowLeft size={16} /> {current_rosters[0]?.team_name || 'All organizations'}</Link>
    <div className="page-heading player-heading"><div><div className="eyebrow">PLAYER PROFILE / MLBAM {player.id}</div><h1>{player.full_name}</h1><p>{player.primary_position || 'Position not available'} · {current_rosters.length ? current_rosters.map(c => c.team_name).join(', ') : 'Not on a current saved 40-man snapshot'}</p></div></div>
    <dl className="player-facts"><div><dt>Player ID</dt><dd>{player.id}</dd></div><div><dt>Position</dt><dd>{player.primary_position || '—'}</dd></div><div><dt>Bats</dt><dd>{player.bats || '—'}</dd></div><div><dt>Throws</dt><dd>{player.throws || '—'}</dd></div></dl>
    <PlayerAnalytics key={player.id} playerId={player.id} />
  </div>
}

function PublicReportsApp(){
  return <Shell teams={[]}><Routes><Route path="/" element={<div className="dashboard-home"><div className="dashboard-home-heading"><h1>MLB Reports</h1><p>2026 hitting and pitching analysis</p></div><dl className="dashboard-overview"><div><dt>Hitter reports</dt><dd>50</dd></div><div><dt>Pitcher reports</dt><dd>50</dd></div><div><dt>Season</dt><dd>2026</dd></div></dl><Link className="back-link" to="/analytics">Browse detailed reports <ChevronRight size={16}/></Link><p className="muted">Independent project. Not affiliated with MLB or its clubs.</p></div>}/><Route path="/analytics" element={<AnalyticsDirectory/>}/><Route path="/reports/:role/:playerId/:season" element={<ReportWorkspace/>}/><Route path="*" element={<div className="blank-state"><h2>Not included in this public edition</h2><p>Full-league leaderboards, player profiles and roster snapshots are not published here.</p><Link to="/analytics">Browse public reports</Link></div>}/></Routes></Shell>
}

function SourcesPage(){
  return <><div className="page-heading"><div><h1>Data sources & methodology</h1></div></div>
    <section className="content-panel report-content">
      <h2>Data sources</h2>
      <p><a href="https://baseballsavant.mlb.com/" target="_blank" rel="noreferrer">Baseball Savant / Statcast</a> - pitch, hitting, batted ball and bat tracking data.</p>
      <p><a href="https://www.mlb.com/" target="_blank" rel="noreferrer">MLB / MLB Stats API</a> - player, team and roster information.</p>
      <p><a href="https://www.fangraphs.com/" target="_blank" rel="noreferrer">FanGraphs</a> - advanced statistics and pitching grades.</p>
      <h2>Coverage</h2>
      <p>The dashboard includes MLB organizations, roster snapshots, player profiles, seasonal statistics and league wide leaderboards. Select players have more detailed interactive reports, including pitch level analysis and video scouting.</p>
      <h2>Methodology</h2>
      <p>Statistics are compiled from published data and original calculations. Analysis includes pitch characteristics, arsenal performance, hitting and swing mechanics, plate discipline, and situational splits.</p>
      <p>Original research includes Decision+, Respected+, cSwing+, dSwing+, and wOBA projections. Model outputs are analytical estimates rather than official statistics. Swing model scores are season and batting side specific; future projections are independent of historical season filters.</p>
      <p>Availability varies by player, season and metric. Missing values are not zeros, and roster information reflects the latest saved update rather than a live feed.</p>
      <h2>About</h2>
      <p>An independent, noncommercial baseball analytics portfolio. This project is not affiliated with or endorsed by MLB, its clubs or FanGraphs. Attribution does not imply a data redistribution license.</p>
    </section></>
}
function FullApp() {
  const { value: teams, error, loading } = useQuery<Team[]>(api.teams, [])
  if (loading) return <div className="bootstrap"><Initial message="Loading teams…" /></div>
  if (error) return <div className="bootstrap"><ErrorMessage error={error} /></div>
  return <Shell teams={teams || []}><Routes><Route path="/" element={<Home teams={teams || []} />} /><Route path="/teams/:teamId" element={<TeamPage />} /><Route path="/leaderboards" element={<Leaderboards />} />{publicFull&&<Route path="/sources" element={<SourcesPage/>}/>}<Route path="/analytics" element={<AnalyticsDirectory />} /><Route path="/reports/:role/:playerId/:season" element={<ReportWorkspace />} /><Route path="/players/:playerId" element={<PlayerPage />} /><Route path="*" element={<div className="blank-state"><h2>Page not found</h2><Link to="/">Return to all organizations</Link></div>} /></Routes></Shell>
}

export default function App(){return publicReportsOnly?<PublicReportsApp/>:<FullApp/>}
