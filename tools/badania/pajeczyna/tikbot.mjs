// dokładnie ta sama logika co bot na serwerze, na zapisie transakcji
import fs from 'fs';import zlib from 'zlib';import {wejscie,wyjscie,ODER} from '/home/claude/sygnal/serwer/bot-oder.mjs';
const E=JSON.parse(fs.readFileSync('G/zdarz2.json')),T0=1672531200000,M5=3e5,KW=+process.argv[2]||1000,LAT=+(process.argv[3]||3000),kat=process.argv[4]||'ev';ODER.opozn=LAT;
const npy=f=>{const b=fs.readFileSync(f),h=b.readUInt16LE(8),a=new Float64Array(b.buffer.slice(b.byteOffset+10+h,b.byteOffset+b.length)),w=[];for(let i=0;i<a.length;i+=5)w.push({t:a[i],p:a[i+1],q:a[i+2],s:a[i+3]});return w.sort((x,y)=>x.t-y.t)};
let C={},ost='';const O=[];
for(const e of E){const tb=T0+e.i*M5,f=`ev/${e.m}_${tb}.npy`;if(!fs.existsSync(f))continue;if(ost!==f){C.t=npy(f);const d=JSON.parse(zlib.gunzipSync(fs.readFileSync(`min/${e.m}_${e.i}.json.gz`)));C.s=d.s;C.n1=C.t.at(-1)?.t-tb;ost=f}
 const q=wejscie(C.t,tb,e.zn,e.C,e.d,KW);const o={ix:e.ix};if(q&&C.s){const p={m:e.m,zn:e.zn,ile:q.ile,cena:q.cena,tp:q.cena*(1+e.zn*ODER.cel*e.d),t:q.t,od:q.t,zb:0};const x=wyjscie(p,C.t,q.t+ODER.trzymaj+1);
  const B=T=>{let c=null;for(const z of C.s){if(tb+z[0]*1000+1000<=T)c=z[4];else break}return c};
  if(x)Object.assign(o,{te:(q.t-tb)/1000,cena:q.cena,usd:q.ile*q.cena,rt:x.zysk/(q.ile*q.cena)-q.op,czas:!!x.czas,tx:(x.t-tb)/1000,wzgl:q.op>.0003?'taker':'maker',b1:B(q.t-1000),b3:B(q.t-3000),bz:B(tb-1),h0:null})}
 O.push(o)}
fs.writeFileSync('G/tikbot.json',JSON.stringify(O));console.log(O.length,'weszło',O.filter(x=>x.rt!=null).length);
