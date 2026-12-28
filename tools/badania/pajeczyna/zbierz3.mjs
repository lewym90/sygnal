// niepewne świece: kurs Binance co sekundę + świece 1 min Krakena; zostają te, w których zlecenie x% od ceny sprzed 2 s MOGŁO się wypełnić
import fs from 'fs';
const E=JSON.parse(fs.readFileSync('G/nie_zd.json')),T0=1672531200000,M5=3e5,X=[.03,.04,.06],S={BTC:'XBT'};
const g=async u=>{for(let q=0;q<6;q++){try{const r=await fetch(u,{signal:AbortSignal.timeout(30000)});if(r.status===400||r.status===404)return null;if(r.status===429||r.status===418){await new Promise(z=>setTimeout(z,15000));continue}if(!r.ok)throw 1;return await r.json()}catch{await new Promise(z=>setTimeout(z,1500*(q+1)))}}return undefined};
const O=[];let n=0,bl=0,brak=0;const l=[...E],t0=Date.now();
await Promise.all(Array.from({length:12},async()=>{for(let e;(e=l.pop());){const tb=T0+e.i*M5;
 const[k,s]=await Promise.all([g(`https://futures.kraken.com/api/charts/v1/trade/PF_${S[e.m]||e.m}USD/1m?from=${tb/1000}&to=${tb/1000+299}`),g(`https://data-api.binance.vision/api/v3/klines?symbol=${e.m}USDT&interval=1s&startTime=${tb-10e3}&limit=310`)]);
 if(!k||!s){bl++}else if(s.length<200)brak++;else{const m={};for(const c of k.candles){if(!(+c.volume>0))continue;const a=(c.time-tb)/1000;let F=null;for(const z of s){const t=(z[0]-tb)/1000+1+2;if(t>=a-1&&t<a+61){const f=+z[4]*e.bs;F=F===null?f:e.zn>0?Math.max(F,f):Math.min(F,f)}}if(F===null)continue;const o=e.zn*(1-(e.zn>0?+c.low:+c.high)/F);m.o=Math.max(m.o??-9,o)}
  if((m.o??-9)>X[0])O.push({...e,o:m.o})}
 n++;if(n%4000===0)console.log(n,E.length,'zostaje',O.length,'błędów',bl,'brak',brak,Math.round((Date.now()-t0)/1000)+'s')}}));
fs.writeFileSync('G/nie_zd2.json',JSON.stringify(O));console.log('GOTOWE',n,'zostaje >3%',O.length,'>4%',O.filter(x=>x.o>.04).length,'>6%',O.filter(x=>x.o>.06).length,'błędów',bl,'brak',brak);
