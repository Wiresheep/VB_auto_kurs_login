import {passwordProof,canonicalEmail} from './auth.js';
const $=s=>document.querySelector(s);
const state={data:null,studios:[],courses:[],pending:null,epoch:0,auth:null,mode:'login',token:null};
const format=ms=>new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',weekday:'short',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(ms));
const day=ms=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
function element(tag,text,className){const el=document.createElement(tag);if(text!=null)el.textContent=text;if(className)el.className=className;return el;}
function notice(text,error=false){$('#notice').textContent=text;$('#notice').className=error?'error':'';$('#notice').hidden=!text;}
function clearClient(){
  state.epoch++;state.data=null;state.studios=[];state.courses=[];state.pending=null;
  for(const d of document.querySelectorAll('dialog'))d.close();
  for(const input of document.querySelectorAll('input[type=password]'))input.value='';
  for(const id of ['plans','courses','users','studio'])$('#'+id).replaceChildren();
  $('#email').value='';$('#auth-email').value='';$('#signed-in').textContent='';$('#share-value').value='';$('#share-link').hidden=true;
  $('#courses').append(element('p','Wähle dein Studio und den gewünschten Tag.','empty'));const loading=element('option','Studios werden geladen …');loading.value='';$('#studio').append(loading);
  $('#course-count').textContent='';$('#dashboard').hidden=true;$('#login').hidden=false;$('#settings').hidden=true;
}
async function api(path,method='GET',body){
  const epoch=state.epoch;
  let r;try{r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json','X-Kursfenster':'1'},...(body?{body:JSON.stringify(body)}:{})});}catch{if(epoch!==state.epoch)throw new DOMException('Veraltete Anfrage','AbortError');throw new Error('Keine Verbindung. Neue Pläne wurden nicht gespeichert. Bereits gespeicherte Pläne laufen auf Cloudflare weiter.');}
  const data=await r.json();
  if(epoch!==state.epoch)throw new DOMException('Veraltete Anfrage','AbortError');
  if(r.status===401&&state.data)clearClient();
  if(!r.ok)throw new Error(data.error||'Die Anfrage konnte nicht abgeschlossen werden.');return data;
}
async function authConfig(){state.auth=await api('auth/config');$('#auth-claim').hidden=state.auth.ownerClaimed;$('#auth-legacy').hidden=state.auth.ownerClaimed;$('#auth-register').hidden=!state.auth.registrationOpen;}
function authMode(mode){
  state.epoch++;state.mode=mode;$('#dashboard').hidden=true;$('#login').hidden=false;$('#settings').hidden=true;
  const creating=['claim','register','reset'].includes(mode),legacy=mode==='legacy';
  $('#auth-title').textContent={login:'Bei Kursfenster anmelden',claim:'Deinen bisherigen Zugang übernehmen',register:'Dein Konto erstellen',reset:'Neues Passwort festlegen',legacy:'Bisherigen Zugang öffnen'}[mode];
  $('#auth-copy').textContent={login:'Dein persönlicher Zugang. VeniceBeach verbindest du anschließend separat.',claim:'Deine bisherigen Pläne und dein VeniceBeach-Zugang bleiben erhalten. Den bisherigen Zugangscode gibst du nur hier ein und behältst ihn für dich.',register:'Deine Kurse und dein VeniceBeach-Zugang gehören zu deinem persönlichen Konto.',reset:'Gib deine Kursfenster-E-Mail und ein neues Passwort ein. Andere Geräte werden abgemeldet.',legacy:'Du kannst deine bisherigen Kurse weiterhin sehen und anschließend ein persönliches Konto einrichten.'}[mode];
  $('#auth-email-label').hidden=legacy;$('#auth-email').required=!legacy;
  $('#auth-password-label').hidden=legacy;$('#auth-password').required=!legacy;$('#auth-password').minLength=creating?15:1;$('#auth-password').autocomplete=creating?'new-password':'current-password';$('#auth-password').value='';
  $('#auth-password-text').textContent=creating?'Neues Kursfenster-Passwort (mindestens 15 Zeichen)':'Kursfenster-Passwort';
  $('#auth-repeat-label').hidden=!creating;$('#auth-repeat').required=creating;$('#auth-repeat').value='';
  $('#owner-code-label').hidden=!['claim','legacy'].includes(mode);$('#owner-code').required=['claim','legacy'].includes(mode);$('#owner-code').value='';
  $('#auth-submit').textContent={login:'Kursfenster öffnen',claim:'Persönliches Konto einrichten',register:'Konto erstellen',reset:'Neues Passwort speichern',legacy:'Kursfenster öffnen'}[mode];
  $('#auth-back').hidden=mode==='login';$('#auth-register').hidden=mode!=='login'||!state.auth?.registrationOpen;
  $('#auth-claim').hidden=mode!=='login'||state.auth?.ownerClaimed!==false;$('#auth-legacy').hidden=$('#auth-claim').hidden;$('#auth-help').hidden=mode!=='login';
}
async function enter(){clearClient();await refresh();try{await studios();}catch(error){notice(error.message,true);}}
async function action(button,work){button.disabled=true;button.setAttribute('aria-busy','true');notice('');const dialog=button.closest('dialog');let errorBox=dialog?.querySelector('[role=alert]');if(errorBox)errorBox.remove();try{await work();}catch(e){if(e.name==='AbortError')return;notice(e.message,true);if(dialog?.open){errorBox=element('p',e.message,'dialog-error');errorBox.setAttribute('role','alert');button.before(errorBox);errorBox.scrollIntoView({block:'nearest'});}}finally{button.disabled=false;button.removeAttribute('aria-busy');}}
async function refresh(){
  state.data=await api('state');$('#login').hidden=true;$('#dashboard').hidden=false;$('#settings').hidden=false;
  const data=state.data,fresh=data.lastChecked&&Date.now()-data.lastChecked<180000;
  $('#automation-title').textContent=!data.connected?'VeniceBeach noch verbinden':fresh?'Automatik aktiv':'Prüflauf noch ausstehend';
  $('#status-dot').className='dot'+(data.connected&&fresh?' active':'');
  $('#automation-copy').textContent=data.connected?'Deine gespeicherten Kurse werden auf Cloudflare geprüft. Dein Handy muss dafür nicht eingeschaltet bleiben.':'Verbinde deinen Webzugang, damit Cloudflare deine geplanten Kurse anmelden kann.';
  $('#last-check').textContent=data.lastChecked?'Zuletzt geprüft: '+format(data.lastChecked):'Noch kein Prüflauf gemeldet. Nach der Einrichtung kann es einige Minuten dauern.';
  $('#connect').hidden=data.connected;$('#email').value=data.email;
  $('#signed-in').textContent=data.user.email?'Angemeldet als '+data.user.email:'Bisheriger Betreiberzugang';
  $('#claim-banner').hidden=!data.user.needsClaim;$('#manage-users').hidden=data.user.role!=='admin'||data.user.needsClaim;
  $('#delete-user').hidden=data.user.role==='admin';$('#password-settings').hidden=data.user.needsClaim;renderPlans();
}
async function studios(){const data=await api('studios');state.studios=data.studios;const select=$('#studio');select.replaceChildren();for(const s of state.studios){const o=element('option',s.name);o.value=String(s.id);select.append(o);}let id;try{id=localStorage.getItem('kf_studio_'+state.data.user.id)??(state.data.user.id==='owner'?localStorage.getItem('kf_studio'):null);}catch{}select.value=state.studios.some(s=>String(s.id)===id)?id:String(state.studios.find(s=>s.id===74)?.id??state.studios[0]?.id??'');}
function renderCourses(){const list=$('#courses');list.replaceChildren();$('#course-count').textContent=state.courses.length?state.courses.length+(state.courses.length===1?' Kurs':' Kurse'):'';if(!state.courses.length){list.append(element('p','Für diesen Tag wurden keine passenden zukünftigen Präsenzkurse gefunden.','empty'));return;}for(const c of state.courses){const card=element('article',null,'course');card.append(element('h3',c.name),element('p',format(c.startsAt),'muted'));const button=element('button','Automatische Anmeldung planen','secondary');button.addEventListener('click',()=>choose(c));card.append(button);list.append(card);}}
const labels={planned:'Anmeldung geplant',processing:'Anmeldung wird geprüft',retry:'Wartet auf Verbindung',verify:'Teilnahme bitte prüfen',booked:'Angemeldet',action:'Angaben prüfen',expired:'Kurs hat begonnen'};
function renderPlans(){const list=$('#plans');list.replaceChildren();if(!state.data.plans.length){list.append(element('p','Noch keine Kurse geplant. Suche oben deinen nächsten Kurs aus.','empty'));return;}for(const p of state.data.plans){const card=element('article',null,'plan');card.append(element('span',labels[p.status]??'Status wird geprüft','badge'+(['verify','action'].includes(p.status)?' attention':'')),element('h3',p.course_name),element('p',p.studio_name,'muted'),element('p',format(p.starts_at)),element('p','Anmeldung ab '+format(p.opens_at),'hint'),element('p',p.message,'hint'));const actions=element('div',null,'plan-actions');if(['action','retry','verify'].includes(p.status)){const retry=element('button',p.status==='verify'?'Teilnahme prüfen':'Automatik fortsetzen','secondary');retry.addEventListener('click',()=>action(retry,async()=>{await api('plans/'+p.id,'PUT',{});await refresh();notice('Der nächste Prüflauf übernimmt den Plan. Eine unklare Buchung wird ausschließlich nachgeprüft.');}));actions.append(retry);}const remove=element('button','Plan entfernen','quiet');remove.addEventListener('click',()=>{if(confirm('Plan entfernen? Eine bereits erfolgte oder übertragene Buchung wird dadurch nicht storniert.'))action(remove,async()=>{await api('plans/'+p.id,'DELETE');await refresh();});});actions.append(remove);card.append(actions);list.append(card);}}
function choose(course){if(!state.data.connected){$('#account-dialog').showModal();notice('Bitte zuerst deinen VeniceBeach-Webzugang verbinden.');return;}state.pending={...course,day:$('#day').value,studio:state.studios.find(s=>s.id===course.studioId)};$('#plan-name').textContent=course.name;const summary=$('#plan-summary');summary.replaceChildren();for(const [key,value]of [['Studio',state.pending.studio.name],['Kursbeginn',format(course.startsAt)],['Anmeldung ab',format(course.opensAt)]])summary.append(element('dt',key),element('dd',value));$('#plan-dialog').showModal();}
$('#login-form').addEventListener('submit',e=>{e.preventDefault();action(e.submitter,async()=>{
  if(!state.auth)await authConfig();const mode=state.mode,email=canonicalEmail($('#auth-email').value),password=$('#auth-password').value,ownerCode=$('#owner-code').value;
  if(['claim','register','reset'].includes(mode)&&password!==$('#auth-repeat').value)throw new Error('Die beiden Passwörter stimmen nicht überein.');
  const input=mode==='legacy'?{password:ownerCode}:{email,proof:await passwordProof(password,email,state.auth.salt),...(mode==='claim'?{ownerCode}:{}),...(['register','reset'].includes(mode)?{token:state.token}:{} )};
  for(const id of ['auth-password','auth-repeat','owner-code'])$('#'+id).value='';
  const path={login:'session',legacy:'session',claim:'auth/claim',register:'auth/register',reset:'auth/reset'}[mode];
  clearClient();$('#auth-email').value=email;await api(path,'POST',input);state.token=null;await authConfig();authMode('login');await enter();
});});
$('#auth-back').addEventListener('click',()=>{state.token=null;authMode('login');notice('');});
$('#auth-register').addEventListener('click',()=>{state.token=null;authMode('register');});
for(const id of ['auth-claim','claim-existing'])$('#'+id).addEventListener('click',()=>authMode('claim'));
$('#auth-legacy').addEventListener('click',()=>authMode('legacy'));
$('#search-form').addEventListener('submit',e=>{e.preventDefault();action(e.submitter,async()=>{state.courses=[];$('#course-count').textContent='';$('#courses').replaceChildren(element('p','Kurse werden geladen …','empty'));try{const data=await api('courses?'+new URLSearchParams({day:$('#day').value,studio:$('#studio').value}));state.courses=data.courses;renderCourses();}catch(error){if(error.name==='AbortError')throw error;$('#courses').replaceChildren(element('p','Kurse konnten nicht geladen werden. Bitte erneut versuchen.','empty'));throw error;}});});
$('#studio').addEventListener('change',()=>{state.courses=[];$('#courses').replaceChildren(element('p','Bitte die Kurse für dieses Studio laden.','empty'));try{localStorage.setItem('kf_studio_'+state.data.user.id,$('#studio').value);}catch{}});
$('#day').addEventListener('change',()=>{state.courses=[];$('#courses').replaceChildren(element('p','Bitte die Kurse für diesen Tag laden.','empty'));});
for(const id of ['settings','connect'])$('#'+id).addEventListener('click',()=>$('#account-dialog').showModal());
for(const button of document.querySelectorAll('.close-dialog'))button.addEventListener('click',()=>{button.closest('dialog').close();$('#password').value='';});
$('#account-form').addEventListener('submit',e=>{e.preventDefault();action(e.submitter,async()=>{const password=$('#password').value;$('#password').value='';await api('account','PUT',{email:$('#email').value,password});$('#account-dialog').close();await refresh();notice('Webzugang geprüft und verschlüsselt gespeichert.');});});
$('#confirm-plan').addEventListener('click',e=>action(e.currentTarget,async()=>{const p=state.pending;if(!p)return;await api('plans','POST',{occurrenceId:p.id,studioId:p.studioId,day:p.day});$('#plan-dialog').close();state.pending=null;await refresh();notice('Kurs geplant. Ab dem Anmeldefenster übernimmt Cloudflare den Buchungsversuch.');}));
$('#delete-account').addEventListener('click',e=>{if(confirm('Webzugang löschen? Offene Pläne benötigen danach erneut denselben Account. Bereits übertragene Buchungen können noch abgeschlossen werden.'))action(e.currentTarget,async()=>{await api('account','DELETE');$('#account-dialog').close();await refresh();});});
$('#logout').addEventListener('click',e=>action(e.currentTarget,async()=>{await api('session','DELETE');clearClient();await authConfig();authMode('login');notice('Auf diesem Gerät abgemeldet. Gespeicherte Buchungspläne bleiben auf Cloudflare aktiv.');}));
$('#password-form').addEventListener('submit',e=>{e.preventDefault();action(e.submitter,async()=>{
  const password=$('#new-password').value;if(password!==$('#repeat-password').value)throw new Error('Die beiden Passwörter stimmen nicht überein.');
  const email=state.data.user.email,input={currentProof:await passwordProof($('#current-password').value,email,state.auth.salt),proof:await passwordProof(password,email,state.auth.salt)};
  await api('user/password','PUT',input);$('#password-form').reset();$('#account-dialog').close();notice('Passwort geändert. Andere Geräte wurden abgemeldet.');
});});
$('#delete-user').addEventListener('click',e=>{if(confirm('Dein Kursfenster-Konto, deinen gespeicherten Webzugang und alle deine Pläne endgültig löschen? Bereits übertragene Buchungen werden bei VeniceBeach nicht storniert.'))action(e.currentTarget,async()=>{const id=state.data.user.id;await api('user','DELETE');try{localStorage.removeItem('kf_studio_'+id);}catch{}clearClient();authMode('login');notice('Dein Kursfenster-Konto wurde gelöscht.');});});
async function adminUsers(){
  const data=await api('admin/users');$('#registration-open').checked=data.registrationOpen;const list=$('#users');list.replaceChildren();
  for(const u of data.users){const card=element('article',null,'person');card.append(element('p',u.email??'Bisheriger Betreiberzugang'),element('span',u.role==='admin'?'Betreiber':u.disabled_at?'Gesperrt · Automatik pausiert':'Aktiv','hint'));
    const buttons=element('div',null,'plan-actions');
    if(!u.disabled_at){const reset=element('button','Passwort-Link erstellen','quiet');reset.addEventListener('click',()=>action(reset,async()=>{const result=await api('admin/users/'+u.id+'/reset','POST',{});showLink(result,'reset');}));buttons.append(reset);}
    if(u.role!=='admin'){const toggle=element('button',u.disabled_at?'Freigeben':'Sperren','quiet');toggle.addEventListener('click',()=>{if(!u.disabled_at&&!confirm('Dieses Konto sperren und seine Automatik pausieren? Bereits übertragene Buchungen werden nicht storniert.'))return;action(toggle,async()=>{await api('admin/users/'+u.id,'PUT',{disabled:!u.disabled_at});await adminUsers();});});buttons.append(toggle);}
    card.append(buttons);list.append(card);
  }
}
function showLink(data,kind){const url=new URL('/',location.href);url.hash=new URLSearchParams({[kind]:data.token}).toString();$('#share-value').value=url.href;$('#share-title').textContent=kind==='invite'?'Einladungslink':'Passwort-Rücksetzungslink';$('#share-expiry').textContent='Einmal verwendbar, gültig bis '+format(data.expiresAt)+'. Teile diesen Link nur mit der vorgesehenen Person.';$('#share-link').hidden=false;$('#share-link').scrollIntoView({block:'nearest'});}
$('#manage-users').addEventListener('click',e=>action(e.currentTarget,async()=>{await adminUsers();$('#account-dialog').close();$('#admin-dialog').showModal();}));
$('#create-invite').addEventListener('click',e=>action(e.currentTarget,async()=>showLink(await api('admin/invitations','POST',{}),'invite')));
$('#copy-link').addEventListener('click',e=>action(e.currentTarget,async()=>{try{await navigator.clipboard.writeText($('#share-value').value);notice('Link kopiert. Du kannst ihn jetzt persönlich weitergeben.');}catch{$('#share-value').focus();$('#share-value').select();notice('Bitte den markierten Link kopieren.');}}));
$('#registration-open').addEventListener('change',e=>action(e.currentTarget,async()=>{try{await api('admin/registration','PUT',{open:e.target.checked});await authConfig();notice('Registrierungseinstellung gespeichert.');}catch(error){e.target.checked=!e.target.checked;throw error;}}));
for(const dialog of document.querySelectorAll('dialog'))dialog.addEventListener('close',()=>{for(const input of dialog.querySelectorAll('input[type=password]'))input.value='';if(dialog.id==='admin-dialog'){$('#share-value').value='';$('#share-link').hidden=true;}});
$('#refresh').addEventListener('click',e=>action(e.currentTarget,refresh));
$('#day').min=day(Date.now());$('#day').max=day(Date.now()+21*86400000);$('#day').value=day(Date.now()+86400000);
function sharedLink(){
  const fragment=new URLSearchParams(location.hash.slice(1)),invite=fragment.get('invite'),reset=fragment.get('reset');
  if(!invite&&!reset)return null;
  clearClient();notice('');state.token=reset??invite;history.replaceState(null,'',location.pathname+location.search);return reset?'reset':'register';
}
try{
  const mode=sharedLink();await authConfig();authMode(mode??'login');
  if(!mode){try{await refresh();try{await studios();}catch(e){notice(e.message,true);}}catch(e){if(!e.message.startsWith('E-Mail oder Passwort'))throw e;}}
}catch(e){notice(e.message,true);}
window.addEventListener('hashchange',async()=>{const mode=sharedLink();if(!mode)return;try{await authConfig();authMode(mode);}catch(e){if(e.name!=='AbortError')notice(e.message,true);}});
setInterval(()=>{if(!document.hidden&&state.data&&$('#login').hidden)refresh().catch(e=>{if(e.name!=='AbortError')notice(e.message,true);});},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.data&&$('#login').hidden)refresh().catch(e=>{if(e.name!=='AbortError')notice(e.message,true);});});
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
