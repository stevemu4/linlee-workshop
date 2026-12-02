import {CHUNK_BYTES,MAX_BYTES,MAX_CHUNKS,projectName,projectTools,verifyProject} from './cloud-format.mjs';
import {readCalculatorProjects,readCopydeskDraft,briefingStatus} from '../app/campaign/core/bridge.js';
export const projectSummary = project=>({calculator:project.calculator?readCalculatorProjects(JSON.stringify({format:'linlee-projects',projects:[project.calculator]}))[0]:null,briefing:briefingStatus(project.briefing),copydesk:project.copydesk?readCopydeskDraft(JSON.stringify(project.copydesk)):null});
const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');

async function mapParts(items,fn) {
  let next=0;
  const result=new Array(items.length);
  async function worker(){while(next<items.length){const i=next++; result[i]=await fn(items[i],i);}}
  await Promise.all(Array.from({length:Math.min(3,items.length)},worker));
  return result;
}

export function createCloudClient(owner,fetcher=fetch,team=false) {
  async function request(query='',{body,binary=false}={}) {
    const headers={'X-Workshop-Account':owner}, init={headers,cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(45000)};
    if(body!==undefined){
      init.method='POST';
      headers['Content-Type']=binary?'application/octet-stream':'application/json';
      init.body=binary?body:JSON.stringify(body);
    }
    const response=await fetcher('/api/projects'+query+(team?(query?'&':'?')+'space=marketing':''),init);
    if(!response.ok){
      const info=await response.json().catch(()=>({}));
      const error=new Error(info.error||'云端暂时无法连接，请稍后重试。');
      error.status=response.status;
      throw error;
    }
    return binary && body===undefined?new Uint8Array(await response.arrayBuffer()):response.json();
  }
  return {
    list:async()=>(await request()).projects,
    info:id=>request('?id='+encodeURIComponent(id)),
    remove:({id,revision})=>request('',{body:{op:'delete',id,base:revision}}),
    async load(id) {
      const meta=await request('?id='+encodeURIComponent(id));
      if(!Array.isArray(meta.chunks)||!meta.chunks.length||meta.chunks.length>MAX_CHUNKS) throw new Error('云端项目清单无效。');
      const parts=await mapParts(meta.chunks,async hash=>{
        const bytes=await request('?chunk='+hash,{binary:true});
        if(bytes.length>CHUNK_BYTES || await digest(bytes)!==hash) throw new Error('云端项目校验失败，请重新打开。');
        return bytes;
      });
      const project=verifyProject(JSON.parse(await new Blob(parts).text()));
      return {remoteId:meta.id,revision:meta.revision,name:meta.name,project};
    },
    async save({remoteId,revision,name,project,history=undefined}) {
      verifyProject(project);
      const bytes=new TextEncoder().encode(JSON.stringify(project));
      if(bytes.length>MAX_BYTES) throw new Error('单个云端项目最多 120 MB，请减少配图后重试。');
      const parts=[];
      for(let i=0;i<bytes.length;i+=CHUNK_BYTES) parts.push(bytes.subarray(i,i+CHUNK_BYTES));
      const chunks=await mapParts(parts,digest);
      async function commit(){
        const {missing}=await request('',{body:{op:'missing',chunks}});
        await mapParts(missing,hash=>request('?chunk='+hash,{binary:true,body:parts[chunks.indexOf(hash)]}));
        return request('',{body:{op:history?'publish-device':'save',...(history?{history}:{}),id:remoteId,base:revision,name:name||projectName(project),tools:projectTools(project),chunks,...(team?{summary:projectSummary(project)}:{})}});
      }
      try{return await commit();}catch(error){if(error.status!==422)throw error;return commit();}
    }
  };
}
