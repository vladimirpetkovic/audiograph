let connection=null;
const database=()=>connection??=new Promise((resolve,reject)=>{
  const request=indexedDB.open('audiograph-ai-designs',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('history');
  request.onerror=()=>{connection=null;reject(request.error||Error('Design storage is unavailable'));};
  request.onsuccess=()=>{
    const db=request.result;
    db.onversionchange=()=>{db.close();connection=null;};
    resolve(db);
  };
});
export async function loadDesignHistory(){
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('history','readonly'),request=tx.objectStore('history').get('recipes');
    tx.oncomplete=()=>resolve(request.result);
    tx.onerror=tx.onabort=()=>reject(tx.error||Error('Could not read design history'));
  });
}
export async function saveDesignHistory(recipes){
  const db=await database();
  await new Promise((resolve,reject)=>{
    const tx=db.transaction('history','readwrite');
    tx.oncomplete=resolve;
    tx.onerror=tx.onabort=()=>reject(tx.error||Error('Could not save design history'));
    tx.objectStore('history').put(recipes,'recipes');
  });
}
