import {type CheckoutInfo,type CheckoutStep,checkoutMarker} from './checkout'
import {flush,track} from './client'
const key='subtitlebot.checkout-progress.v1'
export function checkoutEvent(data:CheckoutInfo,stage:CheckoutStep){
  try{track('payment_step',{...data,stage});flush()}catch{/* Payment never depends on analytics. */}
}
export function saveReturn(data:CheckoutInfo,uid:string,w:Window=window){
  try{w.sessionStorage.setItem(key,JSON.stringify({...data,uid,at:Date.now()}))}catch{}
}
export function returning(uid:string,stage:CheckoutStep){
  try{
    const data=checkoutMarker(sessionStorage.getItem(key),uid)
    if(!data)return
    if(['confirmed','cancel','unload_back'].includes(stage))sessionStorage.removeItem(key)
    checkoutEvent(data,stage)
    return data
  }catch{}
}
export function onCheckoutReturn(uid:string, ask:(info:CheckoutInfo)=>void){
  function returned(stage:'cancel'|'unload_back'){
    const info=returning(uid,stage)
    if(info)ask(info)
  }
  const search=new URLSearchParams(location.search)
  if(search.get('cancelled')==='1'&&/\/(success|buy-credits|translate)\/?$/.test(location.pathname)){
    returned('cancel')
  }
  if(/\/success\/?$/.test(location.pathname))return
  const back=()=>returned('unload_back')
  if((performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined)?.type==='back_forward')back()
  function show(e:PageTransitionEvent){if(e.persisted)back()}
  window.addEventListener('pageshow',show)
  return ()=>window.removeEventListener('pageshow',show)
}
export function watchDeparture(info:CheckoutInfo){
  const left=()=>checkoutEvent(info,'departed')
  window.addEventListener('pagehide',left,{once:true})
  const timer=setTimeout(()=>window.removeEventListener('pagehide',left),30000)
  return ()=>{clearTimeout(timer);window.removeEventListener('pagehide',left)}
}
export async function createSession(request:(path:string,init:RequestInit)=>Promise<Response>,body:string,onRetry:()=>void){
  for(let n=0;;n++){
    const controller=new AbortController()
    const timer=setTimeout(()=>controller.abort(),15000)
    try{
      const response=await request('/api/stripe/credit-checkout',{method:'POST',headers:{'Content-Type':'application/json'},body,signal:controller.signal})
      if(response.status>=500&&n===0){onRetry();continue}
      if(!response.ok)throw Error('checkout')
      return await response.json()
    }catch(error){
      if(n || !(error instanceof TypeError || controller.signal.aborted))throw error
      onRetry()
    }finally{clearTimeout(timer)}
  }
}
