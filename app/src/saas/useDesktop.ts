import { useSyncExternalStore } from 'react';
/** A desktop table/detail view is mounted only at sufficient width; no duplicate interactive content. */
const QUERY = '(min-width: 1180px)';
function subscribe(fn:()=>void){const m=window.matchMedia(QUERY);m.addEventListener('change',fn);return()=>m.removeEventListener('change',fn);}
export function useDesktop(){return useSyncExternalStore(subscribe,()=>window.matchMedia(QUERY).matches,()=>false);}
