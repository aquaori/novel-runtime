export function validBranchName(name:string){
 return /^[\p{L}\p{N}_-]{1,40}$/u.test(name)&&!["con","prn","aux","nul","com1","com2","com3","com4","com5","com6","com7","com8","com9","lpt1","lpt2","lpt3","lpt4","lpt5","lpt6","lpt7","lpt8","lpt9"].includes(name.toLowerCase());
}
