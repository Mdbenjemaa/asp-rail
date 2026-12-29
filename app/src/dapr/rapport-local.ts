export type GpsDapr={latitude:number;longitude:number;precision_m:number;gps_le:string};
export type RapportLocal={revision:number;numero_lu:string;pk_constate:string;note:string;anomalie:boolean;confirme:boolean;gps:GpsDapr|null;jpeg:Blob|null;preuve:{photo_id:string;chemin:string}|null;queued:boolean;updated:number};
const DB='asp-dapr-rapports-v1';
export const cleRapport=(uid:string,entreprise:string,mission:string)=>[uid,entreprise,mission].join('|');
function open():Promise<IDBDatabase>{return new Promise((ok,no)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('rapports');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
export async function lireRapportLocal(k:string):Promise<RapportLocal|null>{const db=await open();try{return await new Promise((ok,no)=>{const r=db.transaction('rapports').objectStore('rapports').get(k);r.onsuccess=()=>ok(r.result??null);r.onerror=()=>no(r.error)})}finally{db.close()}}
export async function garderRapportLocal(k:string,d:RapportLocal):Promise<void>{const db=await open();try{await new Promise<void>((ok,no)=>{const tx=db.transaction('rapports','readwrite');tx.objectStore('rapports').put(d,k);tx.oncomplete=()=>ok();tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error)})}finally{db.close()}}
export async function effacerRapportLocal(k:string):Promise<void>{const db=await open();try{await new Promise<void>((ok,no)=>{const tx=db.transaction('rapports','readwrite');tx.objectStore('rapports').delete(k);tx.oncomplete=()=>ok();tx.onerror=()=>no(tx.error)})}finally{db.close()}}
