'use strict';
// Volumes are stored in milliliters and times in Unix milliseconds.
const Pip = (() => {
  const oz = 29.5735295625;
  const kinds = ['bottle','nurse','diaper','sleep','pump','solid','note'];
  const choices = {
    bottle:['Breast milk','Formula','Mixed'], nurse:['Left','Right','Both'],
    diaper:['Wet','Dirty','Both','Dry'], sleep:['Sleep'], pump:['Both','Left','Right'],
    solid:['Solids'], note:['Note']
  };
  const timed = k => ['nurse','sleep','pump'].includes(k);
  const feed = e => ['bottle','nurse'].includes(e.kind);
  const running = e => timed(e.kind) && e.end === null;
  const blank = () => ({format:'pip-1', revision:0, name:'Baby', unit:'oz', theme:'auto', entries:[]});
  const day = t => {
    const d = new Date(t);
    d.setHours(0,0,0,0);
    return +d;
  };
  function shift(t,n) {
    const d = new Date(day(t));
    d.setDate(d.getDate()+n);
    return +d;
  }
  function inDay(e,d,now) {
    const lo=day(d), hi=shift(d,1);
    return e.start < hi && (e.start >= lo || (timed(e.kind) && (e.end ?? now)>lo));
  }
  // Side changes are separate timed segments belonging to a single feed.
  function feedStarts(entries) {
    const starts=new Map();
    for(const e of entries) if(feed(e)) {
      const key=e.session || e.id;
      starts.set(key,Math.min(starts.get(key) ?? Infinity,e.start));
    }
    return [...starts.values()];
  }
  function summary(entries,d,now=Date.now()) {
    const lo=day(d), hi=shift(d,1);
    const out={feeds:0, bottles:0, milk:0, pumped:0, diapers:0, wet:0, dirty:0, sleep:0, nursing:0, solids:0};
    for(const e of entries) {
      if(e.start>=hi) continue;
      const duration=Math.max(0, Math.min(e.end ?? now,hi)-Math.max(lo,e.start));
      if(e.kind==='sleep') out.sleep+=duration;
      if(e.kind==='nurse') out.nursing+=duration;
      if(e.start<lo) continue;

      if(e.kind==='bottle') { out.milk+=e.ml; out.bottles++; }
      if(e.kind==='pump') out.pumped+=e.ml;
      if(e.kind==='solid') out.solids++;
      if(e.kind==='diaper') {
        out.diapers++;
        if(['Wet','Both'].includes(e.type)) out.wet++;
        if(['Dirty','Both'].includes(e.type)) out.dirty++;
      }
    }
    out.feeds=feedStarts(entries).filter(t=>t>=lo&&t<hi).length;
    return out;
  }
  function validate(s,now=Date.now()) {
    if(!s || s.format!=='pip-1' || !Array.isArray(s.entries) ||
       !Number.isSafeInteger(s.revision) || s.revision<0 ||
       typeof s.name!=='string' || !s.name.trim() || s.name.length>40 ||
       !['oz','mL'].includes(s.unit) || !['auto','light','dark'].includes(s.theme))
      throw Error('Choose a valid Pip JSON backup.');
    const ids=new Set(), until={};
    for(const e of s.entries) {
      if(!e || !kinds.includes(e.kind) || !choices[e.kind].includes(e.type) ||
         typeof e.id!=='string' || !/^[a-f0-9-]{8,64}$/.test(e.id) || ids.has(e.id) ||
         (e.session!==undefined && (e.kind!=='nurse' || typeof e.session!=='string' || !/^[a-f0-9-]{8,64}$/.test(e.session))) ||
         typeof e.note!=='string' || e.note.length>2000 ||
         !Number.isSafeInteger(e.start) || e.start<0 ||
         !Number.isFinite(e.ml) || e.ml<0 || e.ml>100000 ||
         (!['pump','bottle'].includes(e.kind) && e.ml!==0))
        throw Error('Invalid or duplicate entry.');
      if(e.kind==='bottle' && !e.ml) throw Error('Enter a bottle amount.');
      if(['note','solid'].includes(e.kind) && !e.note.trim()) throw Error('Add a description first.');
      ids.add(e.id);
      if(e.start>now || (e.end!==null && e.end>now)) throw Error('Check the time. Entries cannot be in the future.');
      if(timed(e.kind)) {
        if(e.end!==null && (!Number.isSafeInteger(e.end) || e.end<=e.start))
          throw Error('The end must come after the start.');
      } else if(e.end!==null) throw Error('Unexpected end time.');
    }
    for (const e of [...s.entries].sort((a,b)=>a.start-b.start)) {
      if(!timed(e.kind)) continue;
      if(e.start<(until[e.kind] || 0))
        throw Error('This overlaps another '+({sleep:'sleep',nurse:'nursing',pump:'pumping'})[e.kind]+' session.');
      until[e.kind]=e.end ?? Infinity;
    }
    return s;
  }
  function toML(amount,unit) { return amount*(unit==='oz'?oz:1); }
  function amount(ml,unit) {
    return +(ml/(unit==='oz'?oz:1)).toFixed(unit==='oz'?2:1);
  }
  function csv(s) {
    // Treat user-supplied formula prefixes as text when opened in spreadsheets.
    const quote = value => {
      let str=String(value);
      if(/^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(str)) str="'"+str;
      return '"'+str.replaceAll('"','""')+'"';
    };
    const rows=[['ID','Activity','Type','Start UTC','End UTC','Active','Volume mL','Notes']];
    for(const e of [...s.entries].sort((a,b)=>a.start-b.start))
      rows.push([e.id,e.kind,e.type,new Date(e.start).toISOString(),
        e.end===null?'':new Date(e.end).toISOString(),running(e)?'yes':'no',e.ml?+e.ml.toFixed(3):'',e.note]);
    return rows.map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n';
  }
  return {blank,feedStarts,kinds,choices,timed,feed,running,day,shift,inDay,summary,validate,toML,amount,csv};
})();
if (typeof module !== 'undefined') module.exports = Pip;
