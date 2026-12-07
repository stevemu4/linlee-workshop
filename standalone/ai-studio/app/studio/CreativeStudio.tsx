import {useEffect,useRef,useState} from 'react';
import {Aperture,ArrowUp,ArrowUpRight,Image as ImageIcon,MessageCircle,RotateCcw} from 'lucide-react';
import {previewReply,sample,type Turn} from './preview';
import PosterArt from './PosterArt';
import {defaults,efforts,models,outputs,readSettings,type Settings} from './settings';
import './studio.css';

type Chat = {turns:Turn[]; draft:string; settings:Settings};
const empty=():Chat=>({turns:[],draft:'',settings:defaults});
function loadChat(key:string):Chat {
  try{
    const saved=JSON.parse(sessionStorage.getItem(key)||'null');
    if(saved && typeof saved.draft==='string' && Array.isArray(saved.turns) && saved.turns.every((t:Turn)=>typeof t?.prompt==='string'&&typeof t.reply==='string'))return {turns:saved.turns,draft:saved.draft,settings:readSettings(saved.settings,saved.image===true)};
  }catch{ /* A new tab can still run the preview when session storage is unavailable. */ }
  return empty();
}
export default function CreativeStudio({owner}:{owner:string}){
  const key='linlee-studio-preview:v1:'+owner;
  const [chat,setChat]=useState<Chat>(()=>loadChat(key));
  const [storageError,setStorageError]=useState(false);
  const [resetting,setResetting]=useState(false);
  const input=useRef<HTMLTextAreaElement>(null);
  const stream=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    try{sessionStorage.setItem(key,JSON.stringify(chat));setStorageError(false)}catch{setStorageError(true)}
  },[key,chat]);
  useEffect(()=>{const el=stream.current;if(el)el.scrollTop=el.scrollHeight},[chat.turns.length]);
  function send(text=chat.draft){
    const prompt=text.trim();
    if(!prompt)return;
    setChat(prev=>({...prev, draft:'',turns:[...prev.turns,previewReply(prompt,prev.turns,prev.settings)]}));
    input.current?.focus();
  }
  function selectSetting(name:keyof Settings,value:string){
    setChat(prev=>({...prev,settings:readSettings({...prev.settings,[name]:value})}));
  }
  const latest=chat.turns.at(-1);
  return <section className="studio-page" aria-label="AI 创作室">
    <div className="studio-shell">
      <div className="studio-bar"><div className="studio-name"><Aperture size={24}/><h1>AI 创作室</h1></div><span className="studio-status">本地预览 · 示例模式</span></div>
      {chat.turns.length>0&&<div className="studio-actions">{resetting?<><span>清空本页对话？</span><button onClick={()=>setResetting(false)}>取消</button><button onClick={()=>{setChat(prev=>({...empty(),settings:prev.settings}));setResetting(false);input.current?.focus()}}>确认清空</button></>:<button onClick={()=>setResetting(true)}><RotateCcw size={14}/>重新开始</button>}</div>}
      <div className="studio-stream" ref={stream}>
      {!latest?<div className="studio-welcome">
        <div className="studio-intro"><h2>今天想创作什么？</h2><p>一起想上新主题、写文案，或者把想法画成一张海报。</p>
          <div className="studio-starters">{chat.settings.output!=='image'&&<button onClick={()=>send('给青柠新品想三个上新主题')}><MessageCircle size={17}/>想三个上新主题<ArrowUpRight size={15}/></button>}
          {chat.settings.output!=='text'&&<button onClick={()=>send('画一张青柠上新海报')}><ImageIcon size={17}/>画一张青柠海报<ArrowUpRight size={15}/></button>}</div>
        </div>
        <div className="studio-specimen"><PosterArt poster={sample}/><span>青柠上新 · 海报样稿</span></div>
      </div>:<div className="studio-thread" role="log" aria-label="创作对话" aria-live="polite">{chat.turns.map((turn,i)=><div className="studio-turn" key={i}>
        <div className="studio-user"><span className="studio-sr">你：</span>{turn.prompt}</div>
        <div className="studio-response"><div className="studio-speaker"><Aperture size={15}/>创作室{turn.settings&&<small>{models[turn.settings.model]} · {efforts[turn.settings.effort]}推理 · {outputs[turn.settings.output]}</small>}</div><p>{turn.reply}</p>{turn.poster&&<PosterArt poster={turn.poster} onDownload/>}</div>
      </div>)}
      <div className="studio-follow">{(chat.settings.output==='text'?['写一句上新文案']:latest.poster?['背景改成蓝色','杯子放大一点','改成横版']:chat.settings.output==='image'?['按第二个方向画一张海报']:['按第二个方向画一张海报','写一句上新文案']).map(text=><button key={text} onClick={()=>send(text)}>{text}</button>)}</div>
      </div>}
      </div>
      <form className="studio-form" onSubmit={e=>{e.preventDefault();send()}}>
        <textarea ref={input} aria-label="创作消息" placeholder={latest?'继续聊，或说说这张图要怎么改…':'写下你的想法，或描述想画的图…'} value={chat.draft} rows={2} maxLength={4000}
          onChange={e=>setChat({...chat,draft:e.target.value})}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.nativeEvent.keyCode!==229){e.preventDefault();send()}}}/>
        <div className="studio-controls">
          <div className="studio-settings">{([['model','模型',models],['effort','推理',efforts],['output','输出',outputs]] as const).map(([key,label,options])=>
            <label key={key}>{label}<select aria-label={label} value={chat.settings[key]} onChange={e=>selectSetting(key,e.target.value)}>{Object.entries(options).map(([value,name])=><option key={value} value={value}>{name}</option>)}</select></label>)}</div>
          <button type="submit" className="studio-send" aria-label="发送" disabled={!chat.draft.trim()}><ArrowUp size={19}/></button></div>
      </form>
      <p className="studio-note" role="status">{storageError?'此浏览器暂时无法保存，刷新前请留存所需内容。':'对话和图片由本地模板演示，当前标签页内保留。'}</p>
    </div>
  </section>;
}
