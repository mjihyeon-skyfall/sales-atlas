(()=>{
'use strict';
const $=id=>document.getElementById(id), notice=msg=>$('notice').textContent=msg;
let base,key,token='',role='',generation=0,rows=[],editing=null,deadline,idle,poll,busy=false;
const node=(tag,label)=>{const el=document.createElement(tag);el.textContent=label;return el};
const control=(label,fn)=>{const b=node('button',label);b.className='button secondary';b.type='button';b.onclick=fn;return b};
function lock(msg=''){
 const previous=token;
 generation++;token='';role='';rows=[];editing=null;busy=false;
 clearTimeout(deadline);clearTimeout(idle);clearInterval(poll);
 $('room').hidden=$('manage').hidden=true;$('loginPanel').hidden=false;
 $('enter').disabled=false;$('heading').textContent='';
 for(const id of ['cardsPrivate','membersList','filterPrivate'])$(id).replaceChildren();
 for(const f of document.forms)f.reset();
 $('queryPrivate').value='';
 document.querySelectorAll('details').forEach(d=>d.open=false);
 notice(msg);
 if(previous)fetch(base+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+previous},keepalive:true,credentials:'omit',redirect:'error'}).catch(()=>{});
}
function activity(){if(token){clearTimeout(idle);idle=setTimeout(()=>lock('일정 시간 활동이 없어 로그아웃했습니다.'),900000)}}
for(const event of ['keydown','pointerdown'])document.addEventListener(event,activity);
window.addEventListener('pagehide',()=>lock());
async function api(path,method='GET',payload){
 const n=generation;
 const headers={apikey:key,'Content-Type':'application/json'};
 if(token)headers.Authorization='Bearer '+token;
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
 const gen=generation;
 try{
  const user=await api('/auth/v1/user');
  const memberships=await api('/rest/v1/atlas_members?select=user_id,role');
  const level=memberships.find(m=>m.user_id===user.id)?.role;
  if(!['admin','member'].includes(level)||role&&role!==level)return lock('접근 권한이 없습니다. 관리자에게 확인해 주세요.');
  const result=await api('/rest/v1/atlas_cards?select=id,audience,category,title,body,created_at&order=created_at.desc');
  if(gen!==generation)return;
  role=level;rows=result.filter(r=>level==='admin'||r.audience==='team');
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
  $('loginPanel').hidden=true;$('room').hidden=false;show();
 }catch{if(gen===generation)lock('권한을 확인할 수 없어 잠갔습니다. 다시 로그인해 주세요.')}
}
async function write(path,method,payload){
 if(role!=='admin'||busy)return;
 const gen=generation;busy=true;
 try{
  await api('/rest/v1/'+path,method,payload);
  generation++;
  if(path.startsWith('atlas_cards'))$('entry').reset();else $('approve').reset();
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
  token=session.access_token;activity();
  deadline=setTimeout(()=>lock('세션이 만료되었습니다.'),Math.min(session.expires_in||1800,3600)*1000);
  notice('');await loadRoom();
  if(token&&gen===generation)poll=setInterval(()=>{if(!busy&&token)loadRoom()},60000);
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
 base=c.url;key=c.key;$('intro').textContent='관리자에게 승인받은 계정으로 로그인하세요.';$('signin').hidden=false;
}).catch(()=>notice('인증 설정을 불러오지 못했습니다.'));
})();