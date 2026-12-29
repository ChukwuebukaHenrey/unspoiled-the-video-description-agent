// @ts-check
/** Only this self-hosted interface has a movie transfer route. Fail closed. */
export const uploadEnabled=fetch('/transfer-policy',{redirect:'error',cache:'no-store'})
 .then(async response=>response.ok&&(await response.json()).uploads===true)
 .catch(()=>false)

export const disabledMessage='Movie uploads are off on this server. You can play a local file in the voice player without uploading it.'

/** @param {string} what */
export function confirmUpload(what){
 return confirm('Send '+what+' to the self-hosted server at '+location.origin+'? Only share media you have permission to send. Cancel to keep the file on this device.')
}
