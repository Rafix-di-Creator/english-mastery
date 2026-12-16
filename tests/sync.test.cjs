const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname,'..');
const read = f=>fs.readFileSync(path.join(root,f),'utf8');

class Element {
  constructor(){this.value='';this.textContent='';this.hidden=false;this.disabled=false;this.children=[];this.dataset={};this.selectedIndex=0;this.checked=false}
  replaceChildren(){this.children=[]}
  append(e){this.children.push(e)}
  querySelectorAll(){return this.children}
  reportValidity(){return true}
}
const copy=o=>JSON.parse(JSON.stringify(o));
const user={id:'test-user'};
const row=(id,status,version=1)=>({user_id:user.id,card_id:id,status,repetitions:version,due_at:status==='mastered'?null:'2020-01-01T00:00:00.000Z',updated_at:new Date(2020,0,version).toISOString()});
const pause=()=>new Promise(r=>setImmediate(r));
async function run(){
 const shared=new Map([['ic-01',row('ic-01','mastered')],['ic-02',row('ic-02','hard')]]);
 function client(){
  const nodes=Object.fromEntries([...read('index.html').matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
  nodes.scope.value='due';nodes.mode.value='flash';nodes.accent.value='en-GB';nodes.rate.value='1';
  nodes.ratings.children=['again','hard','good','easy','mastered'].map(r=>Object.assign(new Element(),{dataset:{rating:r}}));
  const events={},timers=[];
  let failRead=false,failWrite=false,holdWrite=null,holdRead=null;
  class Query{
   constructor(){this.filters=[];this.operation='select'}
   eq(k,v){this.filters.push(([_,r])=>r[k]===v);return this}
   select(){return this}
   update(r){this.operation='update';this.row=r;return this}
   insert(r){this.operation='insert';this.row=r;return this}
   delete(){this.operation='delete';return this}
   then(resolve,reject){this.execute().then(resolve,reject)}
   async execute(){
    if(this.operation==='select'){if(holdRead)await holdRead;if(failRead){failRead=false;return {error:{message:'read failed'}}};return {data:copy([...shared].filter(x=>this.filters.every(f=>f(x))).map(x=>x[1]))}}
    if(holdWrite)await holdWrite;
    if(failWrite){failWrite=false;return {error:{message:'write failed'}}}
    if(this.operation==='insert'){if(shared.has(this.row.card_id))return {error:{code:'23505'}};shared.set(this.row.card_id,copy(this.row));return {data:[copy(this.row)]}}
    const matches=[...shared].filter(x=>this.filters.every(f=>f(x)));
    if(this.operation==='delete'){for(const [id] of matches)shared.delete(id);return {data:copy(matches.map(x=>x[1]))}}
    for(const [id] of matches)shared.set(id,copy(this.row));
    return {data:matches.map(()=>copy(this.row))}
   }
  }
  const db={from:()=>new Query(),auth:{onAuthStateChange(){},getSession:async()=>({data:{session:{user}}})}};
  const document={hidden:false,getElementById:id=>nodes[id],createElement:()=>new Element(),addEventListener:(name,f)=>events[name]=f,documentElement:{classList:{add(){},toggle(){},contains(){return false}}}};
  const context=vm.createContext({console,Date,Math,Number,Array,Map,Set,Error,document,window:{addEventListener:(name,f)=>events[name]=f},localStorage:{getItem(){},setItem(){}},setTimeout:f=>{timers.push(f)},setInterval:(f,ms)=>{events.poll=f;assert.equal(ms,30000)},createClient:()=>db});
  const code=read('app-v12.js').replace(/^import[^\n]*\n/,'');
  const boot=vm.runInContext(read('cards.js')+'\n(async()=>{'+code+'\nreturn {load,session,render,start,read:()=>({ready,busy,syncing,answered,score,current:current?.id,queue:queue.map(c=>c.id),last:last?.card.id,revealed,total}),rate:status=>$(\'ratings\').onclick({target:{dataset:{rating:status}}}),undo:()=>$(\'undo\').onclick()}})()',context);
  return {nodes,document,events,boot,failNextRead:()=>failRead=true,failNextWrite:()=>failWrite=true,holdNextWrite:()=>{let release;holdWrite=new Promise(r=>release=r);return ()=>{release();holdWrite=null}},holdNextRead:()=>{let release;holdRead=new Promise(r=>release=r);return ()=>{release();holdRead=null}},flush:async()=>{while(timers.length){timers.shift()();await pause()}}};
 }
 const a=client(),b=client(),A=await a.boot,B=await b.boot;
 assert.equal(A.read().current,'ic-02');assert.equal(a.nodes.stats.textContent.includes('1/40'),true);
 // Confirmed rating advances; undo restores previous row and score.
 a.nodes.reveal.onclick();await A.rate('mastered');
 assert.equal(A.read().current,'ic-03');assert.equal(A.read().answered,1);assert.equal(shared.get('ic-02').status,'mastered');assert.equal(a.nodes.cloudStatus.dataset.state,'ok');assert.match(a.nodes.lastSave.textContent,/\d/);
 await A.undo();assert.equal(A.read().current,'ic-02');assert.equal(A.read().answered,0);assert.equal(shared.get('ic-02').status,'hard');
 // New-card undo removes only the newly added row, then presents the same card.
 a.nodes.scope.value='new';a.nodes.scope.onchange();a.nodes.reveal.onclick();await A.rate('hard');assert.equal(shared.get('ic-03').status,'hard');await A.undo();assert.equal(shared.has('ic-03'),false);assert.equal(A.read().current,'ic-03');
 // Failed write keeps current card, revealed answer and score. Retry succeeds.
 a.nodes.reveal.onclick();a.failNextWrite();await A.rate('good');assert.equal(A.read().current,'ic-03');assert.equal(A.read().revealed,true);assert.equal(A.read().answered,0);assert.equal(a.nodes.cloudStatus.dataset.state,'error');
 await A.rate('good');assert.equal(A.read().current,'ic-04');assert.equal(A.read().answered,1);
 // A different device's changes are pulled without destroying an unaffected revealed card.
 a.nodes.reveal.onclick();shared.set('ic-05',row('ic-05','mastered'));
 await A.load();assert.equal(A.read().revealed,true);assert.equal(A.read().current,'ic-04');assert.equal(A.read().queue.includes('ic-05'),false);assert.equal(A.read().answered,1);
 // A card already rated elsewhere drops out when focus refreshes, even if tab was open.
 shared.set('ic-04',row('ic-04','mastered'));a.events.focus();await pause();assert.equal(A.read().current,'ic-06');
 // Compare-and-swap refuses stale updates on second device, then refreshes.
 b.nodes.reveal.onclick();await B.rate('easy');await b.flush();assert.equal(shared.get('ic-02').status,'hard');assert.equal(B.read().answered,0);
 // A failed undo keeps local session and cloud row; later undo is safe.
 a.nodes.reveal.onclick();await A.rate('hard');a.failNextWrite();await A.undo();assert.equal(shared.get('ic-06').status,'hard');assert.equal(A.read().answered,2);
 // Remote change to the just rated card makes undo unavailable.
 shared.set('ic-06',row('ic-06','mastered',3));await A.undo();await a.flush();assert.equal(shared.get('ic-06').status,'mastered');assert.equal(A.read().last,undefined);
 // Poll/focus requests while a write is pending do not lose the local rating.
 a.nodes.reveal.onclick();const release=a.holdNextWrite();const write=A.rate('good');a.events.focus();assert.equal(A.read().busy,true);release();await write;await a.flush();assert.equal(A.read().answered,3);assert.equal(A.read().queue.includes('ic-07'),false);
 // Reads and writes are serialized; failed read leaves the current session intact.
 const current=A.read().current;a.failNextRead();await A.load();assert.equal(A.read().current,current);assert.equal(a.nodes.cloudStatus.dataset.state,'error');
 const releaseRead=a.holdNextRead();const reading=A.load();a.nodes.reveal.onclick();await A.rate('mastered');assert.equal(A.read().answered,3);releaseRead();await reading;
 // Existing study modes are still reachable.
 a.nodes.scope.value='all';a.nodes.scope.onchange();
 a.nodes.mode.value='quiz';a.nodes.mode.onchange();assert.equal(a.nodes.choices.children.length,4);a.nodes.choices.children[0].onclick();assert.equal(A.read().revealed,true);
 a.nodes.mode.value='type';a.nodes.mode.onchange();assert.equal(a.nodes.typed.hidden,false);
 a.nodes.mode.value='listen';a.nodes.mode.onchange();assert.match(a.nodes.front.textContent,/Posłuchaj/);
 // Session change cancels state from previous account.
 await A.session(null);assert.equal(A.read().current,undefined);assert.equal(a.nodes.app.hidden,true);assert.equal(a.nodes.undo.disabled,true);
 console.log('PASS: rating, undo, errors, cross-device polling, stale write, concurrency, modes, session reset');
}
run().catch(e=>{console.error(e);process.exitCode=1});
