import fs from 'fs';import zlib from 'zlib';
const E=JSON.parse(fs.readFileSync('/home/claude/research/G/zdarz.json')),T0=1672531200000,M5=3e5,U=[...new Map(E.map(e=>[e.m+'_'+e.i,e])).values()];
const S={BTC:'XBT'},g=async u=>{for(let q=0;q<5;q++){try{const r=await fetch(u,{signal:AbortSignal.timeout(20000)});if(r.status===400||r.status===404)return null;if(!r.ok)throw 1;return await r.json()}catch{await new Promise(z=>setTimeout(z,1500*(q+1)))}}return undefined};
let n=0,bl=0;const l=[...U],t0=Date.now();
await Promise.all(Array.from({length:8},async()=>{for(let e;(e=l.pop());){const f=`/home/claude/research/min/${e.m}_${e.i}.json.gz`;if(!fs.existsSync(f)){const tb=T0+e.i*M5,B='https://data-api.binance.vision/api/v3/klines?symbol='+e.m+'USDT';
 const[k,s,b]=await Promise.all([g(`https://futures.kraken.com/api/charts/v1/trade/PF_${S[e.m]||e.m}USD/1m?from=${tb/1000-600}&to=${tb/1000+4200}`),g(B+`&interval=1s&startTime=${tb-60e3}&limit=1000`),g(B+`&interval=1m&startTime=${tb-600e3}&limit=80`)]);
 if(!k||s===undefined||b===undefined)bl++;else fs.writeFileSync(f,zlib.gzipSync(JSON.stringify({k:k.candles.map(x=>[(x.time-tb)/1000,+x.open,+x.high,+x.low,+x.close,+x.volume]),s:s&&s.map(x=>[(x[0]-tb)/1000,+x[1],+x[2],+x[3],+x[4]]),b:b&&b.map(x=>[(x[0]-tb)/1000,+x[1],+x[2],+x[3],+x[4],+x[7]])})))}
 n++;if(n%800===0)console.log(n,U.length,'błędów',bl,Math.round((Date.now()-t0)/1000)+'s')}}));console.log('GOTOWE',n,'błędów',bl,Math.round((Date.now()-t0)/1000)+'s');
