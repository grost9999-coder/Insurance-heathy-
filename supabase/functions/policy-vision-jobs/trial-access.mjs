// Fail closed while real-member photo/import QA is in progress.
export async function trialAccess(member) {
 try { const {data,error}=await member.rpc('is_platform_staff'); return !error && data===true; }
 catch { return false; }
}
