import {shallowRef,readonly,computed,nextTick} from 'vue';
import {initialState,transition,visibleAssets} from './protocol.js';
export const assets=Object.freeze([{symbol:'SOLUSDC',score:8.1,rvol:1.8,current_price:145},{symbol:'JUPUSDC',score:8.7,rvol:3.2,current_price:.9},{symbol:'RAYUSDC',score:7.4,rvol:2.8,current_price:3.4},{symbol:'BONKUSDC',score:6.8,rvol:4.1,current_price:.00002},{symbol:'JTOUSDC',score:5.2,rvol:1.2,current_price:2.1},{symbol:'PYTHUSDC',score:4.7,rvol:1.1,current_price:.3},{symbol:'ORCAUSDC',score:4.1,rvol:1.4,current_price:2.8}].map(x=>Object.freeze({...x,signal:'NEUTRAL'})));
const current=shallowRef(initialState());
export const state=readonly(current);
export const visible=computed(()=>visibleAssets(current.value,assets));
export function dispatch(command){current.value=transition(current.value,command,assets)}
let sequence=0;
export async function investigate(symbol){
  const requestId='lab-'+(++sequence);
  dispatch({type:'start_investigation',symbol,requestId});
  await nextTick();
  if(current.value.investigation?.id!==requestId)return;
  try{dispatch({type:'resolve_investigation',requestId})}
  catch(error){if(current.value.investigation?.id===requestId)dispatch({type:'fail_investigation',requestId})}
}
