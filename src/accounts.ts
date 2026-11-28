import type {Registration,Session} from "./siwc.js";
export interface Profile {registration:Registration;session?:Session;}
export interface AccountVault {activeId?:string;profiles:Profile[];}
export function activate(vault:AccountVault,session:Session):AccountVault{
 const existing=vault.profiles.find(p=>p.registration.clientId===session.clientId);
 if(existing&&existing.registration.subject!==session.subject)throw new Error("Account identity mismatch");
 const registration:Registration={clientId:session.clientId,subject:session.subject,email:session.email,idToken:session.idToken};
 const profile={registration,session};
 return {activeId:session.clientId,profiles:[...vault.profiles.filter(p=>p.registration.clientId!==session.clientId),profile]};
}
export function clearActive(vault:AccountVault):AccountVault{
 return {activeId:undefined,profiles:vault.profiles.map(p=>p.registration.clientId===vault.activeId?{registration:{clientId:p.registration.clientId,subject:p.registration.subject,email:p.registration.email}}:p)};
}
