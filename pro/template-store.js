const DB='audiograph-templates',STORE='templates',LEGACY_KEY='audiograph-pro-user-templates';
let connection=null;
const db=()=>connection??=new Promise((resolve,reject)=>{
  const request=indexedDB.open(DB,1);
  request.onupgradeneeded=()=>request.result.createObjectStore(STORE);
  request.onerror=()=>{connection=null;reject(request.error||Error('Template storage is unavailable'));};
  request.onsuccess=()=>{
    const database=request.result;
    database.onversionchange=()=>{database.close();connection=null;};
    resolve(database);
  };
});
const transaction=async(mode,run)=>{
  const database=await db();
  await new Promise((resolve,reject)=>{
    const tx=database.transaction(STORE,mode);
    tx.oncomplete=resolve;
    tx.onerror=tx.onabort=()=>reject(tx.error||Error('Template storage failed'));
    run(tx.objectStore(STORE));
  });
};
export async function loadUserTemplates(){
  const legacy=localStorage.getItem(LEGACY_KEY);
  if(legacy!==null){
    const templates=JSON.parse(legacy);
    if(!templates||typeof templates!=='object'||Array.isArray(templates))throw Error('Saved templates are damaged; the original browser data has been kept');
    await transaction('readwrite',store=>{
      for(const [name,project] of Object.entries(templates)){
        const request=store.getKey(name);
        request.onsuccess=()=>{if(request.result===undefined)store.put(project,name);};
      }
    });
    // Keep the legacy copy until the migration transaction has committed.
    localStorage.removeItem(LEGACY_KEY);
  }
  return readUserTemplates();
}
export async function readUserTemplates(){
  const templates=Object.create(null);
  await transaction('readonly',store=>{
    const request=store.openCursor();
    request.onsuccess=()=>{
      const cursor=request.result;if(!cursor)return;
      templates[cursor.key]=cursor.value;cursor.continue();
    };
  });
  return templates;
}
export const putUserTemplate=(name,project)=>transaction('readwrite',store=>store.put(project,name));
export const deleteUserTemplate=name=>transaction('readwrite',store=>store.delete(name));
