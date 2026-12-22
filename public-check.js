'use strict';
// Only a public article and its educational summary may leave the browser.
function publicRecord(item) {
  const fields = new Set('id type category title summary action caution tags source url added published status principle example checkedAt'.split(' '));
  if (!item || !Array.isArray(item.tags) || item.tags.some(v=>typeof v!=='string') ||
      Object.entries(item).some(([k,v])=>!fields.has(k) || (k!=='tags' && v!==undefined && typeof v!=='string'))) return false;
  if (!/^(?:[KPN]\d{2,3}|\d{8}[KPN]\d{2,3}|U\d{13}-[a-z0-9]{1,6}|U-issue-\d+)$/.test(item.id)) return false;
  if(!item.title?.trim() || !item.summary?.trim() || !item.source?.trim() || item.source==='개인 기록' || !item.url) return false;
  let u, path;
  try { u = new URL(item.url); path=decodeURIComponent(u.pathname); } catch { return false; }
  if (u.protocol!=='https:' || u.username || u.password || u.port || u.hash ||
      !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname) ||
      /(^|\.)(localhost|internal|local|test|private|intranet|corp|example|notion\.so|notion\.site|sharepoint\.com|drive\.google\.com|docs\.google\.com|mail\.google\.com|slack\.com|dropbox\.com|onedrive\.live\.com|teams\.microsoft\.com|bit\.ly|t\.co|tinyurl\.com|chatgpt\.com|atlassian\.net|discord\.com|figma\.com)$/.test(u.hostname) ||
      (u.search && !/^\?(?:hl|lang)=[a-zA-Z-]{2,8}$/.test(u.search)) ||
      /[%@?#\\]|\/(invite|private|token|sharing|login|auth|secret|reset)(\/|$)/i.test(path)) return false;
  const values=Object.entries(item).filter(([k])=>k!=='id'&&k!=='url').flatMap(([,v])=>v);
  const content=values.join('\n').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g,'');
  if (/@|https?:|www\.|(?:\+82|0(?:1[016789]|2|[3-6]\d|70))[\s.-]*\d{3,4}[\s.-]*\d{4}|(?:\+?\d{1,3}[-. ])?\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}|\d{6}[\s-]?[1-8]\d{6}|(?:\d[ -]?){13,19}|\d{3}-\d{2}-\d{5}/i.test(content)) return false;
  const compact=(content+'\n'+u.hostname+path).normalize('NFKC').replace(/\s+/g,'');
  return !/(?:\bsk-[a-z0-9_-]{12,}|gh[pousr]_|github_pat_|xox[baprs]-|AKIA[A-Z0-9]{16}|BEGIN\w*PRIVATEKEY|bearer[a-z0-9._-]{8,}|eyJ[\w-]{12,}\.|(?:password|token|apikey|secret|authorization|비밀번호|인증키|접속키)[:=]|고객사|고객명|담당자명|거래처|영업메모|사내전용|내부용|대외비|비공개|기밀문서|실제계약|계좌번호|주민등록|사업자등록번호|고객리스트|confidential|internalonly|clientlist|customerlist)/i.test(compact);
}
if(typeof module!=='undefined')module.exports=publicRecord;
