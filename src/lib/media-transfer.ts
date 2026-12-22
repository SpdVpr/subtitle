// A one-time File reference survives client navigation in this tab only.
// Never persist the media or put the file name in URLs or analytics.
let pending: {file:File; until:number}|undefined
let timer: ReturnType<typeof setTimeout>|undefined
export function passMedia(file:File,now=Date.now()) {
  clearTimeout(timer)
  pending={file,until:now+90_000}
  timer=setTimeout(()=>{pending=undefined},90_000)
}
export function takeMedia(now=Date.now()) {
  clearTimeout(timer)
  const item=pending
  pending=undefined
  if(item && now<item.until)return item.file
}
