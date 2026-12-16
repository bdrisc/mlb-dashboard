export type Team = {
  id: number
  name: string
  abbreviation: string
  league: string
  division: string
  roster_count: number | null
  roster_as_of: string | null
  roster_fetched_at: string | null
  roster_type: string | null
}

export type PlayerRow = {
  id: number
  full_name: string
  position: string | null
  position_type: string | null
  bats: string | null
  throws: string | null
  status: string | null
  jersey_number: string | null
}

export type TeamDetail = { team: Team; roster: PlayerRow[] }
export type RosterAppearance = {
  team_id: number
  team_name: string
  roster_type: string
  as_of: string
  fetched_at: string
  position: string | null
  status: string | null
  is_latest_snapshot: boolean
}
export type PlayerDetail = {
  player: {
    id: number
    full_name: string
    bats: string | null
    throws: string | null
    primary_position: string | null
    position_type: string | null
  }
  current_rosters: RosterAppearance[]
  roster_history: RosterAppearance[]
}
export type Summary = {
  teams: number
  teams_with_rosters: number
  unique_rostered_players: number
  last_roster_sync_at: string | null
  roster_type: string
}

export type DashboardRecord = { role: 'hitter' | 'pitcher'; mlbam_id: number; name: string; season: number; url: string; embed_url: string | null }
export type DashboardCoverage = { edition: 'public' | 'private'; status: 'ready' | 'unavailable'; seasons: number[]; source: string; records: DashboardRecord[] }

export type MetricDefinition = {key:string;label:string;group:string;format:'int'|'ratio'|'fraction_pct'|'percent'|'decimal';source:string}
export type MetricCell = {value:number|null;status:string;source?:string;numerator?:number|null;denominator?:number|null;note?:string;support?:number;eligible?:number;coverage?:unknown;interval?:number[];raw_score?:number}
export type SummaryFinding = {key:string;value:number;source:string;percentile:number;sample:number;peer_count:number}
export type SummaryOverviewEvidence = {findings?:SummaryFinding[];role:'hitter'|'pitcher';season:number;mlbam_id:number;values:Record<string,{value:number;source:string}>;comparisons:Record<string,{current:number;previous:number;source:string;season:number}>}
export type SeasonSummary = {overview_evidence?:SummaryOverviewEvidence;role:'hitter'|'pitcher';season:number;mlbam_id:number;name:string;teams:string[];metrics:Record<string,MetricCell>;arsenal:Record<string,string|number|null>[]}
export type SeasonSummaryResponse = {status:'ready'|'unavailable';edition:string;generated_at:string|null;records:SeasonSummary[];metrics:Record<'hitter'|'pitcher',MetricDefinition[]>;available_metrics:Record<string,string[]>}
