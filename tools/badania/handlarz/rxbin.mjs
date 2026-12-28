// kurs Binance co sekundę dla monet i dni z rxtr/ -> Float32Array 86400 zamknięć
import fs from 'fs';import {execFile} from 'child_process';import {promisify} from 'util';const ex=promisify(execFile),sp=ms=>new Promise(r=>setTimeout(r,ms));
const P=JSON.parse(fs.readFileSync('rxtr/pary.json')),M=['EUR','BTC','ETH','USDC',...new Set(P.map(p=>p.split('/')[0]))];
const jeden=async(d,m)=>{const o=`rxtr/${d}/b_${m}.f32`;if(fs.existsSync(o)||fs.existsSync(o+'.brak'))return;const u=`https://data.binance.vision/data/spot/daily/klines/${m}USDT/1s/${m}USDT-1s-${d}.zip`,z=`/tmp/bz_${d}_${m}.zip`;
 for(let q=0;q<4;q++){try{const r=await fetch(u,{signal:AbortSignal.timeout(60000)});if(r.status===404){fs.writeFileSync(o+'.brak','');return}if(!r.ok)throw 1;fs.writeFileSync(z,Buffer.from(await r.arrayBuffer()));break}catch{await sp(1500*(q+1));if(q===3)return}}
 const{stdout}=await ex('unzip',['-p',z],{maxBuffer:3e7});fs.unlinkSync(z);const a=new Float32Array(86400).fill(NaN),t0=Date.parse(d+'T00:00:00Z');let i=0;while(i<stdout.length){let e=stdout.indexOf('\n',i);if(e<0)e=stdout.length;const f=stdout.slice(i,e).split(',',5);const t=+f[0]>1e14?+f[0]/1000:+f[0],k=Math.round((t-t0)/1000);if(k>=0&&k<86400)a[k]=+f[4];i=e+1}
 let l=NaN;for(let k=0;k<86400;k++){if(a[k]===a[k])l=a[k];else a[k]=l}fs.writeFileSync(o,Buffer.from(a.buffer))};
const dni=JSON.parse(fs.readFileSync('rxtr/dni.json'));
for(;;){const d=dni.find(d=>fs.existsSync(`rxtr/${d}/ok`)&&!fs.existsSync(`rxtr/${d}/bok`));if(!d){if(dni.every(d=>fs.existsSync(`rxtr/${d}/bok`)))break;await sp(5000);continue}
 const t0=Date.now(),l=[...M];await Promise.all(Array.from({length:5},async()=>{for(let m;(m=l.pop());)try{await jeden(d,m)}catch(e){console.log(d,m,e.message.slice(0,80))}}));fs.writeFileSync(`rxtr/${d}/bok`,'1');console.log(d,'monet',fs.readdirSync('rxtr/'+d).filter(x=>x.endsWith('.f32')).length,Math.round((Date.now()-t0)/1000)+'s')}
