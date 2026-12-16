import {useEffect,useRef,useState} from 'react'
import type {RefObject} from 'react'

type Entry={key:string;label:string;element:HTMLDetailsElement}
export function SummarySectionNav({surface}:{surface:RefObject<HTMLDivElement|null>}){
 const [entries,setEntries]=useState<Entry[]>([])
 const [active,setActive]=useState('')
 const current=useRef<Entry[]>([])
 const nav=useRef<HTMLElement>(null)
 useEffect(()=>{
  const root=surface.current
  if(!root)return
  const scan=()=>{
   const sections=Array.from(root.querySelectorAll<HTMLDetailsElement>('details.summary-report-section')).filter(el=>!el.parentElement?.closest('details.summary-report-section')&&!el.hidden)
   const next=sections.flatMap((element,i)=>{
    const label=element.querySelector(':scope > summary')?.textContent?.trim()
    return label?[{key:String(i)+':'+label,label,element}]:[]
   })
   if(next.length===current.current.length&&next.every((e,i)=>e.element===current.current[i].element&&e.label===current.current[i].label))return
   current.current=next;setEntries(next)
   setActive(old=>next.some(e=>e.key===old)?old:next[0]?.key??'')
  }
  scan()
  const observer=new MutationObserver(scan)
  observer.observe(root,{childList:true,subtree:true})
  let frame=0
  function update(){
   cancelAnimationFrame(frame)
   frame=requestAnimationFrame(()=>{
    const line=(nav.current?.getBoundingClientRect().bottom??0)+24
    let entry=current.current[0]
    for(const item of current.current)if(item.element.getBoundingClientRect().top<=line)entry=item
    if(entry)setActive(entry.key)
   })
  }
  // Capture nested Hub scroll containers as well as page scrolling.
  window.addEventListener('scroll',update,true)
  window.addEventListener('resize',update)
  return()=>{observer.disconnect();cancelAnimationFrame(frame);window.removeEventListener('scroll',update,true);window.removeEventListener('resize',update)}
 },[surface])
 function jump(key:string){
  const item=current.current.find(e=>e.key===key)
  if(!item)return
  item.element.open=true
  const heading=item.element.querySelector('summary')
  item.element.style.scrollMarginTop=((nav.current?.getBoundingClientRect().height??0)+20)+'px'
  item.element.scrollIntoView({block:'start'})
  heading?.focus({preventScroll:true});setActive(key)
 }
 if(!entries.length)return null
 return <nav ref={nav} className="summary-section-nav" aria-label="Report sections">
  <div className="summary-section-links">{entries.map(e=><button key={e.key} type="button" aria-current={active===e.key?'location':undefined} onClick={()=>jump(e.key)}>{e.label}</button>)}</div>
  <label className="summary-section-select">Jump to section<select value={active} onChange={e=>jump(e.target.value)}>{entries.map(e=><option key={e.key} value={e.key}>{e.label}</option>)}</select></label>
 </nav>
}
