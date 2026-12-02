import {Component, type ReactNode} from 'react';

// 一个工具崩了，只影响它自己那一块：顶栏和其他工具照常可用，资料不动。
export default class ErrorBoundary extends Component<{name:string;children:ReactNode},{error:Error|null}>{
  state={error:null as Error|null};
  static getDerivedStateFromError(error:Error){return {error};}
  componentDidCatch(error:Error){console.error(`[${this.props.name}]`,error);}
  render(){
    if(!this.state.error)return this.props.children;
    return <div className="tool-crash" role="alert">
      <strong>{this.props.name}没能打开</strong>
      <p>已保存的资料不受影响。可以先重试；还不行就刷新页面。</p>
      <div><button className="tool-crash-retry" onClick={()=>this.setState({error:null})}>重试</button><button onClick={()=>location.reload()}>刷新页面</button></div>
    </div>;
  }
}
