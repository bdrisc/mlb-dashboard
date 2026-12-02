import type {DashboardCoverage,DashboardRecord} from './types'

export type PlayerAnalyticsView =
  | {kind:'loading'} | {kind:'unavailable'} | {kind:'summary'}
  | {kind:'dashboard';edition:DashboardCoverage['edition'];reports:DashboardRecord[]}

// Only a successful coverage lookup can establish that a player has no report.
export function playerAnalyticsView(data:DashboardCoverage|null,failed:boolean,playerId:number):PlayerAnalyticsView{
  if(failed||data?.status==='unavailable')return {kind:'unavailable'}
  if(!data)return {kind:'loading'}
  const reports=data.records.filter(r=>r.mlbam_id===playerId)
    .sort((a,b)=>b.season-a.season||a.role.localeCompare(b.role))
  return reports.length?{kind:'dashboard',edition:data.edition,reports}:{kind:'summary'}
}
