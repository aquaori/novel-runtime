import {pinyin} from "pinyin-pro";
const normalize=(s:string)=>s.normalize("NFKC").toLowerCase().trim();
const compact=(s:string)=>s.replace(/[^a-z0-9]/gi,"").toLowerCase();
const cache=new Map<string,{full:string;initials:string}>();
function phonetics(s:string){
 let value=cache.get(s);
 if(!value){
  const syllables=pinyin(s,{toneType:"none",type:"array"});
  value={full:compact(syllables.join("")),initials:compact(syllables.map(w=>w[0]??"").join(""))};
  if(cache.size>=2048)cache.clear();
  cache.set(s,value);
 }
 return value;
}
export function commandMatches(label:string,detail:string,group:string,query:string){
 const q=normalize(query);
 if(!q)return true;
 const phrase=normalize([label,detail,group].join(" "));
 const tokens=q.split(/\s+/);
 const literal=(t:string)=>{
  if(phrase.includes(t))return true;
  let i=0;for(const char of phrase){if(char===t[i])i++;if(i===t.length)return true;}return false;
 };
 if(tokens.every(literal))return true;
 if(!/^[a-z0-9\s'-]+$/i.test(q))return false;
 const forms=[label,group,detail.slice(0,200)].map(phonetics);
 return tokens.every(t=>literal(t)||forms.some(({full,initials})=>full.includes(compact(t))||initials.includes(compact(t))));
}
