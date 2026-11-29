import JSONBig from 'json-bigint';

const json = JSONBig({storeAsString:true,protoAction:'error',constructorAction:'error'});
export class Failure extends Error {
  constructor(code) { super(code); this.code=code; }
}
export function identifier(value) {
  if(typeof value==='number' && !Number.isSafeInteger(value)) throw new Failure('response');
  const text=String(value);
  if(!/^[1-9][0-9]{0,18}$/.test(text) || BigInt(text)>9223372036854775807n) throw new Failure('response');
  return text;
}
const zone=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'});
export const dayOf=ms=>zone.format(new Date(ms));
export function dayRange(day) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Failure('input');
  const utc=Date.parse(day+'T00:00:00Z');
  if(!Number.isFinite(utc)||new Date(utc).toISOString().slice(0,10)!==day) throw new Failure('input');
  const formatter=new Intl.DateTimeFormat('en-US',{timeZone:'Europe/Berlin',timeZoneName:'longOffset'});
  const offset=ms=>formatter.formatToParts(new Date(ms)).find(p=>p.type==='timeZoneName').value.slice(3);
  const midnight=ms=>{
    const match=/^([+-])(\d{2}):(\d{2})$/.exec(offset(ms));
    return ms-(match[1]==='-'?-1:1)*(Number(match[2])*60+Number(match[3]))*60000;
  };
  return {start:midnight(utc)/1000,end:midnight(utc+86400000)/1000-1,offset:offset(utc+43200000)};
}
export function course(raw) {
  const id=identifier(raw.id);
  if(!Number.isSafeInteger(raw.studioId)||raw.studioId<=0 || !Number.isSafeInteger(raw.start_at)
    || !Number.isSafeInteger(raw.start_at*1000) || Math.abs(raw.start_at*1000)>8640000000000000
    || typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>120) throw new Failure('response');
  return {...raw,id,startsAt:raw.start_at*1000};
}
export function joinPath(c) {
  const path='/widgets/v1/classes/occurences/'+identifier(c.id);
  const links=Array.isArray(c.links)?c.links.filter(l=>l.rel==='joinWidgetOccurence'):[];
  if(links.length!==1||links[0].method!=='POST'||links[0].uri!==path) throw new Failure('course');
  return path;
}
export function offered(c,studio,day,now=Date.now()) {
  try { joinPath(c); } catch { return false; }
  return c.studioId===studio && dayOf(c.startsAt)===day && c.startsAt>now
    && c.canceled_at===null && c.private===false && c.is_livestream===false
    && c.enableJoin===true && c.join_open_prior_start_seconds===86400;
}
export function bookable(c,now) {
  if(!offered(c,c.studioId,dayOf(c.startsAt),now)||c.startsAt-86400000>now||c.joined!==false) throw new Failure('course');
  for(const [count,maximum] of [['attendees_count','max_participants'],['joins_today','max_joins_per_day'],['joins_weekly','max_joins_per_week']]) {
    if(c[maximum]!=null && (!Number.isSafeInteger(c[maximum])||c[maximum]<0)) throw new Failure('course');
    if(c[count]!=null && (!Number.isSafeInteger(c[count])||c[count]<0||c[maximum]!=null&&c[count]>=c[maximum])) throw new Failure('course');
  }
}
export class Provider {
  // Calling a stored native fetch as this.send() gives it the wrong receiver in Workers.
  constructor(send=(...args)=>fetch(...args)) { this.send=send; this.token=null; }
  async call(method,path,params={},form) {
    if(!path.startsWith('/')||path.startsWith('//')||/[\\?#]/.test(path)) throw new Failure('course');
    const url=new URL('https://widget.actinate.com'+path);
    for(const [k,v] of Object.entries({...params,tenant:'venicebeach'})) url.searchParams.append(k,String(v));
    const headers={'Accept':'application/json'};
    if(this.token) headers.Authorization='Bearer '+this.token;
    if(method==='POST') headers['Content-Type']='application/x-www-form-urlencoded';
    let reply;
    // Workers supports manual/follow, but rejects redirect:'error' before sending anything.
    // Keep redirects manual and reject their response instead of forwarding credentials.
    try { reply=await this.send(url,{method,headers,redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(8000),...(method==='POST'?{body:new URLSearchParams(form??{}).toString()}:{})}); }
    catch { throw new Failure('network'); }
    if(reply.status>=300&&reply.status<400) throw new Failure('response');
    if(reply.status===401||reply.status===403||([400,422].includes(reply.status)&&path.startsWith('/oauth/'))) throw new Failure('account');
    if(!reply.ok) throw new Failure(reply.status===429||reply.status>=500?'network':'response');
    if(reply.status===204) return {};
    // Bound response size while streaming; never include provider bodies in errors or logs.
    const reader=reply.body?.getReader(); if(!reader) throw new Failure('response');
    const chunks=[]; let size=0;
    try {
      while(true) { const {done,value}=await reader.read(); if(done) break; size+=value.length;
        if(size>2097152) { await reader.cancel(); throw new Failure('response'); } chunks.push(value); }
    } catch(error) { if(error instanceof Failure) throw error; throw new Failure('network'); }
    const bytes=new Uint8Array(size);let at=0;for(const x of chunks){bytes.set(x,at);at+=x.length;}
    try { return json.parse(new TextDecoder().decode(bytes)); } catch { throw new Failure('response'); }
  }
  async login(account) {
    this.token=null;
    const r=await this.call('POST','/oauth/v6/oauth/token',{}, {username:account.email,password:account.password,grant_type:'password',app_version:'widget',os:'Web',os_version:'Kursfenster'});
    if(typeof r.access_token!=='string'||!r.access_token) throw new Failure('account');
    this.token=r.access_token;
    const me=await this.call('GET','/widgets/v1/users/me');
    if(me.user?.accessTypeSettings?.attendStudioClasses!==true) throw new Failure('account');
  }
  async studios() {
    const r=await this.call('GET','/widgets/v1/classes/tenantInfo',{key:'dQwvUoeuoACEFD2B',...filters});
    if(r.tenant!=='venicebeach'||!Array.isArray(r.studios?.data)) throw new Failure('response');
    return r.studios.data.filter(s=>s.enableCourses===true&&s.enableCourseJoin===true&&Number.isSafeInteger(s.id)&&s.id>0&&typeof s.name==='string')
      .map(s=>({id:s.id,name:s.name})).sort((a,b)=>a.name.localeCompare(b.name,'de'));
  }
  async courses(day,studio) {
    if(!Number.isSafeInteger(studio)||studio<=0) throw new Failure('input');
    const range=dayRange(day);
    const r=await this.call('GET','/widgets/v1/classes/occurences',{startAt:range.start,endAt:range.end,'studioIds[]':studio,timzoneForDayBuckets:range.offset,...filters});
    if(!Array.isArray(r.days?.data)) throw new Failure('response');
    const list=[];
    for(const d of r.days.data) {
      if(!Array.isArray(d.occurences)) throw new Failure('response');
      for(const item of d.occurences) { try { list.push(course(item)); } catch { /* Unidentifiable rows cannot be selected or booked. */ } }
    }
    return list;
  }
  async join(c) { await this.call('POST',joinPath(c)); }
}
const filters={courseCategoryFilterEnabled:0,courseTrainingGoalFilterEnabled:0,tenantLevelFilterEnabled:0,courseFilterEnabled:0};
