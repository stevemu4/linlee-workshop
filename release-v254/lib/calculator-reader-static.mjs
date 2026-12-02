const page='/calculator-reader-inline.html';
const script='/calculator-reader-inline.js';
export const isCalculatorReaderAsset=path=>path===page||path===script;

export function secureCalculatorReaderPage(path,headers){
  if(path===page){
    headers.set('Content-Security-Policy', "default-src 'self'; frame-ancestors 'self' https://linlee.auspex-ai.cn; base-uri 'none'; form-action 'none'");
  }
}
