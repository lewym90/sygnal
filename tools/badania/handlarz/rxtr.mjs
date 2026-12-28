// transakcje Revolut X (tylko unijna księga, ze stroną) dla wybranych dni
import fs from 'fs';import zlib from 'zlib';
const B='https://revx.revolut.com/api/1.0/public/',sp=ms=>new Promise(r=>setTimeout(r,ms));let kol=Promise.resolve(),ost=0;
const kolej=()=>kol=kol.then(async()=>{const w=ost+560-Date.now();if(w>0)await sp(w);ost=Date.now()});
const f=async u=>{for(let q=0;q<9;q++){await kolej();try{const r=await fetch(B+u,{headers:{accept:'application/json'},signal:AbortSignal.timeout(20000)});if(r.status===429){await sp(4000);continue}if(r.status===400)return null;if(!r.ok)throw 1;return await r.json()}catch{await sp(1500*(q+1))}}return undefined};
const bn=new Set(JSON.parse(fs.readFileSync('gie/nazwy.json')).map(x=>x.slice(0,-4)));const tk=(await f('tickers?region=EEA')).data;
const SK=/^(USDC|USDT|EURC|EURI|DAI|PYUSD|RLUSD|USDG|USDS|FDUSD|TUSD|USD1|USDE|PAXG|XAUT|EURCV)$/;
const P=tk.filter(x=>/\/(USD|EUR)$/.test(x.symbol)&&bn.has(x.symbol.split('/')[0])&&!SK.test(x.symbol.split('/')[0])&&!/^(BTC|ETH)\//.test(x.symbol)&&+x.quote_volume_24h>3000).sort((a,b)=>b.quote_volume_24h-a.quote_volume_24h).map(x=>x.symbol);
const CI=new Set(JSON.parse(fs.readFileSync('rxtr/pary_cienkie.json')));for(let i=P.length-1;i>=0;i--)if(!CI.has(P[i]))P.splice(i,1);console.log('par',P.length,P.slice(0,12).join(' '));fs.writeFileSync('rxtr/pary.json',JSON.stringify(P));
const D=864e5,dz=Math.floor(Date.now()/D)*D,iso=t=>new Date(t).toISOString().slice(0,10),dni=[];for(let i=1;i<=7;i++)dni.push(iso(dz-i*D));
let s=7;const los=()=>(s=(s*1103515245+12345)%2147483648)/2147483648;const pul=[];for(let i=8;i<=360;i++)pul.push(iso(dz-i*D));while(pul.length&&dni.length<60)dni.push(pul.splice(Math.floor(los()*pul.length),1)[0]);
{const t=dni.slice(0,7),l=dni.slice(7),o=[t.shift()];while(l.length){o.push(...l.splice(0,3));if(t.length)o.push(t.shift())}dni.splice(0,dni.length,...o)}dni.splice(0,dni.length,...JSON.parse(fs.readFileSync('rxtr/dni_plan.json')));fs.writeFileSync('rxtr/dni.json',JSON.stringify(dni));console.log(dni.slice(0,20).join(' '));
for(const d of dni){const t0=Date.now(),a=Date.parse(d+'T00:00:00Z');fs.mkdirSync('rxtr/'+d,{recursive:true});let n=0,st=0;const l=P.filter(p=>!fs.existsSync(`rxtr/${d}/${p.replace('/','-')}.gz`)).reverse();
 await Promise.all(Array.from({length:4},async()=>{for(let p;(p=l.pop());){const y=p.replace('/','-'),w=[];let c=null,ok=true;for(let i=0;i<150;i++){const x=await f(`trades/all?symbol=${y}&region=EEA&start_date=${a}&end_date=${a+D}&limit=100`+(c?`&cursor=${encodeURIComponent(c)}`:''));if(!x){ok=x===null;break}st++;for(const z of x.data||[])w.push([z.timestamp,+z.price,+z.quantity,z.side==='buy'?1:-1,z.id.slice(0,8)]);c=x.metadata?.next_cursor;if(!c||(x.data||[]).length<100)break}
  if(ok){const u=[...new Map(w.map(z=>[z[4],z])).values()].map(z=>z.slice(0,4)).sort((x,y)=>x[0]-y[0]);n+=u.length;fs.writeFileSync(`rxtr/${d}/${y}.gz`,zlib.gzipSync(JSON.stringify(u)))}}}));
 fs.writeFileSync(`rxtr/${d}/ok`,'1');console.log(d,'transakcji',n,'stron',st,Math.round((Date.now()-t0)/1000)+'s')}
