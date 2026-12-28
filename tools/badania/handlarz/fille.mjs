// każde możliwe kupno (0,3% pod kursem) z cechami z tej chwili i wynikiem później: szukam, które kupna są trujące
import fs from 'fs';import {wczytaj} from './mm.mjs';
const med=a=>{const s=[...a].sort((x,y)=>x-y);return s[s.length>>1]},ix=t=>Math.max(0,Math.min(86399,Math.floor(t))),dni=fs.readdirSync('rxtr').filter(d=>/^20/.test(d)&&fs.existsSync(`rxtr/${d}/bok`)&&d!=='2026-12-26').sort();
const M=[.003,.005,.008],O=[];
for(const d of dni){const D=wczytaj('rxtr',d),bs={v:1,l:[]};let nb=0;
 // wspólna różnica dolar–USDT w czasie
 const BS=new Float32Array(1440).fill(1);{let k=0;for(const[t,q,x]of D.Z){if(q.w!=='USD')continue;const u=q.B[ix(t-1)];if(!(u>0))continue;bs.l.push(x[1]/u);if(bs.l.length>300)bs.l.splice(0,100);if(++nb%50===0&&bs.l.length>30){bs.v=med(bs.l)}const m=Math.floor(t/60);while(k<=m)BS[k++]=bs.v}while(k<1440)BS[k++]=bs.v}
 for(const q of D.P){if(q.w!=='USD')continue;const B=q.B,T=q.T,r=[];let kup=null;const last={};
  for(let i=0;i<T.length;i++){const[t,c,ile,s]=T[i],u=B[ix(t-1)];if(!(u>0))continue;const b=BS[Math.floor(t/60)],zg=r.length>=8?med(r)-1:9;
   if(s<0&&t>3600&&t<79200&&Math.abs(zg)<=.012){const ck=Math.floor((t-2)/6)*6,F=B[ix(ck-1)]*b;
    for(const m of M){if(last[m]===ck)continue;let bid=F*(1-m);if(kup)bid=Math.min(bid,kup*(1-2e-4));if(!(c<bid*(1-1e-7)))continue;last[m]=ck;
     let pop=0,sel=0,npop=0,tk=1e6;for(let j=i-1;j>=0&&T[j][0]>t-10800;j--){const y=T[j],f=B[ix(y[0]-1)]*b;if(y[3]>0&&y[1]>f*1.002){pop+=y[1]*y[2];npop++;if(tk===1e6)tk=t-y[0]}else if(y[3]<0&&y[1]<f*(1-m))sel+=y[1]*y[2]}
     const a=h=>u/B[ix(t-1-h)]-1,e=h=>D.eth[ix(t-1)]/D.eth[ix(t-1-h)]-1;let hi=0,lo=1e18;for(let k=Math.max(0,t-3600|0);k<t-1;k+=20){const v=B[k];if(v>hi)hi=v;if(v<lo)lo=v}
     // wyjście: pierwsza późniejsza transakcja kupujących powyżej kurs+0,2%, w ciągu 4 h; inaczej od ręki
     let wy=null,tw=0;for(let j=i+1;j<T.length&&T[j][0]<t+14400;j++){const y=T[j];if(y[3]>0&&y[0]>t+8){const f=B[ix(Math.floor((y[0]-2)/6)*6-1)]*BS[Math.floor(y[0]/60)]*1.002;if(y[1]>f){wy=f;tw=y[0]-t;break}}}
     if(!wy){const z=ix(t+14400);wy=B[z]*BS[Math.floor(z/60)]*(1-.0039);tw=14400}
     const mk=h=>B[ix(t+h)]*BS[Math.floor(ix(t+h)/60)]/bid-1;
     O.push([d,q.m,m,Math.round(t),+(c*ile).toFixed(1),c/F-1,a(5),a(30),a(60),a(300),a(3600),a(21600),hi/lo-1,e(60),e(3600),e(21600),pop,npop,tk,sel,zg,wy/bid-1,tw,mk(60),mk(600),mk(3600),mk(14400)].map(v=>typeof v==='number'?+v.toPrecision(6):v))}}
   r.push(c/u/b);if(r.length>25)r.shift();if(s>0)kup=c}}
 console.log(d,O.length)}
fs.writeFileSync('rxtr/fille.json',JSON.stringify(O));
