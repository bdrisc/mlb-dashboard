import type {MetricDefinition,SeasonSummary} from './types'
type Group={title:string;keys:string[];wide?:boolean}
const group=(title:string,keys:string,wide=false):Group=>({title,keys:keys.split(' '),wide})
export const SUMMARY_GROUPS:Record<SeasonSummary['role'],Group[]>={
 hitter:[
  group('Overall Results','count_pa count_ab count_h count_hr count_double count_triple count_bb count_so avg obp slg ops iso babip woba_fg_weights k_pct bb_pct',true),
  group('Plate Discipline','swing_pct chase_pct z_swing_pct contact_pct z_contact_pct o_contact_pct whiff_pct swstr_pct zone_pct',true),
  group('Contact Quality','count_bbe avg_ev ev90 avg_la hard_hit_pct barrel_pct sweet_spot_pct'),
  group('Expected Statistics','xba xslg xwoba'),
  group('Batted Ball Profile','ground_ball_pct line_drive_pct fly_ball_pct popup_pct'),
  group('Bat Tracking','avg_bat_speed fast_swing_pct avg_swing_length'),
  group('Custom Models','decision_plus respected_plus',true),
  group('FanGraphs Statistics','fg_pa fg_avg fg_obp fg_slg fg_ops fg_iso fg_babip fg_bb_pct fg_k_pct fg_woba fg_wrc_plus fg_war fg_off fg_bsr fg_def fg_wraa fg_wsb',true),
  group('Published Bat Tracking','savant_avg_bat_speed savant_fast_swing_pct savant_avg_swing_length'),
  group('Sample','count_pitches'),
 ],
 pitcher:[
  group('Overall Results','strikeout_pct walk_pct k_minus_bb_pct woba_against xwoba_against xba xslg run_value_per_100 expected_run_value_per_100',true),
  group('Run Prevention','fip xfip siera xera'),
  group('Whiff and Finishing','whiff_pct zone_whiff_pct out_of_zone_whiff_pct swstr_pct putaway_pct'),
  group('Strike Throwing and Chase','strike_pct csw_pct zone_pct chase_pct'),
  group('Contact Quality Allowed','avg_exit_velocity hard_hit_pct barrel_pct'),
  group('Batted-Ball Profile','gb_pct fb_pct ld_pct pu_pct'),
  group('FanGraphs Grades','stuff_plus location_plus pitching_plus'),
  group('Pitch Characteristics','avg_velocity avg_effective_velocity max_velocity avg_spin avg_arm_angle vaa vaa_adj haa haaaa horizontal_break vertical_break release_extension release_point_sd_inches',true),
  group('Sample','count_pitches count_games count_plate_appearances count_swings count_batted_balls',true),
 ]
}
export function summaryGroups(role:SeasonSummary['role'],defs:MetricDefinition[]){
 const byKey=new Map(defs.map(d=>[d.key,d]))
 const used=new Set<string>()
 const groups=SUMMARY_GROUPS[role].map(g=>({...g,metrics:g.keys.flatMap(k=>{const d=byKey.get(k);if(!d||used.has(k))return [];used.add(k);return [d]})})).filter(g=>g.metrics.length)
 const remaining=defs.filter(d=>!used.has(d.key))
 if(remaining.length)groups.push({title:'Additional Statistics',keys:remaining.map(d=>d.key),wide:true,metrics:remaining})
 return groups
}
export const ARSENAL_VIEWS=[
 {id:'results',label:'Results',keys:['run_value_per_100','whiff_pct']},
 {id:'shape',label:'Pitch Shape',keys:['avg_velocity','avg_spin','horizontal_break','vertical_break']},
 {id:'grades',label:'Grades',keys:['stuff_plus','location_plus','pitching_plus']},
] as const
export const ARSENAL_LABELS:Record<string,string>={pitch_name:'Pitch',pitch_count:'Pitches',usage_pct:'Usage',run_value_per_100:'RV/100',whiff_pct:'Whiff%',avg_velocity:'Velo',avg_spin:'Spin',horizontal_break:'HB',vertical_break:'IVB',stuff_plus:'Stuff+',location_plus:'Location+',pitching_plus:'Pitching+'}
export function arsenalValue(key:string,value:string|number|null|undefined):string{
 if(value==null)return '—'
 if(typeof value==='string')return value
 if(!Number.isFinite(value))return '—'
 if(key==='pitch_count'||key==='avg_spin')return value.toLocaleString('en-US',{maximumFractionDigits:0})
 if(key==='usage_pct'||key==='whiff_pct')return value.toFixed(1)+'%'
 return value.toFixed(1)
}


