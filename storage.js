'use strict';
const storage = (() => {
  const bridge = window.webkit?.messageHandlers?.pip;
  let database;
  const stale = 'Another window changed the log. Reload before editing.';
  async function open() {
    if(database) return database;
    database = await new Promise((resolve,reject)=>{
      const req=indexedDB.open('pip-log',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('log');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    return database;
  }
  async function read() {
    if(bridge) {
      const json=await bridge.postMessage({action:'read'});
      return json ? JSON.parse(json) : Pip.blank();
    }
    const db=await open();
    return new Promise((resolve,reject)=>{
      const req=db.transaction('log').objectStore('log').get('current');
      req.onsuccess=()=>resolve(req.result ?? Pip.blank());
      req.onerror=()=>reject(req.error);
    });
  }
  async function write(state) {
    if(bridge) return bridge.postMessage({action:'write',json:JSON.stringify(state)});
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('log','readwrite'), store=tx.objectStore('log');
      const check=store.get('current');
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error || Error(stale));
      check.onsuccess=()=>{
        if((check.result?.revision ?? 0)!==state.revision-1) tx.abort();
        else store.put(state,'current');
      };
    });
  }
  async function share(data,ext,stamp) {
    const name='Pip-'+stamp+'.'+ext;
    if(bridge) return bridge.postMessage({action:'export',data,ext});
    const file=new File([data],name,{type:ext==='json'?'application/json':'text/csv'});
    if(navigator.canShare?.({files:[file]})) return navigator.share({files:[file]});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(file);
    a.download=name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  return {read,write,share,native:!!bridge};
})();
