// Requests stay below the existing 1 MiB reverse-proxy limit, including large illustrated briefs.
export const CHUNK_BYTES = 512 * 1024;
export const MAX_BYTES = 120 * 1024 * 1024;
export const MAX_CHUNKS = Math.ceil(MAX_BYTES / CHUNK_BYTES);
export const toolNames = {calculator:'目标测算', briefing:'宣讲 / PPT', copydesk:'文案台'};
export const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 512 && !/[\u0000-\u001f]/.test(id);
export const projectTools = project => Object.keys(toolNames).filter(key => project[key]);
export const projectName = project => ([project.calculator?.target?.name,project.briefing?.name,project.copydesk?.name].find(name=>typeof name==='string'&&name.trim())||'未命名项目').trim().slice(0,200);
export const copyProjectId = draft => draft.id.startsWith('project:') ? draft.id.slice(8) : draft.id;

export function verifyProject(project) {
  if (project?.format !== 'linlee-workshop-project' || project.version !== 1 || !validId(project.id) || !projectTools(project).length ||
      (project.calculator && (project.calculator.id !== project.id || !project.calculator.target)) ||
      (project.briefing && (project.briefing.id !== project.id || typeof project.briefing.source !== 'string' || !Array.isArray(project.briefing.pages))) ||
      (project.copydesk && (!validId(project.copydesk.id) || copyProjectId(project.copydesk) !== project.id || !Array.isArray(project.copydesk.rows)))) {
    throw new Error('云端项目格式不完整，请重新打开。');
  }
  return project;
}
