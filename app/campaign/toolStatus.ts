import {useEffect,useState} from 'react';
import {deviceClient} from '../../lib/device-projects.mjs';
import type {Space} from '../ProjectSpace';
import {createCloudClient} from '../../lib/cloud-client.mjs';
export interface CalcProject { id: string; name: string; level: string; tag: string; launch: string; days: number | null; submitted: number | null; updatedAt: string }
export interface ToolStatus {
  calculator: Map<string, CalcProject>;
  briefing: Map<string, { pages: number; generatedAt: string; updatedAt: string }>;
  copydesk: (projectId: string) => { fields: number; chosen: number } | null;
}


type Summary={calculator?:CalcProject;briefing?:{pages:number;generatedAt:string;updatedAt:string};copydesk?:{fields:number;chosen:number}};
export function useToolStatus(account:string, refresh:unknown,space:Space):ToolStatus{
 const [rows,setRows]=useState<{id:string;summary?:Summary}[]>([]);
 useEffect(()=>{
  let live=true,order=0;
  const read=async()=>{const run=++order;try{const list=await (space==='device'?deviceClient(account):createCloudClient(account,fetch,true)).list();if(live&&run===order)setRows(list);}catch{if(live&&run===order)setRows([]);}};
  void read();const timer=setInterval(()=>{if(!document.hidden)void read()},15000);
  window.addEventListener('focus',read);
  return ()=>{live=false;clearInterval(timer);window.removeEventListener('focus',read)};
 },[account,refresh,space]);
 const calculator=new Map<string,CalcProject>(),briefing:ToolStatus['briefing']=new Map(),copy=new Map<string,{fields:number;chosen:number}>();
 for(const row of rows){const info=row.summary;if(info?.calculator)calculator.set(row.id,{...info.calculator,id:row.id});if(info?.briefing)briefing.set(row.id,info.briefing);if(info?.copydesk)copy.set(row.id,info.copydesk);}
 return {calculator,briefing,copydesk:id=>copy.get(id)||null};
}
