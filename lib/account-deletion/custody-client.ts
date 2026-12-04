import 'server-only';

export const automaticCustodyEnabled = () => process.env.ACCOUNT_DELETION_AUTOMATED_ENABLED === 'true';

export async function retainAutomaticCase(caseId:string,nonceHash:string){
 const endpoint=process.env.ACCOUNT_DELETION_CUSTODY_URL;
 const token=process.env.ACCOUNT_DELETION_CUSTODY_TOKEN;
 if(!endpoint||!token)throw Error('Automatic custody unavailable');
 const url=new URL(endpoint);
 if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw Error('Invalid custody endpoint');
 const response=await fetch(url,{method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000),
  headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({caseId,nonceHash})});
 if(response.status!==204)throw Error('Custody acknowledgement unavailable');
}
