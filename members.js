(()=>{
'use strict';
const $=id=>document.getElementById(id), notice=msg=>$('notice').textContent=msg;
let base,key,token='',role='',generation=0,rows=[],editing=null,deadline,idle,poll,busy=false;
const node=(tag,label)=>{const el=document.createElement(tag);el.textContent=label;return el};
const control=(label,fn)=>{const b=node('button',label);b.className='button secondary';b.type='button';b.onclick=fn;return b};
const STORE='atlas.member.session.v1',DAY=86400000;
let sid='',sessionEnd=0,accessEnd=0,companies=[],stories=[],view='brief',limit=12,loading=false;
function stored(){try{return JSON.parse(localStorage.getItem(STORE)||'null')}catch{return null}}
function saveSession(s,previous){
 if(!s.access_token||!s.refresh_token)throw Error('missing session');
 const claims=JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
 if(!claims.session_id||previous&&claims.session_id!==previous.sid)throw Error('session');
 const next={sid:claims.session_id,end:previous?.end||Math.min(Date.now(),claims.iat*1000)+DAY,expires:claims.exp*1000,access:s.access_token,refresh:s.refresh_token};
 localStorage.setItem(STORE,JSON.stringify(next));
 return next;
}
function useSession(s){
 sid=s.sid;sessionEnd=s.end;accessEnd=s.expires;token=s.access;
 clearTimeout(deadline);deadline=setTimeout(()=>lock('24시간이 지나 다시 로그인이 필요합니다.'),Math.max(0,s.end-Date.now()));
 $('sessionInfo').textContent='로그인 유지 기한 · '+new Date(s.end).toLocaleString('ko-KR')+' · 공용 기기에서는 로그아웃하세요.';
}
function clearView(){
 generation++;token='';sid='';role='';rows=[];stories=[];companies=[];editing=null;busy=false;loading=false;
 clearTimeout(deadline);clearInterval(poll);
 $('room').hidden=$('manage').hidden=true;$('loginPanel').hidden=false;
 $('enter').disabled=false;$('heading').textContent='';
 for(const id of ['cardsPrivate','membersList','filterPrivate','feed','totals','sessionInfo'])$(id).replaceChildren();
 for(const f of document.forms)f.reset();
 $('queryPrivate').value=$('lookup').value=$('kind').value='';
 document.querySelectorAll('details').forEach(d=>d.open=false);
}
function lock(msg='',forget=true){
 const previous=token;
 if(forget&&sid&&stored()?.sid===sid){
  localStorage.removeItem(STORE);
  if(previous)fetch(base+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+previous},keepalive:true,credentials:'omit',redirect:'error'}).catch(()=>{});
 }
 clearView();notice(msg);
}
async function fresh(){
 const n=generation;
 const renew=async()=>{
  const s=stored();
  if(n!==generation||!s||s.sid!==sid||s.end<=Date.now())throw Error('expired');
  if(s.expires>Date.now()+90000){useSession(s);return}
  const t=await api('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:s.refresh});
  if(n!==generation||stored()?.sid!==s.sid||Date.now()>=s.end)throw Error('expired');
  useSession(saveSession(t,s));
 };
 if(navigator.locks)await navigator.locks.request(STORE,renew);else await renew();
}
function start(){
 clearInterval(poll);
 poll=setInterval(()=>{if(!busy&&token&&!document.hidden)loadRoom()},60000);
}
async function resume(){
 if(!key)return;
 const s=stored();if(!s)return;
 useSession(s);if(s.end<=Date.now())return lock('로그인 유지 시간이 지났습니다.');
 $('enter').disabled=true;notice('접근 권한을 확인하고 있습니다.');
 await loadRoom();if(role){notice('');start()}
}
window.addEventListener('storage',e=>{if((e.key===STORE||e.key===null)&&sid&&stored()?.sid!==sid)lock('다른 창에서 계정 상태가 변경되었습니다.',false)});
window.addEventListener('pagehide',()=>clearView());
window.addEventListener('pageshow',e=>{if(e.persisted)resume()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&token){if(Date.now()>=sessionEnd)return lock('로그인 유지 시간이 지났습니다.');if(!busy)loadRoom()}});
const norm=x=>String(x||'').normalize('NFKC').toLowerCase().replace(/[\s.#㈜_-]/g,'').replace(/주식회사/g,'');
const link=(label,url)=>{
 try{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)throw Error();
 const a=node('a',label+' ↗');a.className='button secondary';a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';return a}catch{return node('small','링크 확인 필요')}
};
function feed(){
 if(!role)return;
 const dir=view==='directory',q=norm($('lookup').value),kind=$('kind').value,grid=$('feed');
 $('intelligence').hidden=view==='notes';$('noteList').hidden=view!=='notes';$('kind').hidden=dir;
 for(const [id,v] of [['newsTab','brief'],['directoryTab','directory'],['notesTab','notes']]){
  $(id).className='button '+(view===v?'primary':'secondary');$(id).setAttribute('aria-pressed',String(view===v));
 }
 const firms=new Map(companies.map(c=>[c.id,c])),name=c=>[c.name,...c.aliases].join(' ');
 const selected=location.hash.slice(1);
 const found=dir?companies.filter(c=>norm(name(c)).includes(q)):stories.filter(r=>{
  const c=firms.get(r.company_id);
  return c&&(!kind||r.kind===kind)&&norm([name(c),r.title,r.summary,r.impact,r.action,r.source].join(' ')).includes(q)
 });
 const target=found.findIndex(r=>r.id===selected);
 if(target>0&&!dir)found.unshift(found.splice(target,1)[0]);
 grid.replaceChildren();
 $('totals').textContent='모니터링 '+companies.filter(c=>c.tracking).length+'곳 · '+(dir?'기업 '+found.length+'곳':'소식 '+found.length+'건 · 발행일순');
 for(const r of found.slice(0,limit)){
  const a=node('article',''),actions=node('div','');actions.className='row';
  if(dir){
   const count=stories.filter(x=>x.company_id===r.id).length;
   a.append(node('small',(r.tracking?'확인 중':'일시 중지')+' · 자료 '+count+'건'),node('h3',r.name),node('p',r.aliases.join(' · ')));
   actions.append(link('기업 출처',r.url),control('소식 보기',()=>tab('brief',r.name)));
   if(role==='admin')actions.append(control(r.tracking?'추적 중지':'추적 재개',()=>write('atlas_companies?id=eq.'+r.id,'PATCH',{tracking:!r.tracking})));
  }else{
   a.id=r.id;
   const c=firms.get(r.company_id),tag=node('div','#'+c.name+' · '+r.kind);tag.className='tag';
   const src=node('p',r.source+' · '+r.published);src.className='source';
   a.append(tag,node('h3',r.title),src);
   for(const [key,label] of [['summary','핵심'],['impact','의미'],['action','제안'],['caution','주의']]){
    const p=node('p','');p.append(node('b',label),r[key]);a.append(p)
   }
   actions.append(link('원문',r.url),control('팀 링크 복사',async()=>{
    const url=new URL(location.pathname,location.origin);url.hash=r.id;
    try{await navigator.clipboard.writeText(url.href);notice('승인된 계정에서 열리는 링크를 복사했습니다.')}catch{notice(url.href)}
   }));
   if(role==='admin')actions.append(control('삭제',()=>{if(confirm('팀 동향 카드를 삭제할까요?'))write('atlas_updates?id=eq.'+r.id,'DELETE')}));
  }
  a.append(actions);grid.append(a);
 }
 if(!found.length)grid.append(node('p','조건에 맞는 자료가 없습니다. 기업 목록에서 추적 상태를 확인하세요.'));
 $('more').hidden=found.length<=limit;
}
function tab(v,term=''){
 view=v;limit=12;$('lookup').value=term;$('kind').value='';
 history.replaceState(null,'','#'+v);feed();
}
$('newsTab').onclick=()=>tab('brief');$('directoryTab').onclick=()=>tab('directory');$('notesTab').onclick=()=>tab('notes');
$('lookup').oninput=$('kind').onchange=()=>{limit=12;feed()};
$('more').onclick=()=>{limit+=12;feed()};
$('addFirm').onsubmit=e=>{
 e.preventDefault();
 const name=$('firmName').value.trim(),aliases=$('aliases').value.split(',').map(x=>x.trim()).filter(Boolean),url=$('official').value.trim();
 if(!name||!/^https:\/\//i.test(url)||new URL(url).username||new URL(url).password)return notice('공식 기업명과 공개 HTTPS 주소를 입력하세요.');
 if(companies.some(c=>[c.name,...c.aliases].some(x=>norm(x)===norm(name))))return notice('이미 등록된 기업명 또는 서비스명입니다.');
 if(confirm('공식 법인과 서비스의 연결을 확인했나요? 등록하면 팀원이 열람하고 자동 수집 대상이 됩니다.'))write('atlas_companies','POST',{name,aliases,url});
};
async function list(table,order){
 const all=[];
 for(let offset=0;;offset+=500){
  const page=await api('/rest/v1/'+table+'?select=*&order='+order+'&limit=500&offset='+offset);
  all.push(...page);if(page.length<500)return all;
 }
}
async function api(path,method='GET',payload){
 const n=generation;
 const headers={apikey:key,'Content-Type':'application/json'};
 if(!path.startsWith("/auth/v1/token?")){if(!token||Date.now()>=sessionEnd||stored()?.sid!==sid)throw Error("expired");if(Date.now()+60000>=accessEnd)await fresh();}
 if(token&&!path.startsWith("/auth/v1/token?"))headers.Authorization='Bearer '+token;
 const res=await fetch(base+path,{method,headers,body:JSON.stringify(payload),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)});
 const body=await res.text();
 if(n!==generation)throw Error('stale');
 if(!res.ok)throw Error('request');
 return body?JSON.parse(body):null;
}
function show(){
 const q=$('queryPrivate').value.trim().toLowerCase(),cat=$('filterPrivate').value,grid=$('cardsPrivate');
 grid.replaceChildren();
 for(const r of rows){
  if((cat&&r.category!==cat)||![r.title,r.body,r.category].join(' ').toLowerCase().includes(q))continue;
  const a=node('article','');
  a.append(node('small',(r.audience==='team'?'팀 공유':'관리자 전용')+' · '+r.category+' · '+r.created_at.slice(0,10)),node('h3',r.title),node('p',r.body));
  if(role==='admin'){
   const actions=node('div','');actions.className='row';
   actions.append(control('수정',()=>{
    editing=r.id;$('editor').open=true;$('audience').value=r.audience;$('subject').value=r.title;
    $('categoryPrivate').value=r.category;$('bodyPrivate').value=r.body;$('save').textContent='수정 저장';$('subject').focus();
   }),control('삭제',()=>{if(confirm('이 카드를 삭제할까요?'))write('atlas_cards?id=eq.'+r.id,'DELETE')}));
   a.append(actions);
  }
  grid.append(a);
 }
 if(!grid.childElementCount)grid.append(node('p','표시할 자료가 없습니다.'));
}
async function loadRoom(){
 if(loading||!token)return;loading=true;
 const gen=generation;
 try{
  await fresh();const user=await api('/auth/v1/user');
  const memberships=await api('/rest/v1/atlas_members?select=user_id,role');
  const level=memberships.find(m=>m.user_id===user.id)?.role;
  if(!['admin','member'].includes(level)||role&&role!==level)return lock('접근 권한이 없습니다. 관리자에게 확인해 주세요.');
  const [result,cs,ns]=await Promise.all([list('atlas_cards','created_at.desc,id'),list('atlas_companies','name,id'),list('atlas_updates','published.desc,id')]);
  if(gen!==generation)return;
  companies=cs;stories=ns;role=level;rows=result.filter(r=>level==='admin'||r.audience==='team');
  $('manage').hidden=level!=='admin';$('membersList').replaceChildren();
  if(level==='admin')for(const m of memberships.filter(m=>m.role==='member')){
   const line=node('div',m.user_id);line.className='row';
   line.append(control('권한 회수',()=>{if(confirm('이 계정의 열람 권한을 회수할까요?'))write('atlas_members?user_id=eq.'+m.user_id,'DELETE')}));
   $('membersList').append(line);
  }
  const filter=$('filterPrivate'),last=filter.value;
  filter.replaceChildren(new Option('전체 카테고리',''));
  for(const c of new Set(rows.map(r=>r.category)))filter.add(new Option(c,c));
  filter.value=rows.some(r=>r.category===last)?last:'';
  $('heading').textContent=level==='admin'?'관리자 아카이브':'팀 아카이브';
  $('loginPanel').hidden=true;$('room').hidden=false;show();feed();
 }catch{if(gen===generation)lock('권한을 확인할 수 없어 잠갔습니다. 새로고침하거나 로그인하세요.',false)}finally{if(gen===generation)loading=false}
}
async function write(path,method,payload){
 if(role!=='admin'||busy)return;
 generation++;loading=false;
 const gen=generation;busy=true;
 try{
  await api('/rest/v1/'+path,method,payload);
  generation++;
  if(path.startsWith('atlas_cards'))$('entry').reset();else if(path==='atlas_companies'){$('addFirm').reset();tab('directory')}else $('approve').reset();
  notice('변경사항을 저장했습니다.');await loadRoom();
 }catch{if(gen===generation)notice('저장하지 못했습니다. 입력값과 권한을 확인해 주세요.')}
 finally{busy=false}
}
$('signin').onsubmit=async e=>{
 e.preventDefault();if(!key||token)return;
 const gen=++generation;$('enter').disabled=true;notice('권한을 확인하고 있습니다.');
 const email=$('mail').value.trim(),password=$('pass').value;$('pass').value='';
 try{
  const session=await api('/auth/v1/token?grant_type=password','POST',{email,password});
  if(!session.access_token)throw Error();
  useSession(saveSession(session));
  notice('');await loadRoom();
  if(token&&gen===generation)start();
 }catch{if(gen===generation)lock('로그인할 수 없습니다. 계정과 비밀번호를 확인해 주세요.')}
};
$('entry').onreset=()=>{editing=null;$('editor').open=false;$('save').textContent='저장'};
$('entry').onsubmit=e=>{
 e.preventDefault();
 if($('audience').value==='team'&&!confirm('이 내용을 승인된 모든 팀원에게 공개할까요?'))return;
 write('atlas_cards'+(editing?'?id=eq.'+editing:''),editing?'PATCH':'POST',{audience:$('audience').value,category:$('categoryPrivate').value.trim(),title:$('subject').value.trim(),body:$('bodyPrivate').value.trim()});
};
$('approve').onsubmit=e=>{
 e.preventDefault();const id=$('uid').value.trim();
 if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))return notice('사용자 UUID를 확인해 주세요.');
 if(confirm(id+' 계정에 팀 자료 열람을 허용할까요?'))write('rpc/atlas_approve','POST',{member_id:id});
};
$('change').onsubmit=async e=>{
 e.preventDefault();if(!token)return;
 try{await api('/auth/v1/user','PUT',{password:$('newPass').value});lock('비밀번호가 변경되었습니다. 다시 로그인해 주세요.')}
 catch{$('change').reset();notice('비밀번호 변경에 실패했습니다.')}
};
$('refresh').onclick=()=>{if(!busy&&token)loadRoom()};
$('exit').onclick=()=>lock('로그아웃했습니다.');
$('filterPrivate').onchange=$('queryPrivate').oninput=show;
if(window.self!==window.top)return;
fetch('./auth-config.json',{cache:'no-store',redirect:'error'}).then(r=>r.json()).then(c=>{
 if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(c.url)||!/^sb_publishable_[A-Za-z0-9_-]{15,}$/.test(c.key))return;
 base=c.url;key=c.key;$('intro').textContent='관리자에게 승인받은 계정으로 로그인하세요.';$('signin').hidden=false;view=['#directory','#notes'].includes(location.hash)?location.hash.slice(1):'brief';resume();
}).catch(()=>notice('인증 설정을 불러오지 못했습니다.'));
})();