import test from 'node:test';
import assert from 'node:assert/strict';
import {createSessionMonitor} from '../lib/session-monitor.mjs';
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
function harness(){let time=1000,calls=0;const requests=[],states=[],timers=new Map();let timerId=0;
 const monitor=createSessionMonitor({fetchSession:()=>{calls++;const d=deferred();requests.push(d);return d.promise},onChange:s=>states.push(s),now:()=>time,setTimer:(cb,ms)=>{timers.set(++timerId,{cb,at:time+ms});return timerId},clearTimer:id=>timers.delete(id)});
 return {monitor,states,requests,get calls(){return calls},async tick(ms=0){time+=ms;for(const [id,t] of [...timers])if(t.at<=time){timers.delete(id);t.cb()}await Promise.resolve()},valid:{user:{id:'u',name:'测试'},expiresAt:121000}};
}
async function login(h){const p=h.monitor.check();await h.tick();h.requests[0].resolve(h.valid);await p;assert.equal(h.monitor.getState().status,'valid')}
test('rapid window/iframe focus events neither hide valid UI nor multiply session requests',async()=>{
 const h=harness();await login(h);for(let i=0;i<20;i++)await h.monitor.check();assert.equal(h.calls,1);assert.equal(h.states.filter(s=>s.status==='checking').length,1);
 await h.tick(31000);const a=h.monitor.check(),b=h.monitor.check();assert.equal(a,b);await h.tick();assert.equal(h.calls,2);assert.equal(h.monitor.getState().status,'valid');h.requests[1].resolve(h.valid);await a;assert.equal(h.monitor.getState().status,'valid');
});
test('temporary background outage preserves a verified session, but never beyond its expiry',async()=>{
 const h=harness();await login(h);await h.tick(31000);const p=h.monitor.check();await h.tick();h.requests[1].reject(new Error('timeout'));await p;assert.equal(h.monitor.getState().status,'valid');await h.tick(90000);assert.equal(h.monitor.getState().status,'expired');assert.equal(h.monitor.getState().user.id,'u');
});
test('explicit anonymous response locks the UI immediately even before the cached expiry',async()=>{
 const h=harness();await login(h);await h.tick(31000);const p=h.monitor.check();await h.tick();h.requests[1].resolve({user:null});await p;assert.equal(h.monitor.getState().status,'expired');assert.equal(h.monitor.getState().expiresAt,0);
});
test('logout wins over an older successful request and future focus events',async()=>{
 const h=harness();await login(h);await h.tick(31000);const p=h.monitor.check();await h.tick();h.monitor.logout();h.requests[1].resolve(h.valid);await p;await h.monitor.check({force:true});assert.equal(h.monitor.getState().status,'logged-out');assert.equal(h.calls,2);
});
test('initial failure stays blocked and a later successful retry can recover',async()=>{
 const h=harness(),p=h.monitor.check();await h.tick();h.requests[0].reject(new Error('offline'));await p;assert.equal(h.monitor.getState().status,'unavailable');assert.equal(h.monitor.getState().user,null);await h.tick(31000);const retry=h.monitor.check();await h.tick();h.requests[1].resolve(h.valid);await retry;assert.equal(h.monitor.getState().status,'valid');
});
test('restored tab checks known expiry before throttling and cannot use expired server responses',async()=>{
 const h=harness();await login(h);await h.tick(120001);const p=h.monitor.check();await h.tick();assert.equal(h.monitor.getState().status,'expired');h.requests[1].resolve(h.valid);await p;assert.equal(h.monitor.getState().status,'expired');
});
test('destroy prevents outstanding responses from changing unmounted state',async()=>{
 const h=harness(),p=h.monitor.check();await h.tick();h.monitor.destroy();const count=h.states.length;h.requests[0].resolve(h.valid);await p;assert.equal(h.states.length,count);
});
