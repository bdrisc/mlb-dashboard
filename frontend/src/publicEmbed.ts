import type {DashboardRecord} from './types'

// This is an origin gate for presentation, not authentication or data-release approval.
// Caller must select the record from the current edition's coverage manifest.
export function publicEmbedUrl(report:DashboardRecord, origin:string):string|null {
  if(origin!=='https://my-mlb-hub.onrender.com'||report.season!==2026||
     !Number.isSafeInteger(report.mlbam_id)||report.mlbam_id<=0)return null
  const base=report.role==='hitter'?'https://mlb-hitter-dashboard-flask.onrender.com/hitter-dashboard?hitter_id=':
    report.role==='pitcher'?'https://mlb-pitch-intelligence.onrender.com/savant-card?pitcher_id=':null
  if(!base)return null
  const expected=base+report.mlbam_id+'&season=2026'
  if(report.url!==expected)return null
  return expected+'&hub_embed=1'
}
