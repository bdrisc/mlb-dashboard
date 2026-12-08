import type { SeasonSummaryResponse, DashboardCoverage, PlayerDetail, Summary, Team, TeamDetail } from './types'

export const publicReportsOnly = import.meta.env.MODE === 'public-reports'
export const tunnelingReview = import.meta.env.MODE === 'public-tunneling-review'
export const publicFull = import.meta.env.MODE === 'public-full' || tunnelingReview
export const staticReview = import.meta.env.MODE === 'public-review'
const base = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

async function get<T>(path: string): Promise<T> {
  if(publicReportsOnly){
    if(path!=='/api/analytics')throw new Error('Not included in this public edition')
    const {publicReportCoverage}=await import('./publicReportCoverage')
    return publicReportCoverage() as T
  }
  let target = base+path
  if(staticReview||publicFull){
    const match = path.match(/^\/api\/players\/(\d+)(\/season-summaries)?$/)
    const team = path.match(/^\/api\/teams\/(\d+)$/)
    const board = path.match(/^\/api\/season-summaries\?role=(hitter|pitcher)&season=(2025|2026)$/)
    const direct:Record<string,string> = {'/api/teams':'teams.json','/api/summary':'summary.json','/api/analytics':'analytics.json'}
    const file=direct[path]??(match?'players/'+match[1]+(match[2]?'-summaries':'')+'.json':team?'teams/'+team[1]+'.json':board?'boards/'+board[1]+'-'+board[2]+'.json':null)
    if(!file)throw new Error('Not available in this static edition')
    target=(publicFull?'/release-data/':'/review-data/')+file
  }
  const response = await fetch(target, { signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw new Error(`Could not load data (${response.status})`)
  return response.json() as Promise<T>
}

export const api = {
  teams: async () => (await get<{ teams: Team[] }>('/api/teams')).teams,
  team: (id: string) => get<TeamDetail>(`/api/teams/${encodeURIComponent(id)}`),
  player: (id: string) => get<PlayerDetail>(`/api/players/${encodeURIComponent(id)}`),
  analytics: () => get<DashboardCoverage>('/api/analytics'),
  seasonSummaries: (role:string, season:number) => get<SeasonSummaryResponse>('/api/season-summaries?role='+encodeURIComponent(role)+'&season='+season),
  playerSummaries: (id:number) => get<SeasonSummaryResponse>('/api/players/'+id+'/season-summaries'),
  summary: () => get<Summary>('/api/summary'),
}
