import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
const db=createClient('https://wxzjmzptaxahgqfcgrsq.supabase.co','sb_publishable_Sl3a0A9LB9e0d3jebgdi_Q_fGZhHtMI');
const $=id=>document.getElementById(id);let user=null,progress=new Map(),current=null,busy=false,syncing=false,refreshPending=false,epoch=0,queue=[],total=0,score=0,answered=0,revealed=false,ready=false;
let seen=new Set(),last=null,lastSave=0;
const SYNC_MS=30000;
const msg=t=>$('message').textContent=t;
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function speak(t,lang=$('accent').value){if(!window.speechSynthesis){msg('Brak syntezy mowy.');return}speechSynthesis.cancel();let u=new SpeechSynthesisUtterance(t);u.lang=lang;u.rate=Number($('rate').value);let v=speechSynthesis.getVoices().find(v=>v.lang.replace('_','-').toLowerCase()===lang.toLowerCase());if(v)u.voice=v;$('audioStatus').textContent=v?'Głos: '+v.name:'Brak dokładnego głosu; użyto ustawień przeglądarki.';u.onerror=e=>{if(!['interrupted','canceled'].includes(e.error))$('audioStatus').textContent='Błąd wymowy: '+e.error};speechSynthesis.speak(u)}
function pool(){return cards.filter(c=>{let p=progress.get(c.id);switch($('scope').value){case 'all':return true;case 'hard':return ['hard','again'].includes(p?.status);case 'new':return !p;case 'mastered':return p?.status==='mastered';default:return !p||(p.status!=='mastered'&&Date.parse(p.due_at)<=Date.now())}})}
function stats(){let n=cards.filter(c=>progress.get(c.id)?.status==='mastered').length;$('stats').textContent='Opanowane: '+n+'/'+cards.length+' · Trudne: '+cards.filter(c=>['hard','again'].includes(progress.get(c.id)?.status)).length+' · Nowe: '+cards.filter(c=>!progress.has(c.id)).length;$('bar').max=Math.max(total,1);$('bar').value=answered;$('sessionScore').textContent=answered+'/'+total+' · poprawne: '+score}
function start(random=false){if(!ready||busy)return;queue=random?shuffle(pool()):pool();seen.clear();last=null;total=queue.length;answered=score=0;render();controls()}
function reconcile(){
  const allowed=new Map(pool().filter(c=>!seen.has(c.id)).map(c=>[c.id,c]));
  queue=queue.filter(c=>allowed.delete(c.id));
  queue.push(...allowed.values());
  total=answered+queue.length;
  if((queue[0]?.id||null)!==(current?.id||null))render();else stats();
  controls();
}
function render(){if(window.speechSynthesis)speechSynthesis.cancel();current=queue[0]||null;revealed=false;correct=null;stats();$('back').hidden=true;$('choices').replaceChildren();$('feedback').textContent='';let mode=$('mode').value,rev=mode!=='listen'&&$('direction').selectedIndex===1;$('front').textContent=current?(mode==='listen'?'Posłuchaj i rozpoznaj słowo':rev?current.pl:current.en):'Koniec sesji — wybierz zakres lub rozpocznij od nowa';$('listen').hidden=!current||rev;$('listenUS').hidden=!current||rev;$('reveal').hidden=!current||mode==='quiz'||mode==='type';$('typed').hidden=!current||mode!=='type';$('typedAnswer').value='';$('ipaFront').textContent=current&&!rev&&mode!=='listen'?'IPA (UK): /'+current.ipa+'/':'';if(!current)return;if(mode==='quiz'){let answer=rev?'en':'pl';for(let c of shuffle([current,...shuffle(cards.filter(c=>c.id!==current.id&&c[answer]!==current[answer])).slice(0,3)])){let b=document.createElement('button');b.textContent=c[answer];b.onclick=()=>check(c.id===current.id);$('choices').append(b)}}if($('auto').checked&&!rev)speak(current.en)}
function reveal(){if(!current||revealed)return;revealed=true;let rev=$('mode').value!=='listen'&&$('direction').selectedIndex===1;$('front').textContent=rev?current.pl:current.en;$('translation').textContent=rev?current.en:current.pl;$('ipa').textContent='IPA (UK): /'+current.ipa+'/';$('definition').textContent=current.definition;$('example').textContent=current.example;$('back').hidden=false;$('reveal').hidden=true;$('listen').hidden=false;$('listenUS').hidden=false;$('typed').hidden=true;for(let b of $('choices').children)b.disabled=true;if(rev&&$('auto').checked)speak(current.en)}
let correct=null;function check(ok){if(revealed||!current)return;correct=ok;reveal();$('feedback').textContent=ok?'Poprawnie!':'Niepoprawnie — sprawdź odpowiedź.'}
function cloud(state,label){$('cloudStatus').dataset.state=state;$('cloudStatus').textContent=label}
function showSave(){$('lastSave').textContent='Ostatni zapis: '+(lastSave?new Date(lastSave).toLocaleString('pl-PL'):'—')}
function controls(){
  for(const id of ['scope','mode','direction','shuffle','hard'])$(id).disabled=busy||!ready;
  $('logout').disabled=busy;$('reload').disabled=busy||syncing;
  $('undo').disabled=!last||busy||syncing||!ready;
  for(const b of $('ratings').querySelectorAll('button'))b.disabled=busy||syncing||!ready;
}
function latest(rows){return Math.max(0,...rows.map(p=>Date.parse(p.updated_at)||0))}
function timestamp(previous){return new Date(Math.max(Date.now(),(Date.parse(previous?.updated_at)||0)+1)).toISOString()}
function sameVersion(a,b){return !!a&&!!b&&a.updated_at===b.updated_at&&a.status===b.status&&a.repetitions===b.repetitions&&a.due_at===b.due_at}
function owned(row){return row?.user_id===user?.id}
function flush(){if(refreshPending&&user&&!busy&&!syncing){refreshPending=false;setTimeout(()=>load(),0)}}
async function load(manual=false){
  if(!user)return false;
  if(busy||syncing){refreshPending=true;return false}
  const generation=epoch,id=user.id;
  syncing=true;controls();cloud('waiting','Pobieranie postępów…');
  try{
    const {data,error}=await db.from('em_progress').select('*').eq('user_id',id);
    if(epoch!==generation)return false;
    if(error)throw error;
    const rows=data.filter(p=>p.user_id===id);
    progress=new Map(rows.map(p=>[p.card_id,p]));
    lastSave=Math.max(lastSave,latest(rows));showSave();
    if(last&&!sameVersion(progress.get(last.card.id),last.saved))last=null;
    $('app').hidden=false;
    if(!ready){ready=true;start();msg('Postępy pobrane z chmury.')}
    else {reconcile();if(manual)msg('Postępy odświeżone.')}
    cloud('ok','Zsynchronizowano z chmurą');
    return true;
  }catch(err){
    if(epoch===generation){
      cloud('error','Nie udało się pobrać postępów');
      if(!ready){$('app').hidden=false;$('front').textContent='Nie można pobrać postępów. Spróbuj ponownie.';msg('Błąd połączenia: '+err.message)}
      else if(manual)msg('Nie udało się odświeżyć: '+err.message);
    }
    return false;
  }finally{if(epoch===generation){syncing=false;controls();flush()}}
}
async function session(s){
  const next=s?.user||null;if(next?.id===user?.id&&user)return;
  ++epoch;user=next;progress.clear();ready=false;busy=false;syncing=false;refreshPending=false;queue=[];seen.clear();current=null;last=null;lastSave=0;total=score=answered=0;
  $('auth').hidden=!!user;$('app').hidden=true;render();showSave();controls();
  if(user)await load();else msg('Zaloguj się, aby kontynuować.');
}
$('auth').onsubmit=async e=>{e.preventDefault();let {data,error}=await db.auth.signInWithPassword({email:$('email').value,password:$('password').value});if(error)msg(error.message);else await session(data.session)};
$('signup').onclick=async()=>{if(!$('auth').reportValidity())return;let {data,error}=await db.auth.signUp({email:$('email').value,password:$('password').value,options:{emailRedirectTo:location.origin+location.pathname}});if(error)msg(error.message);else if(data.session)await session(data.session);else msg('Sprawdź pocztę i potwierdź konto.');};
$('logout').onclick=async()=>{let {error}=await db.auth.signOut();if(error)msg(error.message);else await session(null)};$('reload').onclick=()=>load(true);$('scope').onchange=()=>start();$('direction').onchange=()=>start();$('mode').onchange=()=>start();$('shuffle').onclick=()=>start(true);$('hard').onclick=()=>{if(busy||!ready)return;$('scope').value='hard';start(true)};$('listen').onclick=()=>current&&speak(current.en);$('listenUS').onclick=()=>current&&speak(current.en,'en-US');$('sentence').onclick=()=>current&&speak(current.example);$('reveal').onclick=reveal;$('typed').onsubmit=e=>{e.preventDefault();if(!current)return;let norm=s=>s.trim().toLocaleLowerCase().replace(/\s+/g,' ');check(norm($('typedAnswer').value)===norm($('direction').selectedIndex?current.en:current.pl))};$('auto').onchange=()=>{if(!$('auto').checked)window.speechSynthesis?.cancel();else if(current&&(!$('direction').selectedIndex||revealed||$('mode').value==='listen'))speak(current.en)};$('theme').onclick=()=>{document.documentElement.classList.toggle('dark');localStorage.setItem('em-theme',document.documentElement.classList.contains('dark')?'dark':'light')};if(localStorage.getItem('em-theme')==='dark')document.documentElement.classList.add('dark');
// A compare-and-swap prevents a stale tab from overwriting more recent work.
class Conflict extends Error{}
async function savedRow(query){
  const {data,error}=await query.select('*');
  if(error){if(error.code==='23505')throw new Conflict();throw error}
  if(!data||data.length!==1)throw new Conflict();
  return data[0];
}
function versioned(query,row){
  return query.eq('user_id',row.user_id).eq('card_id',row.card_id).eq('updated_at',row.updated_at);
}
function beginWrite(label){busy=true;controls();cloud('waiting',label)}
function finishWrite(generation){if(epoch===generation){busy=false;controls();flush()}}
function successfulWrite(row){
  lastSave=Math.max(lastSave,Date.parse(row?.updated_at)||Date.now());showSave();
  cloud('ok','Zapisano w chmurze');
}
function failedWrite(err,action){
  if(err instanceof Conflict){last=null;refreshPending=true;cloud('waiting','Zmiana na innym urządzeniu');msg('Postęp zmienił się na innym urządzeniu. Pobieram aktualny stan — nie nadpisano nowszej oceny.')}
  else{cloud('error','Nie potwierdzono zapisu');msg('Nie udało się '+action+': '+(err.message||'błąd połączenia')+'. Spróbuj ponownie.')}
}
$('ratings').onclick=async e=>{
  const status=e.target.dataset.rating;
  if(!['again','hard','good','easy','mastered'].includes(status)||!current||!user||busy||syncing||!ready||!revealed)return;
  const generation=epoch,c=current,id=user.id,old=progress.get(c.id),n=(old?.repetitions||0)+1;
  const days={again:1/1440,hard:1,good:Math.min(30,3*2**Math.min(n-1,4)),easy:Math.min(90,7*2**Math.min(n-1,4))};
  const row={user_id:id,card_id:c.id,status,repetitions:n,due_at:status==='mastered'?null:new Date(Date.now()+days[status]*864e5).toISOString(),updated_at:timestamp(old)};
  const point=Number(correct??!['again','hard'].includes(status));
  beginWrite('Zapisywanie oceny…');msg('Zapisywanie w chmurze…');
  try{
    const table=db.from('em_progress');
    const saved=await savedRow(old?versioned(table.update(row),old):table.insert(row));
    if(epoch!==generation)return;
    if(!owned(saved))throw new Error('Błąd potwierdzenia zapisu');
    last={card:c,previous:old||null,saved,point};
    progress.set(c.id,saved);seen.add(c.id);queue.shift();answered++;score+=point;
    reconcile();successfulWrite(saved);msg('Ocena zapisana automatycznie.');
  }catch(err){if(epoch===generation)failedWrite(err,'zapisać oceny')}
  finally{finishWrite(generation)}
};
$('undo').onclick=async()=>{
  if(!last||!user||busy||syncing||!ready)return;
  const generation=epoch,entry=last;
  beginWrite('Cofanie oceny…');
  try{
    const table=db.from('em_progress');
    const restored=entry.previous?{...entry.previous,updated_at:timestamp(entry.saved)}:null;
    const result=await savedRow(versioned(restored?table.update(restored):table.delete(),entry.saved));
    if(epoch!==generation)return;
    if(!owned(result))throw new Error('Błąd potwierdzenia zapisu');
    if(restored)progress.set(entry.card.id,result);else progress.delete(entry.card.id);
    last=null;seen.delete(entry.card.id);answered--;score-=entry.point;
    queue=[entry.card,...queue.filter(c=>c.id!==entry.card.id)];
    current=null;reconcile();
    successfulWrite(restored?result:null);msg('Cofnięto ocenę i zapisano zmianę w chmurze.');
  }catch(err){if(epoch===generation)failedWrite(err,'cofnąć oceny')}
  finally{finishWrite(generation)}
};
function refreshVisible(){if(user&&!document.hidden)load()}
window.addEventListener('focus',refreshVisible);
window.addEventListener('pageshow',refreshVisible);
document.addEventListener('visibilitychange',refreshVisible);
window.addEventListener('online',refreshVisible);
window.addEventListener('offline',()=>{if(user)cloud('error','Brak połączenia — zapis wymaga internetu')});
setInterval(refreshVisible,SYNC_MS);
db.auth.onAuthStateChange((_event,s)=>{setTimeout(()=>session(s),0)});let {data,error}=await db.auth.getSession();if(error)msg(error.message);else await session(data.session);

