// grudzień 2026 (nieużyty w badaniach): cały tor bota na świeżych danych, wszystkie kontrakty, kod z serwera
import fs from 'fs';import {podejrzana,binance,wejsciePaj,wyjsciePaj,M5,PAJ} from '/home/claude/sygnal/serwer/bot-pajak.mjs';import {wszystkieKontrakty,swieceK,tasma} from '/home/claude/sygnal/serwer/kraken.mjs';
const A=Date.parse(process.argv[2]),Z=Math.min(Date.parse(process.argv[3]),Math.floor((Date.now()-5400e3)/M5)*M5),g=async u=>{for(let q=0;q<5;q++){try{const r=await fetch('https://data-api.binance.vision/api/v3/'+u,{signal:AbortSignal.timeout(20000)});if(r.status===400)return null;if(r.ok)return await r.json()}catch{}await new Promise(z=>setTimeout(z,2000*(q+1)))}throw new Error('binance')};
const naB=new Set((await g('ticker/price')).filter(x=>x.symbol.endsWith('USDT')).map(x=>x.symbol.slice(0,-4))),l=Object.keys(await wszystkieKontrakty()).filter(m=>naB.has(m));console.log('kontraktów',l.length);const O=[];let kand=0,swiec=0,bl=0;
await Promise.all(Array.from({length:8},async()=>{for(let m;(m=l.pop());)try{
 const k=new Map(),us=new Map(),b=new Map();for(let t=A-26*3600e3;t<Z;t+=1000*M5)for(const c of await swieceK(m,t,Math.min(Z,t+1000*M5)))if(c.v>0){k.set(c.t,[c.h,c.l,c.c]);us.set(c.t,c.v*c.c)}
 for(let t=A-26*3600e3;t<Z;t+=1000*M5)for(const c of await g(`klines?symbol=${m}USDT&interval=5m&limit=1000&startTime=${t}&endTime=${Math.min(Z,t+1000*M5)-1}`)||[])b.set(c[0],[+c[2],+c[3],+c[4]]);
 let sum=0;for(let t=A-24*3600e3;t<A;t+=M5)sum+=us.get(t)||0;
 for(let tb=A;tb<Z;tb+=M5){const ob=sum;sum+=(us.get(tb)||0)-(us.get(tb-288*M5)||0);if(ob<PAJ.minObrot)continue;swiec++;const d=podejrzana(k,b,tb);if(!d)continue;kand++;
  const H=tb+M5,s=[];for(let a=tb-70e3;a<H+PAJ.trzymaj;a+=1000e3)s.push(...(await g(`klines?symbol=${m}USDT&interval=1s&startTime=${a}&endTime=${a+1000e3-1}&limit=1000`)).map(x=>[x[0],+x[2],+x[3],+x[4]]));
  const T=await tasma(m,tb-10e3,H+PAJ.trzymaj+60e3),bn=binance(s);for(const zn of d.zn){const q=wejsciePaj(T,tb,zn,bn,d.bs,685);if(!q)continue;const p={zn,ile:q.ile,cena:q.cena,t:q.t,od:q.t,zb:0,bs:d.bs},x=wyjsciePaj(p,T,bn,q.t+PAJ.trzymaj+1);O.push({m,zn,t:q.t,usd:q.ile*q.cena,r:x.zysk/(q.ile*q.cena)-q.op,min:(x.t-q.t)/6e4})}}
 console.error(l.length,m,"kand",kand,"wejść",O.length);
}catch(e){bl++;console.log(m,e.message)}}));
O.sort((a,b)=>a.t-b.t);console.log('świec sprawdzonych',swiec,'podejrzanych',kand,'błędów',bl);for(const x of O)console.log(new Date(x.t+3600e3).toISOString().slice(5,16),x.m,x.zn>0?'na wzrost':'na spadek',`$${x.usd.toFixed(0)}`,(x.r*100).toFixed(2)+'%',x.min.toFixed(1)+' min');
console.log('razem',O.length,'na plusie',O.filter(x=>x.r>0).length,'średnio',(O.reduce((a,x)=>a+x.r,0)/O.length*100).toFixed(2)+'%','zysk przy zleceniu do 685$',O.reduce((a,x)=>a+x.r*x.usd,0).toFixed(1)+'$');fs.writeFileSync(process.argv[4],JSON.stringify(O));
