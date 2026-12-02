import type {MetricDefinition} from './types'

export type PlayerType = 'hitter'|'pitcher'
export type ColumnView = {preset:string;keys:string[]}
type Preset = {id:string;label:string;keys:string[]}
const preset=(id:string,label:string,keys:string):Preset=>({id,label,keys:keys.split(' ')})
export const PRESETS:Record<PlayerType,Preset[]> = {
  hitter:[
    preset('overview','Overview','count_pa avg obp slg xwoba fg_wrc_plus decision_plus respected_plus'),
    preset('traditional','Traditional','count_pa count_ab count_h count_hr count_double count_triple count_bb count_so avg obp slg ops iso babip'),
    preset('discipline','Plate Discipline','count_pa k_pct bb_pct swing_pct chase_pct z_swing_pct contact_pct z_contact_pct o_contact_pct whiff_pct swstr_pct zone_pct'),
    preset('contact','Quality of Contact','count_pa count_bbe avg_ev ev90 avg_la hard_hit_pct barrel_pct sweet_spot_pct xba xslg xwoba'),
    preset('expected','Expected Stats','count_pa avg obp slg woba_fg_weights xba xslg xwoba'),
    preset('batted','Batted Ball Profile','count_pa count_bbe ground_ball_pct line_drive_pct fly_ball_pct popup_pct avg_la sweet_spot_pct'),
    preset('bat','Bat Tracking','count_pa avg_bat_speed fast_swing_pct avg_swing_length savant_avg_bat_speed savant_fast_swing_pct savant_avg_swing_length'),
    preset('models','Custom Models','count_pa decision_plus respected_plus chase_pct zone_pct xwoba fg_wrc_plus'),
    preset('value','Player Value','count_pa fg_wrc_plus fg_woba fg_war fg_off fg_bsr fg_def fg_wraa fg_wsb'),
  ],
  pitcher:[
    preset('overview','Overview','count_pitches woba_against xwoba_against fip stuff_plus location_plus pitching_plus k_minus_bb_pct'),
    preset('results','Run Prevention','count_pitches count_games count_plate_appearances woba_against xwoba_against run_value_per_100 expected_run_value_per_100 fip xfip siera xera'),
    preset('miss','Swing and Miss','count_pitches count_swings strikeout_pct k_minus_bb_pct swing_pct whiff_pct zone_whiff_pct out_of_zone_whiff_pct swstr_pct putaway_pct csw_pct chase_pct'),
    preset('command','Command & Control','count_pitches strike_pct zone_pct walk_pct strikeout_pct k_minus_bb_pct chase_pct location_plus release_point_sd_inches'),
    preset('contact','Contact Management','count_pitches count_batted_balls avg_exit_velocity hard_hit_pct barrel_pct gb_pct fb_pct ld_pct pu_pct woba_against xba xslg xwoba_against'),
    preset('shape','Pitch Characteristics','count_pitches avg_velocity avg_effective_velocity max_velocity avg_spin avg_arm_angle vaa vaa_adj haa haaaa horizontal_break vertical_break release_extension release_point_sd_inches'),
    preset('models','Pitch Quality','count_pitches stuff_plus location_plus pitching_plus run_value_per_100 expected_run_value_per_100'),
  ],
}
export const defaultView=():ColumnView=>({preset:'overview',keys:[]})
export function visibleColumns(role:PlayerType,view:ColumnView,defs:MetricDefinition[]):MetricDefinition[]{
  if(view.preset==='all')return defs
  const keys=view.preset==='custom'?view.keys:(PRESETS[role].find(p=>p.id===view.preset)??PRESETS[role][0]).keys
  const selected=new Set(keys)
  return defs.filter(d=>selected.has(d.key))
}
export function toggleColumn(role:PlayerType,view:ColumnView,defs:MetricDefinition[],key:string,checked:boolean):ColumnView{
  // Keep preset/custom selections for metrics not available in the current season.
  const keys=view.preset==='custom'?view.keys:view.preset==='all'?defs.map(d=>d.key):(PRESETS[role].find(p=>p.id===view.preset)??PRESETS[role][0]).keys
  const next=new Set(keys)
  if(checked)next.add(key);else next.delete(key)
  return {preset:'custom',keys:[...next]}
}
export function metricGroupLabel(group:string){
  const labels:Record<string,string>={traditional:'Traditional',discipline:'Plate Discipline',contact_quality:'Quality of Contact',expected:'Expected Stats',batted_ball:'Batted Ball Profile',bat_tracking:'Bat Tracking'}
  return labels[group]??group
}

// Display-only formatting: preserve catalog labels, metric keys, and provenance.
export function metricLabel(label:string):string{
  return label.replace(/\s*\((?:calculated|local|savant|fg)\)\s*$/i,'')
}
