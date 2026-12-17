'use strict';
const $=s=>document.querySelector(s);
const main=$('#main'), sheet=$('#sheet'), tabs=$('#tabs');
const labels={bottle:'Bottle',nurse:'Nursing',diaper:'Diaper',sleep:'Sleep',pump:'Pumping',solid:'Solids',note:'Note'};
const {day,shift,summary,timed,running,feed}=Pip;
let state, tab='Today', cursor=day(Date.now()), filter='all', metric='feeds', busy=false;
let offline=storage.native, messageTimeout, currentDay=cursor;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const date=(t,options)=>new Date(t).toLocaleDateString('en-US',options);
const pretty=t=>date(t,{weekday:'long',month:'short',day:'numeric'});
const time=t=>new Date(t).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
function local(t) {
  const d=new Date(t);
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());
}
function span(ms) {
  const m=Math.floor(Math.max(0,ms)/60000);
  if(ms>0 && m===0) return '<1 min';
  return m>=60 ? Math.floor(m/60)+'h '+(m%60)+'m' : m+' min';
}
function elapsed(ms) {
  const s=Math.max(0,Math.floor(ms/1000));
  return [Math.floor(s/3600),pad(Math.floor(s/60)%60),pad(s%60)].join(':');
}
const ago=t=>t ? (Date.now()-t<60000?'Just now':span(Date.now()-t)+' ago') : 'No entries';
const volume=ml=>Pip.amount(ml,state.unit)+' '+state.unit;
const id=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
const glyph=k=>'<span class="glyph '+k+'">'+icon(k)+'</span>';
const action=(a,body,cls='',attrs='')=>'<button type="button" class="'+cls+'" data-do="'+a+'" '+attrs+'>'+body+'</button>';
const control=(a,i,label,attrs='')=>action(a,icon(i),'round','aria-label="'+label+'" '+attrs);
const sorted=()=>[...state.entries].sort((a,b)=>b.start-a.start);
function toast(text) {
  $('#toast').textContent=text;
  clearTimeout(messageTimeout);
  messageTimeout=setTimeout(()=>$('#toast').textContent='',3000);
}
function fail(err) {
  if(err?.name==='AbortError') return;
  const msg=err?.message || String(err);
  if(sheet.open && $('#error')) $('#error').textContent=msg;
  else window.alert(msg);
}
function theme() {
  document.documentElement.dataset.palette=state.palette==='forest'?'forest':'blossom';
  document.documentElement.dataset.theme=state.theme;
  $('meta[name="theme-color"]').content=getComputedStyle(document.body).backgroundColor;
}
async function commit(next,message) {
  if(busy) return;
  busy=true;
  try {
    next.revision=state.revision+1;
    Pip.validate(next);
    await storage.write(next);
    state=next;
    refreshBadge();
    if(sheet.open) sheet.close();
    theme();
    render();
    toast(message);
  } catch(err) { fail(err); }
  finally { busy=false; }
}
function describe(e) {
  switch(e.kind) {
    case 'bottle': return e.type+' · '+volume(e.ml);
    case 'diaper': return e.type;
    case 'pump':
    case 'nurse': return e.type+(e.ml?' · '+volume(e.ml):'')+' · '+(running(e)?'In progress':span(e.end-e.start));
    case 'sleep': return running(e)?'In progress':span(e.end-e.start);
    default: return '';
  }
}
function row(e,d) {
  const end=e.end!==null?' – '+time(e.end):'';
  const when=(day(e.start)!==day(d)?date(e.start,{month:'short',day:'numeric'})+' ':'')+time(e.start)+end;
  return action('edit:'+e.id,glyph(e.kind)+'<span class="grow"><b>'+labels[e.kind]+'</b><small>'+esc(describe(e))+
    '</small>'+(e.note?'<small class="clip">'+esc(e.note)+'</small>':'')+'</span><span class="when">'+when+'</span>'+icon('next'),'row');
}
function timer(e) {
  return '<div class="timer">'+action('edit:'+e.id,glyph(e.kind)+'<span><b>'+labels[e.kind]+
    (e.kind!=='sleep'?' · '+e.type:'')+'</b><small data-start="'+e.start+'">'+elapsed(Date.now()-e.start)+'</small></span>','timer-name')+
    (e.kind==='nurse' && e.type!=='Both'?action('switch:'+e.id,'Switch','pill'):'')+
    action('stop:'+e.id,icon('stop')+'Stop','pill stop')+'</div>';
}
function stat(title,value,sub) {
  return '<div><small>'+title+'</small><strong>'+esc(value)+'</strong><small>'+esc(sub)+'</small></div>';
}
// Recompute from the log so backdating, edits, deletions and imports stay accurate.
function latestNursing() {
  return state.entries.reduce((last,e)=>e.kind==='nurse' && (!last || e.start>last.start) ? e : last,null);
}
function finalSide(e) {
  if(!e) return null;
  if(e.type!=='Both') return e.type;
  return ['Left','Right'].includes(e.lastSide)?e.lastSide:null;
}
function nursingCard() {
  const n=latestNursing(), side=finalSide(n);
  if(n && running(n)) return timer(n);
  const label=!n?'Start nursing':side?'Last side · '+side:'Both · last side unknown';
  const stamp=n ? (day(n.end)===day(Date.now())?'':date(n.end,{month:'short',day:'numeric'})+' · ')+time(n.end) : '';
  const start=which=>action('start:'+which,'<span aria-hidden="true"></span> Start '+which.toLowerCase(),'side'+(side && which!==side?' next-side':''),'aria-label="Start nursing on the '+which.toLowerCase()+' side"');
  return '<section class="panel nursing"><div class="side-head"><b>'+label+'</b><small>'+stamp+'</small></div>'+
    '<div class="sides">'+start('Left')+start('Right')+'</div></section>';
}
// Badge permission belongs to this installation and is never imported from a backup.
const badgeKey='pip:side-badge:'+location.pathname.replace(/index[.]html$/,'');
const canBadge=()=>!storage.native && typeof navigator.setAppBadge==='function' &&
  typeof navigator.clearAppBadge==='function' && 'Notification' in window &&
  (navigator.standalone || matchMedia('(display-mode: standalone)').matches);
