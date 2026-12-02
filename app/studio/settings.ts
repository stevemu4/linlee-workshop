export const models = {'gpt-6.2-sol':'GPT-6.2 Sol','gpt-6.2-astra':'GPT-6.2 Astra'};
export const efforts = {low:'低',medium:'中',high:'高',xhigh:'超高',max:'最高'};
export const outputs = {auto:'自动判断',text:'仅对话',image:'生图'};
export type Settings = {model:keyof typeof models; effort:keyof typeof efforts; output:keyof typeof outputs};
export const defaults:Settings = {model:'gpt-6.2-sol',effort:'medium',output:'auto'};
export function readSettings(saved?:Partial<Settings>,legacyImage=false):Settings {
  return {
    model:saved?.model && Object.hasOwn(models,saved.model)?saved.model:defaults.model,
    effort:saved?.effort && Object.hasOwn(efforts,saved.effort)?saved.effort:defaults.effort,
    output:saved?.output && Object.hasOwn(outputs,saved.output)?saved.output:legacyImage?'image':'auto'
  };
}
