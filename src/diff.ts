export interface DiffLine {kind:"same"|"add"|"remove";text:string;}
// Exact line LCS with a bounded matrix; for huge files show changed span only.
export function diffLines(oldText:string,newText:string):DiffLine[]{
 const a=oldText.split("\n"),b=newText.split("\n");
 let prefix=0,suffix=0;
 while(prefix<a.length&&prefix<b.length&&a[prefix]===b[prefix])prefix++;
 while(suffix<a.length-prefix&&suffix<b.length-prefix&&a[a.length-1-suffix]===b[b.length-1-suffix])suffix++;
 const x=a.slice(prefix,a.length-suffix),y=b.slice(prefix,b.length-suffix);
 const out:DiffLine[]=a.slice(0,prefix).map(text=>({kind:"same",text}));
 if(x.length*y.length>250000){
  out.push(...x.map(text=>({kind:"remove" as const,text})),...y.map(text=>({kind:"add" as const,text})));
 }else{
  const dp=Array.from({length:x.length+1},()=>new Uint32Array(y.length+1));
  for(let i=x.length-1;i>=0;i--)for(let j=y.length-1;j>=0;j--)dp[i][j]=x[i]===y[j]?1+dp[i+1][j+1]:Math.max(dp[i+1][j],dp[i][j+1]);
  let i=0,j=0;while(i<x.length||j<y.length){
   if(i<x.length&&j<y.length&&x[i]===y[j]){out.push({kind:"same",text:x[i++]});j++;}
   else if(i<x.length&&(j===y.length||dp[i+1][j]>=dp[i][j+1]))out.push({kind:"remove",text:x[i++]});
   else out.push({kind:"add",text:y[j++]});
  }
 }
 if(suffix)out.push(...a.slice(a.length-suffix).map(text=>({kind:"same" as const,text})));
 return out;
}