function badgeEnabled() {
  try { return localStorage.getItem(badgeKey)==='on'; } catch { return false; }
}
async function refreshBadge() {
  if(!canBadge() || !badgeEnabled() || Notification.permission!=='granted') return;
  const side=finalSide(latestNursing());
  try {
    if(side) await navigator.setAppBadge(side==='Left'?1:2);
    else await navigator.clearAppBadge();
  } catch { toast('Unable to update icon badge'); }
}
function badgePanel() {
  if(storage.native) return '';
  const enabled=badgeEnabled();
  return '<h3>Home Screen badge</h3>'+
    (canBadge()?'<p class="hint">Show the last nursing side on the Pip icon. <b>1 = left · 2 = right.</b> An unknown side clears the badge. Allow notifications for badges. Pip sends no alerts.</p>'+
       action('badge',enabled?'Turn off side badge':'Turn on side badge','secondary','id="badgeButton"'):
      '<p class="hint">Open Pip from the Home Screen on a supported iPhone to show the last nursing side on the icon.</p>');
}
async function toggleBadge() {
  if(!canBadge()) return;
  if(badgeEnabled()) {
    localStorage.removeItem(badgeKey);
    if(Notification.permission==='granted') await navigator.clearAppBadge();
  } else {
    const status=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
    if(status!=='granted') throw Error('Allow notifications and badges for Pip in iPhone Settings, then try again.');
    localStorage.setItem(badgeKey,'on');
    await refreshBadge();
  }
  if($('#badgeButton')) $('#badgeButton').textContent=badgeEnabled()?'Turn off side badge':'Turn on side badge';
  if($('#error')) $('#error').textContent='';
}
function today() {
  const now=Date.now(), all=sorted(), s=summary(all,now,now);
  const last=all.find(feed), change=all.find(e=>e.kind==='diaper'), sleep=all.find(e=>e.kind==='sleep');
  const rows=all.filter(e=>!running(e) && Pip.inDay(e,now,now)).slice(0,5);
  const since=last?.session ? Math.min(...all.filter(e=>e.session===last.session||e.id===last.session).map(e=>e.start)) : last?.start;
  const feedText=last?(last.kind==='bottle'?volume(last.ml)+' bottle':'Nursing')+' at '+time(since):'Log a bottle or nursing session';
  return '<section class="hero"><span class="eyebrow">Since last feed</span><strong>'+
    (last?esc(now-since<60000?'Just now':span(now-since)):'—')+'</strong><small>'+feedText+'</small></section>'+
    nursingCard()+
    '<section class="stats">'+stat('Feeds',s.feeds,volume(s.milk)+' bottle')+
    stat('Diapers',s.diapers,ago(change?.start))+stat('Sleep',span(s.sleep),sleep?(running(sleep)?'Asleep': 'Up '+span(now-sleep.end)):'No entries')+'</section>'+
    all.filter(e=>running(e)&&e.kind!=='nurse').map(timer).join('')+
    '<div class="heading"><h2>Quick log</h2>'+action('add:note',icon('plus')+'Note','link')+'</div>'+
    '<div class="grid">'+Pip.kinds.slice(0,6).map(k=>action('add:'+k,glyph(k)+labels[k],'tile')).join('')+'</div>'+
    '<div class="heading"><h2>Recent activity</h2>'+action('History','View all '+icon('next'),'link')+'</div>'+
    (rows.length?'<section class="panel">'+rows.map(e=>row(e,now)).join('')+'</section>':'<p class="empty">Your completed entries for today will appear here.</p>');
}
function history() {
  const now=Date.now(), s=summary(state.entries,cursor,now);
  const rows=sorted().filter(e=>(filter==='all'||e.kind===filter)&&Pip.inDay(e,cursor,now));
  return '<section class="panel"><div class="heading day">'+control('prev','prev','Previous day')+
    '<label>'+pretty(cursor)+'<input type="date" aria-label="Day" id="day" min="1970-01-01" max="'+local(now).slice(0,10)+'" value="'+local(cursor).slice(0,10)+'"></label>'+
    control('next','next','Next day',cursor>=day(now)?'disabled':'')+'</div>'+
    '<div class="stats">'+stat('Feeds',s.feeds,volume(s.milk))+
    stat('Diapers',s.diapers,s.wet+' wet · '+s.dirty+' dirty')+stat('Sleep',span(s.sleep),'Total')+'</div></section>'+
    '<div class="heading"><select id="filter" aria-label="Filter by activity"><option value="all">All activities</option>'+
    Pip.kinds.map(k=>'<option value="'+k+'" '+(k===filter?'selected':'')+'>'+labels[k]+'</option>').join('')+'</select>'+
    action('choose',icon('plus')+'Add entry','link')+'</div>'+
    (rows.length?'<div class="panel">'+rows.map(e=>row(e,cursor)).join('')+'</div>':'<p class="empty">No matching entries on this day.</p>');
}
const metrics={feeds:'Milk feeds',milk:'Bottle volume',nursing:'Nursing time',diapers:'Diapers',wet:'Wet diapers',dirty:'Dirty diapers',sleep:'Sleep',pumped:'Pumped volume',solids:'Solid meals'};
function valueText(n) {
  return ['milk','pumped'].includes(metric)?volume(n):['sleep','nursing'].includes(metric)?span(n):String(+n.toFixed(1));
}
function trends() {
  const now=Date.now(), days=Array.from({length:7},(_,i)=>shift(now,i-6));
  const values=days.map(d=>summary(state.entries,d,now)[metric]), max=Math.max(1,...values);
  return '<div class="heading"><select id="metric" aria-label="Measure">'+Object.entries(metrics).map(([k,v])=>
    '<option value="'+k+'" '+(k===metric?'selected':'')+'>'+v+'</option>').join('')+'</select></div>'+
    '<section class="panel chart"><span class="eyebrow">7-day total</span><strong>'+esc(valueText(values.reduce((a,b)=>a+b,0)))+'</strong>'+
    days.map((d,i)=>action('date:'+d,'<span>'+date(d,{weekday:'short'})+'</span><span class="track"><i style="width:'+100*values[i]/max+'%"></i></span><b>'+esc(valueText(values[i]))+'</b>','bar')).join('')+
    '</section><p class="hint">The last seven calendar days include today so far. Tap a day to review entries. Sleep and nursing time split at midnight. Switching sides keeps one feed. Mixed diapers count toward both wet and dirty totals.</p>';
}
function render() {
  const now=Date.now();
  main.innerHTML='<header><div><span class="eyebrow">'+esc(state.name)+' · '+(tab==='Today'?pretty(now):tab==='History'?'Daily log':'Past week')+
    '</span><h1>'+tab+'</h1></div>'+control('settings','settings','Settings')+'</header>'+
    (tab==='Today'?today():tab==='History'?history():trends());
  tabs.innerHTML=['Today','History','Trends'].map(t=>action(t,icon(t)+t,tab===t?'selected':'',tab===t?'aria-current="page"':'')).join('');
}
function modal(title,html) {
  sheet.innerHTML='<div class="heading"><h2 id="sheetTitle">'+title+'</h2>'+control('close','close','Close')+'</div>'+
    '<div id="error" role="alert"></div>'+html;
  if(!sheet.open) sheet.showModal();
  sheet.scrollTop=0;
}
function group(field,options,value) {
  return '<div class="segments">'+options.map(o=>{
    const [v,l]=Array.isArray(o)?o:[o,o];
    return '<label><input type="radio" name="'+field+'" value="'+v+'" '+(v===value?'checked':'')+'><span>'+l+'</span></label>';
  }).join('')+'</div>';
}
function inputDate(field,title,t) {
  return '<label class="field">'+title+'<input required name="'+field+'" type="datetime-local" min="1970-01-01T00:00" value="'+local(t)+'"></label>';
}
function editor(k,existing,preset) {
  const now=Date.now(), past=tab==='History' && cursor!==day(now);
  const end=past ? +new Date(local(cursor).slice(0,10)+'T12:00') : now;
  const last=sorted().find(e=>e.kind===k);
  const initial=existing?.type ?? preset ?? (k==='nurse'&&finalSide(last)==='Left'?'Right':k==='bottle'&&last?last.type:Pip.choices[k][0]);
  const isTimer=timed(k), isActive=existing?running(existing):!past;
  const start=existing?.start ?? (isTimer && !isActive?end-15*60000:end);
  const choices=Pip.choices[k];
  const originalAmount=existing?.ml?String(Pip.amount(existing.ml,state.unit)):'';
  const hasAmount=['pump','bottle'].includes(k);
  const amountHTML=hasAmount?'<label class="field">Amount ('+state.unit+')'+(k==='pump'?' · optional':'')+
    '<input name="volume" inputmode="decimal" type="text" maxlength="10" placeholder="0" value="'+originalAmount+'"></label>'+
    '<div class="presets">'+(state.unit==='oz'?[1,2,3,4,5,6]:[30,60,90,120,150,180]).map(n=>action('amount:'+n,n,'pill')).join('')+'</div>':'';
  const modeHTML=isTimer?group('mode',[['active',existing?'Running':'Start timer'],['done','Completed']],isActive?'active':'done'):'';
  modal((existing?'Edit ':'Log ')+labels[k].toLowerCase(),'<form id="entry">'+modeHTML+
    (choices.length>1?group('type',choices,initial):'')+amountHTML+
    (k==='nurse'?'<div id="lastSideRow" hidden><h3>Which side was last?</h3>'+group('lastSide',['Left','Right','Unknown'],finalSide(existing)||'Unknown')+'</div>':'')+
    inputDate('start',isTimer?'Start':'Time',start)+
    (isTimer?'<div id="endRow">'+inputDate('end','End',existing?.end ?? end)+'</div>':'')+
    '<label class="field">'+(k==='solid'?'Food and amount':k==='note'?'Note':'Notes · optional')+
    '<textarea name="note" rows="2" maxlength="2000" placeholder="'+(k==='solid'?'What did they eat?':'Add details…')+'">'+esc(existing?.note??'')+'</textarea></label>'+
    '<button class="primary" id="save">Save entry</button>'+
    (existing?action('delete:'+existing.id,'Delete entry','danger'):'')+'</form>');
  const form=$('#entry');
  function mode() {
    if(!isTimer) return;
    if(k==='nurse') $('#lastSideRow').hidden=form.elements.type.value!=='Both';
    const active=form.elements.mode.value==='active';
    $('#endRow').hidden=active;
    form.elements.end.disabled=active;
    $('#save').textContent=active&&!existing?'Start timer':'Save entry';
  }
  if(isTimer) {
    mode();
    let touchedStart=false;
    form.onchange=event=>{
      if(event.target.name==='start') touchedStart=true;
      if(event.target.name==='type' && k==='nurse') mode();
      if(event.target.name!=='mode') return;
      mode();
      if(!existing && !touchedStart) form.elements.start.value=local(form.elements.mode.value==='done'?end-15*60000:end);
    };
  }
  form.onsubmit=event=>{
    event.preventDefault();
    const data=new FormData(form), raw=data.get('volume')?.trim() || '';
    if(raw && !/^(?:\d+([.,]\d*)?|[.,]\d+)$/.test(raw)) return fail(Error('Enter a number for the amount.'));
    const entry={id:existing?.id ?? id(),kind:k,type:data.get('type') || initial,note:data.get('note').trim(),
      ml:raw===originalAmount && existing ? existing.ml : Pip.toML(Number(raw.replace(',','.')),state.unit),
      start:+new Date(data.get('start')),end:data.get('mode')==='done'?+new Date(data.get('end')):null};
    if(k==='nurse' && entry.type==='Both' && ['Left','Right'].includes(data.get('lastSide'))) entry.lastSide=data.get('lastSide');
    if(existing?.session) entry.session=existing.session;
    // Keep sub-minute precision on untouched fields, even during repeated DST hours.
    if(existing && data.get('start')===local(existing.start)) entry.start=existing.start;
    if(existing?.end && data.get('end')===local(existing.end)) entry.end=existing.end;
    if(!existing && !past && data.get('start')===local(now) && data.get('mode')!=='done') entry.start=Date.now();
    if(data.get('mode')==='done' && !existing?.end && !past && data.get('end')===local(now)) entry.end=Date.now();
    commit({...state,entries:[entry,...state.entries.filter(e=>e.id!==entry.id)]},running(entry)?'Timer saved':'Entry saved');
  };
}
function settings() {
  modal('Settings','<form id="prefs"><label class="field">Name<input name="baby" required maxlength="40" value="'+esc(state.name)+'"></label>'+
    '<h3>Milk volume</h3>'+group('unit',[['oz','US fl oz'],'mL'],state.unit)+
    '<h3>Colors</h3>'+group('palette',[['blossom','Blossom'],['forest','Forest']],state.palette==='forest'?'forest':'blossom')+
    '<h3>Appearance</h3>'+group('theme',[['auto','System'],['light','Light'],['dark','Dark']],state.theme)+
    '<button class="primary">Save settings</button></form>'+badgePanel()+
    '<h3>Local data · '+state.entries.length+' entries</h3><p class="hint" id="offline">'+offlineText()+'</p>'+
    '<p class="hint">There’s no sync between phones. Save a JSON backup before deleting the app or clearing its data. Exported files contain private, unencrypted details.</p>'+
    action('backup','Save JSON backup','secondary')+action('csv','Export spreadsheet (CSV)','secondary')+
    action('restore','Restore JSON backup','secondary')+
    '<input type="file" id="file" accept=".json,application/json" hidden><p class="hint">Pip · 1.1</p>');
  $('#prefs').onsubmit=e=>{
    e.preventDefault();
    const data=new FormData(e.target);
    commit({...state,name:data.get('baby').trim()||'Baby',palette:data.get('palette'),theme:data.get('theme'),unit:data.get('unit')},'Settings saved');
  };
  $('#file').onchange=async e=>{
    const f=e.target.files[0];
    if(!f) return;
    try {
      const obj=Pip.validate(JSON.parse(await f.text()));
      if(confirm('Replace all '+state.entries.length+' entries and settings with '+obj.entries.length+' entries from this backup? This cannot be undone.'))
        await commit(obj,'Backup restored');
    } catch(err) { fail(err); }
    e.target.value='';
  };
}
function offlineText() {
  if(storage.native) return 'Bundled for offline use. Your log is stored in this app on this iPhone.';
  return offline?'Ready offline. Entries are stored on this device.':'Offline setup incomplete. Open this app online over HTTPS and check again.';
}
async function handle(a) {
  const [cmd,arg]=a.split(':');
  const e=state.entries.find(x=>x.id===arg);
  if(['Today','History','Trends','date'].includes(cmd)) {
    cursor=cmd==='date'?Number(arg):day(Date.now());
    tab=cmd==='date'?'History':cmd;
    filter='all';
    render();
    window.scrollTo(0,0);
  } else if(cmd==='close') sheet.close();
  else if(cmd==='settings') settings();
  else if(cmd==='badge') await toggleBadge();
  else if(cmd==='start' && ['Left','Right'].includes(arg)) {
    if(state.entries.some(x=>x.kind==='nurse' && running(x))) return;
    const entry={id:id(),kind:'nurse',type:arg,start:Date.now(),end:null,note:'',ml:0};
    await commit({...state,entries:[entry,...state.entries]},arg+' timer started');
  }
  else if(cmd==='prev'||cmd==='next') { cursor=shift(cursor,cmd==='prev'?-1:1); render(); }
  else if(cmd==='choose') modal('Add entry','<div class="grid">'+Pip.kinds.map(k=>action('add:'+k,glyph(k)+labels[k],'tile')).join('')+'</div>');
  else if(cmd==='add') {
    const active=state.entries.find(x=>running(x)&&x.kind===arg);
    editor(arg,tab==='Today'?active:undefined);
  } else if(cmd==='edit'&&e) editor(e.kind,e);
  else if(cmd==='amount') $('#entry').elements.volume.value=arg;
  else if(cmd==='delete' && e && confirm('Delete this entry?'))
    await commit({...state,entries:state.entries.filter(x=>x.id!==arg)},'Entry deleted');
  else if((cmd==='stop'||cmd==='switch') && e && running(e)) {
    const end=Date.now(), entries=state.entries.map(x=>x.id===arg?{...x,end}:x);
    if(cmd==='switch') entries.unshift({...e,id:id(),session:e.session||e.id,start:end,type:e.type==='Left'?'Right':'Left',note:''});
    await commit({...state,entries},cmd==='switch'?'Switched sides':'Timer stopped');
  } else if(cmd==='restore') $('#file').click();
  else if(cmd==='backup'||cmd==='csv') {
    const json=cmd==='backup';
    await storage.share(json?JSON.stringify(state):Pip.csv(state),json?'json':'csv',local(Date.now()).slice(0,10));
  }
}
document.addEventListener('click',event=>{
  const btn=event.target.closest('[data-do]');
  if(!btn||busy||!state) return;
  handle(btn.dataset.do).catch(fail);
});
main.addEventListener('change',event=>{
  const {id,value}=event.target;
  if(id==='day' && value) cursor=day(+new Date(value+'T12:00'));
  else if(id==='filter') filter=value;
  else if(id==='metric') metric=value;
  render();
});
function tick() {
  if(!state||document.hidden) return;
  const now=Date.now();
  if(day(now)!==currentDay) { currentDay=day(now); render(); }
  document.querySelectorAll('[data-start]').forEach(el=>el.textContent=elapsed(now-Number(el.dataset.start)));
}
// A native widget can open a form. A link alone never writes an entry.
function openWidgetForm(target) {
  if(!storage.native || !state || busy || !['left','right','bottle','today'].includes(target)) return;
  if(sheet.open) { $('#error').textContent='Finish this form first, then open the widget again.'; return; }
  tab='Today'; render(); window.scrollTo(0,0);
  if(target==='today') return;
  if(target==='bottle') editor('bottle');
  else if(!state.entries.some(e=>e.kind==='nurse' && running(e)))
    editor('nurse',undefined,target==='left'?'Left':'Right');
}
async function boot() {
  if(!storage.native && 'serviceWorker' in navigator && location.protocol!=='file:') {
    navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{
      offline=true;
      if($('#offline')) $('#offline').textContent=offlineText();
    }).catch(console.error);
  }
  try {
    state=Pip.validate(await storage.read(),Number.MAX_SAFE_INTEGER);
    theme();
    render();
    refreshBadge();
    if(storage.native) window.webkit.messageHandlers.pip.postMessage({action:'ready'}).catch(()=>{});
    setInterval(tick,1000);
    setInterval(()=>{ if(!document.hidden && tab==='Today' && !sheet.open && !main.contains(document.activeElement)) render(); },15000);
    document.addEventListener('visibilitychange',async()=>{
      if(document.hidden||busy||sheet.open) return;
      try {
        const next=await storage.read();
        if(!busy&&!sheet.open&&next.revision>=state.revision) {
          state=Pip.validate(next,Number.MAX_SAFE_INTEGER);
          theme(); render(); refreshBadge();
        }
      } catch(err) { fail(err); }
    });
  } catch(err) {
    main.innerHTML='<h1>Log unavailable</h1><p>'+esc(err.message||err)+'</p><p>Reopen the app with storage enabled. No data has been overwritten.</p>';
    if(storage.native) {
      const rescue=document.createElement('button');
      rescue.className='primary'; rescue.textContent='Export original file';
      rescue.onclick=async()=>{try{await storage.share(await window.webkit.messageHandlers.pip.postMessage({action:'read'}),'json','recovery');}catch(err){fail(err);}};
      main.append(rescue);
    }
  }
}
boot();