// The original hitter report prefers official published bat tracking over local measures.
// Keep alternate source values accessible, but never repeat them in the primary layout.
const HITTER_DUPLICATES=[
 ['count_pa','fg_pa'],['avg','fg_avg'],['obp','fg_obp'],['slg','fg_slg'],['ops','fg_ops'],
 ['iso','fg_iso'],['babip','fg_babip'],['bb_pct','fg_bb_pct'],['k_pct','fg_k_pct'],['woba_fg_weights','fg_woba'],
 ['savant_avg_bat_speed','avg_bat_speed'],['savant_fast_swing_pct','fast_swing_pct'],['savant_avg_swing_length','avg_swing_length'],
]
export function primarySummary(row:SeasonSummary,defs:MetricDefinition[]){
 if(row.role==='pitcher')return {groups:summaryGroups(row.role,defs).filter(g=>!['Sample','Pitch Characteristics','Additional Statistics'].includes(g.title)),references:[] as MetricDefinition[]}
 const byKey=new Map(defs.map(d=>[d.key,d]))
 const replacements=new Map<string,string>()
 const references=new Set<string>()
 const valid=(k:string)=>typeof row.metrics[k]?.value==='number'&&Number.isFinite(row.metrics[k].value)
 for(const [preferred,alternate] of HITTER_DUPLICATES){
  const preferredAvailable=byKey.has(preferred)
  const alternateAvailable=byKey.has(alternate)
  if(!preferredAvailable&&!alternateAvailable)continue
  const chosen=preferredAvailable&&(valid(preferred)||!alternateAvailable||!valid(alternate))?preferred:alternate
  const other=chosen===preferred?alternate:preferred
  if(byKey.has(other))references.add(other)
  // The visual slot is the original dashboard's local stat key for bat tracking,
  // and the dashboard's primary result key for conventional statistics.
  const slot=preferred.startsWith('savant_')?alternate:preferred
  replacements.set(slot,chosen)
 }
 const used=new Set<string>()
 const groups=SUMMARY_GROUPS.hitter.filter(g=>!['Published Bat Tracking','Custom Models','FanGraphs Statistics','Sample'].includes(g.title)).map(g=>{
  const keys=g.title==='Plate Discipline'?[...g.keys,'decision_plus','respected_plus']:g.keys
  const metrics=keys.flatMap(k=>{
   const actual=replacements.get(k)??k
   const d=byKey.get(actual)
   if(!d||references.has(actual)||used.has(actual))return []
   used.add(actual);return [d]
  })
  return {...g,metrics}
 }).filter(g=>g.metrics.length)
 // Other metrics remain available in the leaderboard data.
 return {groups,references:[] as MetricDefinition[]}
}
export function summaryPercent(row:SeasonSummary,d:MetricDefinition):number|null{
 const value=row.metrics[d.key]?.value
 if(typeof value!=='number'||!Number.isFinite(value))return null
 const pct=d.format==='fraction_pct'?value*100:d.format==='percent'?value:null
 return pct!==null&&pct>=0&&pct<=100?pct:null
}
export function summaryLabel(d:MetricDefinition):string{
 const labels:Record<string,string>={avg_bat_speed:'Avg Bat Speed',savant_avg_bat_speed:'Avg Bat Speed',avg_swing_length:'Swing Length',savant_avg_swing_length:'Swing Length',fg_war:'fWAR',avg_exit_velocity:'Avg Exit Velo',avg_effective_velocity:'Perceived Velo',release_point_sd_inches:'Release SD',expected_run_value_per_100:'xRV/100'}
 return labels[d.key]??d.label.replace(/\s*\((?:calculated|local|savant|fg)\)\s*$/i,'')
}
