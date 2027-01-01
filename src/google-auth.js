// Only short-lived PKCE material crosses a reload. Session/provider tokens stay in memory.
export function googleStorage(storage, now=()=>Date.now()) {
 const memory=new Map(), prefix='policy-google-pkce:verifier';
 const verifier=key=>key.endsWith('-code-verifier');
 return {
  getItem(key){if(!verifier(key))return memory.get(key)||null;try{const x=JSON.parse(storage.getItem(prefix)||'null');if(x&&x.expires>now())return x.value;storage.removeItem(prefix);}catch{}return null;},
  setItem(key,value){if(!verifier(key)){memory.set(key,value);return;}storage.setItem(prefix,JSON.stringify({value,expires:now()+600000}));},
  removeItem(key){memory.delete(key);if(verifier(key))storage.removeItem(prefix);}
 };
}
export function callbackCode(raw, expected) {
 const url=new URL(raw),target=new URL(expected);
 if(url.protocol!==target.protocol||url.host!==target.host||url.pathname!==target.pathname||url.hash)throw Error('登入回傳網址不符，請重新登入');
 if(url.searchParams.has('error'))throw Error('Google 登入未完成，請重新登入');
 const code=url.searchParams.get('code');if(!code||code.length>4096||url.searchParams.has('access_token')||url.searchParams.has('refresh_token'))throw Error('登入回傳資料不完整，請重新登入');
 return code;
}
