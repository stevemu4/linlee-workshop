import {CALC_KEY,TOOL_KEY,COPY_PREFIX,draftKey} from './cloud-local.mjs';
import {projectName,copyProjectId,verifyProject} from './cloud-format.mjs';

// Each open editor has an independent durable draft. Two tabs can safely edit the same cloud revision.
export function createProjectEditor(input,{owner,client,drafts,onState,delay=1500}) {
  let project=verifyProject(input.project), remoteId=input.remoteId, revision=input.revision;
  let suffix=input.suffix||(input.name===projectName(project)+'（冲突副本）'?'（冲突副本）':''), seq=input.pending?1:0, acknowledged=0, timer, inFlight=null, closed=false;
  let localQueue=Promise.resolve(), localVersion=0, durable=0, message='', status=seq?'pending':'saved', newer=false;
  const key=crypto.randomUUID(), values=new Map(), id=project.id;
  if(project.calculator) values.set(CALC_KEY,JSON.stringify({format:'linlee-projects',version:3,projects:[project.calculator]}));
  if(project.calculatorData) values.set(TOOL_KEY,JSON.stringify(project.calculatorData));
  if(project.copydesk) values.set(draftKey(project.copydesk.id),JSON.stringify(project.copydesk));
  const name=()=>projectName(project)+suffix;
  const state=()=>({key,remoteId,revision,name:name(),status,message,newer,dirty:seq!==acknowledged,forked:!!suffix});
  function notify(){if(!closed)onState(state());}
  function remember() {
    const order=++localVersion;
    localQueue=localQueue.catch(()=>{}).then(()=>{
      if(order!==localVersion) return;
      if(seq===acknowledged) return drafts.remove(owner,key);
      const saving=seq;
      return drafts.put({owner,key,remoteId,revision,suffix,name:name(),project,pending:true,stamp:crypto.randomUUID()}).then(()=>{durable=saving;});
    });
    return localQueue;
  }
  function schedule(ms=delay){clearTimeout(timer);if(!closed)timer=setTimeout(()=>void sync(),ms);}
  function changed(patch){
    project={...project,...patch};
    seq++;status='pending';message='';notify();schedule();
    const saved=remember();
    saved.catch(error=>{message=error.message;status='error';notify();});
    return saved;
  }
  async function upload() {
    const sent=seq, snapshot=project;
    status='syncing';message='';notify();
    try {
      let result;
      const write=()=>client.save({remoteId,revision,name:projectName(snapshot)+suffix,project:snapshot});
      try { result=await write(); }
      catch(error) {
        if(error.status!==409) throw error;
        // Keep both revisions. Persist the new identity before the write so retries cannot multiply copies.
        remoteId=crypto.randomUUID();revision=null;suffix='（冲突副本）';newer=false;
        await remember();notify();
        result=await write();
      }
      revision=result.revision;acknowledged=sent;newer=false;
      await remember();
      status=seq===sent?'saved':'pending';
      if(seq!==sent) schedule();
    } catch(error) {
      status='error';message=error instanceof TypeError || error.name==='TimeoutError'?'网络暂时不可用，修改待同步。':error.message;
      if(!closed && (!error.status || error.status>=500)) schedule(30000);
    }
    notify();
  }
  function sync(){
    clearTimeout(timer);
    if(closed || seq===acknowledged) return inFlight||Promise.resolve();
    if(!inFlight) inFlight=upload().finally(()=>{inFlight=null;});
    return inFlight;
  }
  const storage={
    get length(){return values.size;},
    key:index=>[...values.keys()][index]??null,
    getItem:key=>values.get(key)??null,
    removeItem:key=>{values.delete(key);},
    setItem(key,text){
      if(values.get(key)===text) return;
      if(key===CALC_KEY){
        const p=JSON.parse(text).projects;
        if(p.length!==1 || p[0].id!==id) throw new Error('请在云端项目列表中管理项目。');
        changed({calculator:p[0]});
      }else if(key===TOOL_KEY){
        changed({calculatorData:JSON.parse(text)});
      }else if(key.startsWith(COPY_PREFIX)){
        const p=JSON.parse(text);
        if(copyProjectId(p)!==id || key!==draftKey(p.id)) throw new Error('文案与当前云端项目不匹配。');
        changed({copydesk:p});
      }
      values.set(key,text);
    }
  };
  return {
    key,projectId:id,storage,state,sync,needsLocalSave:()=>seq>Math.max(acknowledged,durable),
    bridge:{id,get name(){return projectName(project);},storage},
    briefing:{
      allProjects:async()=>project.briefing?[project.briefing]:[],
      saveProject(p){if(p.id!==id) throw new Error('宣讲与当前云端项目不匹配。');return changed({briefing:p});},
    },
    async start(){
      if(input.pending){
        await remember();
        if(input.key && input.key!==key) await drafts.removeIfCurrent(owner,input.key,input.stamp);
        schedule();
      }
      notify();
    },
    async check(){
      if(closed || inFlight) return;
      if(seq!==acknowledged){await sync();return;}
      const base=revision;
      try{
        const current=await client.info(remoteId);
        if(!closed && seq===acknowledged && revision===base){newer=current.revision!==base;notify();}
      }catch(error){if(error.status===404 && !closed){newer=true;notify();}}
    },
    async checkpoint(){if(seq!==acknowledged) await remember();await localQueue;},
    async settle(){
      if(inFlight) await inFlight;
      if(seq===acknowledged) return;
      await remember();
      if(globalThis.navigator?.onLine!==false) await sync();
    },
    stop(){closed=true;clearTimeout(timer);}
  };
}
