import {confirmAsk} from './motion';
import {createContext,useContext} from 'react';

export type Space = 'device' | 'team';
export const ProjectSpace = createContext<{
  space:Space; positionTitle:string; membershipKnown:boolean; canReadTeam:boolean; member:string|null; switchTo:(space:Space,id?:string,library?:boolean)=>void;
}>({space:'team',positionTitle:'',membershipKnown:false,canReadTeam:false,member:null,switchTo:()=>{}});
export const useProjectSpace=()=>useContext(ProjectSpace);

export function confirmProjectShare(name:string){
  return confirmAsk({title:'上传「'+name+'」到营销部？',body:'项目看板、节点、预算和三种工具的已保存资料将对获授权的营销部账号可见。本机副本会保留。',ok:'上传并打开共享项目'});
}
