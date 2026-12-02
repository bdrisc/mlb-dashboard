import {useEffect,useMemo,useState} from 'react'
import {Link} from 'react-router-dom'
import {SummaryDashboard} from './SummaryDashboard'
import {api} from './api'
import {PRESETS,defaultView,visibleColumns,toggleColumn,metricGroupLabel,metricLabel} from './leaderboardColumns'
import type {ColumnView,PlayerType} from './leaderboardColumns'
import type {MetricCell,MetricDefinition,SeasonSummaryResponse} from './types'

function useStats(fetcher:()=>Promise<SeasonSummaryResponse>, deps:unknown[]) {
  const [data,setData]=useState<SeasonSummaryResponse|null>(null)
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    let active=true;setData(null);setFailed(false)
    fetcher().then(d=>{if(active)setData(d)}).catch(()=>{if(active)setFailed(true)})
    return ()=>{active=false}
  },deps)
  return {data,failed}
}
function display(cell:MetricCell|undefined,d:MetricDefinition) {
  const v=cell?.value
  if(v==null)return '—'
  if(d.format==='fraction_pct')return (100*v).toFixed(1)+'%'
  if(d.format==='percent')return v.toFixed(1)+'%'
  if(d.format==='int')return v.toLocaleString('en-US')
  if(d.format==='ratio')return v.toFixed(3).replace(/^0\./,'.')
  return v.toFixed(1)
}
function info(cell:MetricCell|undefined,d:MetricDefinition) {
  if(!cell)return 'Unavailable'
  return [cell.source??d.source,cell.status,cell.denominator!=null?'Denominator: '+cell.denominator:'',
    cell.support!=null?'Supported: '+cell.support:'',
    cell.eligible!=null?'Eligible: '+cell.eligible:'',
    cell.note??''].filter(Boolean).join(' · ')
}
function Empty({data,failed}:{data:SeasonSummaryResponse|null;failed:boolean}){
  if(failed||data?.status==='unavailable')return <p className="report-content">Season summaries are not installed for this edition. Detailed dashboard links remain available separately.</p>
  if(!data)return <p className="report-content">Loading season summaries…</p>
  return null
}
export function PlayerSeasonStats({playerId}:{playerId:number}){
  const {data,failed}=useStats(()=>api.playerSummaries(playerId),[playerId])
  const [selected,setSelected]=useState('')
  const records=data?.records??[]
  const row=records.find(r=>r.role+'-'+r.season===selected)??[...records].sort((a,b)=>b.season-a.season)[0]
  const defs=row&&data?data.metrics[row.role].filter(d=>(data.available_metrics?.[row.role+'_'+row.season]??[]).includes(d.key)):[]
  return <section className="summary-dashboard">
    <div className="summary-dashboard-toolbar">
      <h2>{row?row.season+' '+(row.role==='hitter'?'Hitting':'Pitching')+' Summary':'Season statistics'}</h2>
      {row&&records.length>1&&<label>Season / role<select value={row.role+'-'+row.season} onChange={e=>setSelected(e.target.value)}>
        {[...records].sort((a,b)=>b.season-a.season||a.role.localeCompare(b.role)).map(r=><option key={r.role+'-'+r.season} value={r.role+'-'+r.season}>{r.season} {r.role==='hitter'?'Hitting':'Pitching'}</option>)}</select></label>}
    </div>
    <Empty data={data} failed={failed}/>
    {data?.status==='ready'&&!row&&<p className="report-content">No season statistics available for this player.</p>}
    {row&&<SummaryDashboard key={row.role+'-'+row.season} row={row} defs={defs} format={display} provenance={info}/>}
  </section>
}
export function Leaderboards(){
  const [role,setRole]=useState<'hitter'|'pitcher'>('hitter')
  const [season,setSeason]=useState(2026)
  const [search,setSearch]=useState('')
  const [minimum,setMinimum]=useState('0')
  const [team,setTeam]=useState('')
  const [sort,setSort]=useState('count_pa')
  const [ascending,setAscending]=useState(false)
  const [views,setViews]=useState<Record<PlayerType,ColumnView>>(()=>({hitter:defaultView(),pitcher:defaultView()}))
  const [columnsOpen,setColumnsOpen]=useState(false)
  const [metricSearch,setMetricSearch]=useState('')
  const view=views[role]
  const {data,failed}=useStats(()=>api.seasonSummaries(role,season),[role,season])
  const defs=(data?.metrics[role]??[]).filter(d=>(data?.available_metrics?.[role+'_'+season]??[]).includes(d.key))
  const sortDef=defs.find(d=>d.key===sort)
  const workload=role==='hitter'?'count_pa':'count_pitches'
  const teams=[...new Set((data?.records??[]).flatMap(r=>r.teams))].sort()
  const cols=visibleColumns(role,view,defs)
  const selectedKeys=new Set(cols.map(d=>d.key))
  const metricQuery=metricSearch.trim().toLowerCase()
  const matchingDefs=defs.filter(d=>[d.label,metricLabel(d.label),d.key,metricGroupLabel(d.group)].some(v=>v.toLowerCase().includes(metricQuery)))
  const metricGroups=[...new Set(matchingDefs.map(d=>d.group))]
  function setView(next:ColumnView){setViews(v=>({...v,[role]:next}))}
  const rows=useMemo(()=> (data?.records??[]).filter(r=>
    (!team||r.teams.includes(team))&&(r.name.toLowerCase().includes(search.trim().toLowerCase())||String(r.mlbam_id).includes(search.trim()))&&
    (r.metrics[workload]?.value??0)>=Math.max(0,Number(minimum)||0))
    .sort((a,b)=>{const x=a.metrics[sort]?.value,y=b.metrics[sort]?.value
      if(x==null&&y==null)return a.name.localeCompare(b.name)||a.mlbam_id-b.mlbam_id
      if(x==null)return 1;if(y==null)return -1
      return (ascending?x-y:y-x)||a.mlbam_id-b.mlbam_id}),[data,team,search,minimum,sort,ascending,workload])
  function changeRole(next:'hitter'|'pitcher'){setRole(next);setTeam('');setMinimum('0');setSort(next==='hitter'?'count_pa':'count_pitches');setAscending(false);setMetricSearch('')}
  return <div className="season-leaderboards">
    <Link to="/" className="back-link">← All organizations</Link>
    <div className="page-heading"><h1>Season leaderboards</h1></div>
    <section className="content-panel leaderboard-panel">
      <div className="panel-top leaderboard-panel-top">
        <h2>{season} {role==='hitter'?'Hitters':'Pitchers'}</h2>
        <span className="directory-count" aria-live="polite">{data?.status==='ready'?`${rows.length.toLocaleString('en-US')} of ${data.records.length.toLocaleString('en-US')} players`:'—'}</span>
      </div>
      <div className="toolbar directory-toolbar leaderboard-toolbar">
        <label>Player type<select value={role} onChange={e=>changeRole(e.target.value as 'hitter'|'pitcher')}><option value="hitter">Hitters</option><option value="pitcher">Pitchers</option></select></label>
        <label>Season<select value={season} onChange={e=>{setSeason(Number(e.target.value));setTeam('');setSort(workload);setAscending(false)}}><option>2026</option><option>2025</option></select></label>
        <label>Team<select value={team} onChange={e=>setTeam(e.target.value)}><option value="">All teams</option>{teams.map(t=><option key={t}>{t}</option>)}</select></label>
        <label title={role==='hitter'?'Minimum plate appearances':'Minimum tracked pitch rows'}>{role==='hitter'?'Min. PA':'Min. pitches'}<input type="number" min="0" value={minimum} onChange={e=>setMinimum(e.target.value)}/></label>
        <label className="leaderboard-search">Search player<input type="search" value={search} placeholder="Name or MLBAM ID" onChange={e=>setSearch(e.target.value)}/></label>
        <label className="leaderboard-sort-select">Sort by<select value={sort} onChange={e=>setSort(e.target.value)}>{[...new Set(defs.map(d=>d.group))].map(g=><optgroup key={g} label={metricGroupLabel(g)}>{defs.filter(d=>d.group===g).map(d=><option key={d.key} value={d.key}>{metricLabel(d.label)}</option>)}</optgroup>)}</select></label>
        <button className="leaderboard-order" type="button" aria-label={ascending?'Sort order: low to high. Change to high to low':'Sort order: high to low. Change to low to high'} onClick={()=>setAscending(v=>!v)}>{ascending?'↑ Low to high':'↓ High to low'}</button>
      </div>
      <Empty data={data} failed={failed}/>
      {data?.status==='ready'&&<>
        <div className="leaderboard-column-toolbar">
          <label>Stat preset<select value={view.preset} onChange={e=>setView({preset:e.target.value,keys:e.target.value==='custom'?cols.map(d=>d.key):[]})}>
            {PRESETS[role].map(p=><option key={p.id} value={p.id}>{p.label}</option>)}
            <option value="all">All metrics</option><option value="custom">Custom</option>
          </select></label>
          <button className="leaderboard-order" type="button" aria-expanded={columnsOpen} aria-controls="leaderboard-column-picker" onClick={()=>setColumnsOpen(v=>!v)}>Columns ({cols.length}/{defs.length}) {columnsOpen?'▴':'▾'}</button>
          <span className="leaderboard-workload">Full-season statistics · {Number(minimum)>0?`Minimum ${minimum} ${role==='hitter'?'PA':'tracked pitches'}`:'No minimum workload'}</span>
        </div>
        {columnsOpen&&<section className="leaderboard-column-picker" id="leaderboard-column-picker" aria-label="Choose leaderboard metrics">
          <div className="column-picker-top">
            <label>Find metric<input type="search" placeholder="Metric name" value={metricSearch} onChange={e=>setMetricSearch(e.target.value)}/></label>
            <div className="column-picker-actions">
              <button type="button" className="leaderboard-order" onClick={()=>setView({preset:'all',keys:[]})}>Select all</button>
              <button type="button" className="leaderboard-order" onClick={()=>setView({preset:'custom',keys:[]})}>Clear all</button>
              <button type="button" className="leaderboard-order" onClick={()=>setView(defaultView())}>Reset to overview</button>
              <button type="button" className="leaderboard-order" onClick={()=>setColumnsOpen(false)}>Done</button>
            </div>
          </div>
          <div className="column-picker-groups">{metricGroups.map(g=><fieldset key={g}><legend>{metricGroupLabel(g)}</legend>
            <div className="column-picker-options">{matchingDefs.filter(d=>d.group===g).map(d=><label key={d.key} title={d.source}><input type="checkbox" checked={selectedKeys.has(d.key)} onChange={e=>setView(toggleColumn(role,view,defs,d.key,e.target.checked))}/><span>{metricLabel(d.label)}</span></label>)}</div>
          </fieldset>)}</div>
          {!matchingDefs.length&&<p className="muted">No matching metrics.</p>}
        </section>}
        <div className="table-scroll leaderboard-scroll" role="region" aria-label={`${season} ${role==='hitter'?'hitting':'pitching'} leaderboard, sorted by ${sortDef?metricLabel(sortDef.label):sort}`} tabIndex={0}>
          <table className="roster-table leaderboard-table">
            <thead><tr><th scope="col" className="leaderboard-player">Player</th><th scope="col" className="leaderboard-teams">Teams</th>{cols.map(d=><th scope="col" key={d.key} className={sort===d.key?'leaderboard-sorted':''} aria-sort={sort===d.key?(ascending?'ascending':'descending'):undefined}><button className="stat-sort" type="button" title={d.source} aria-label={`${metricLabel(d.label)} — ${d.source}`} onClick={()=>{if(sort===d.key)setAscending(v=>!v);else {setSort(d.key);setAscending(false)}}}>{metricLabel(d.label)}{sort===d.key?<span aria-hidden="true">{ascending?' ↑':' ↓'}</span>:null}</button></th>)}</tr></thead>
            <tbody>{rows.map(r=><tr key={r.mlbam_id}>
              <th scope="row" className="leaderboard-player"><Link to={'/players/'+r.mlbam_id}>{r.name}</Link></th><td className="leaderboard-teams">{r.teams.join(', ')||'—'}</td>
              {cols.map(d=><td key={d.key} className={sort===d.key?'leaderboard-sorted':''} title={info(r.metrics[d.key],d)}>{display(r.metrics[d.key],d)}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
        {!rows.length&&<p className="report-content">No matching players.</p>}
      </>}
    </section>
  </div>
}
