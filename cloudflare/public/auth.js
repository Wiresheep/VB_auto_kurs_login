// Stretch the password in the browser to stay within Workers Free's CPU budget.
// This proof is password-equivalent: send only over HTTPS and never persist it in browser storage.
export const canonicalEmail=value=>String(value??'').trim().normalize('NFKC').toLowerCase();
export async function passwordProof(password,email,salt){
  const bytes=new TextEncoder(),key=await crypto.subtle.importKey('raw',bytes.encode(password),'PBKDF2',false,['deriveBits']);
  const result=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:bytes.encode('kursfenster/v1/'+salt+'/'+canonicalEmail(email))},key,256);
  return btoa(String.fromCharCode(...new Uint8Array(result))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
