import manifest from './publicReportManifest.json'
import type {DashboardCoverage, DashboardRecord} from './types'

// Existing public report links only; no summary, roster, pitch, model or video files.
export function publicReportCoverage():DashboardCoverage {
  const records:DashboardRecord[]=manifest.records.map(r=>{
    if((r.role!=='hitter'&&r.role!=='pitcher')||r.season!==2026||!Number.isSafeInteger(r.mlbam_id)||r.mlbam_id<=0)throw new Error('Invalid public report identity')
    const prefix=r.role==='hitter'?'https://mlb-hitter-dashboard-flask.onrender.com/hitter-dashboard?hitter_id=':'https://mlb-pitch-intelligence.onrender.com/savant-card?pitcher_id='
    return {role:r.role,mlbam_id:r.mlbam_id,name:r.name,season:r.season,url:prefix+r.mlbam_id+'&season=2026',embed_url:null}
  })
  if(manifest.edition!=='public'||records.length!==100||records.filter(r=>r.role==='hitter').length!==50||records.filter(r=>r.role==='pitcher').length!==50||new Set(records.map(r=>r.role+':'+r.mlbam_id)).size!==100)throw new Error('Public report cohort mismatch')
  return {edition:'public',status:'ready',seasons:[2026],source:'Existing hosted 2026 report links; no additional statistical database is published here.',records}
}
