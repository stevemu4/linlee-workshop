export type NodeStatus = 'todo' | 'doing' | 'pending' | 'blocked' | 'done';
export type ToolId = 'calculator' | 'briefing' | 'copydesk';

export interface Person { id: string; name: string; role: string; dept?: string; accountId?: string }
export interface Project {
  id: string; code: string; name: string; template: 'launch' | 'ip' | 'moment'; grade: string; launchDate: string;
  status: string; ownerId: string; team: Record<string, string>; createdAt?: string; launchDateConfirmed?: boolean; chatName?: string; chatId?: string; plmCode?: string;
  links: Record<string, string>;
}
export interface CNode {
  id: string; projectId: string; stage: string; name: string; role: string; ownerId: string; dueDate: string;
  status: NodeStatus; doneAt: string | null; note: string; blockedReason: string; collabDept: string; reviewRound: number | null;
  templateName?: string;
  scheduleConfirmed?: boolean;
  /** 尚未填报的模板建议，在视图中派生。 */
  backlog?: boolean;
}
export interface Collab {
  id: string; projectId: string; nodeName: string; fromId: string; toDept: string; contact: string; isExternal: boolean;
  item: string; status: string; result: string; createdAt: string; filledAt: string | null; confirmedAt: string | null;
}
export interface Asset { id: string; projectId: string; type: string; title: string; version: string; status: string; ownerId: string; updatedAt: string; url: string }
export interface BudgetLine { id: string; projectId: string; category: string; item: string; budget: number; committed: number; paid: number; separateApproval: boolean; vendor?: string }
export interface Log { at: string; operatorId: string | null; source: string; action: string; projectId?: string; target: string; detail: string }
export interface Daily { projectId: string; date: string; text: string }
export interface Data {
  meta: { today: string; source: string; syncedAt?: string };
  people: Person[]; projects: Project[]; nodes: CNode[]; collabs: Collab[]; assets: Asset[];
  budgetLines: BudgetLine[]; logs: Log[]; dailySummaries: Daily[];
}

/** 发给其他工具的项目信息 */
export interface ToolProject { id: string; name: string; launch: string; level: string; tag: string }
export type OpenTool = (tool: ToolId, project: ToolProject) => void;

export interface Attention {
  kind: string; tone: 'bad' | 'warn' | 'good'; mark: string; title: string; sub: string;
  target: { project?: string; node?: string; tab?: string };
}
