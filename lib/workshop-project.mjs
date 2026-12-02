export function linkCalculatorProject(projects,input,now=new Date().toISOString()){
 if(!input||typeof input.id!=='string'||!input.id||input.id.length>200||typeof input.name!=='string'||input.name.length>200||typeof input.launch!=='string'||input.launch.length>20)throw Error('测算项目信息不完整，请回到目标测算重试。');
 const existing=projects.find(p=>p.id===input.id);
 if(existing)return {project:existing,created:false};
 const name=input.name.trim().slice(0,80)||'未命名项目';
 return {created:true,project:{id:input.id,name,source:`项目名称：${name}\n上线时间：${input.launch||'待确认'}\n\n请补充产品、传播、订货、陈列和培训资料。`,instructions:'',sourceNames:['目标测算 · 项目基本信息'],pages:[],updatedAt:now}};
}
