// kod bota na wszystkich zebranych zdarzeniach: te same wyniki co niezależny program w Pythonie?
import fs from 'fs';import zlib from 'zlib';import {binance,wejsciePaj,wyjsciePaj} from '/home/claude/sygnal/serwer/bot-pajak.mjs';
const T0=1672531200000,E=[...JSON.parse(fs.readFileSync('G/peg_zd.json')),...JSON.parse(fs.readFileSync('G/nie_full.json')),...JSON.parse(fs.readFileSync('G/male.json'))],byl=new Set(),O=[];
for(const e of E){const k=e.m+e.i+e.zn,f=`peg/${e.m}_${e.i}.json.gz`;if(byl.has(k)||!fs.existsSync(f))continue;byl.add(k);const d=JSON.parse(zlib.gunzipSync(fs.readFileSync(f)));if(d.s.length<100||!d.t.length)continue;const tb=T0+e.i*3e5;
 const s=d.s.map(x=>[tb+x[0]*1000,x[1],x[2],x[3]]),kon=s.at(-1)[0]+1000;for(const b of d.b)if(tb+b[0]*1000+59e3>=kon)s.push([tb+b[0]*1000+59e3,b[4],b[4],b[4]]);
 const t=d.t.map(x=>({t:tb+x[0],p:x[1],q:x[2],s:x[3]})).sort((a,b)=>a.t-b.t),bn=binance(s),q=wejsciePaj(t,tb,e.zn,bn,e.bs,300);if(!q)continue;
 const p={zn:e.zn,ile:q.ile,cena:q.cena,t:q.t,od:q.t,zb:0,bs:e.bs};const x=wyjsciePaj(p,t,bn,Math.min(t.at(-1).t,q.t+3600e3));O.push({m:e.m,i:e.i,zn:e.zn,te:(q.t-tb)/1000,ce:q.cena,usd:q.ile*q.cena,r:x?x.zysk/(q.ile*q.cena)-q.op:null,cz:x?(x.t-q.t)/1000:null})}
fs.writeFileSync('G/porownaj.json',JSON.stringify(O));console.log('wejść',O.length);
