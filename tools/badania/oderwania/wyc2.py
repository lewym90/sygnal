import sys;sys.path.insert(0,'G')
from pelne import *
W=json.load(open('G/wyc.json'))
def zakres(r):
    m=r[0]
    for q in range(4):
        try:d=json.loads(urllib.request.urlopen(urllib.request.Request(f'https://futures.kraken.com/api/charts/v1/trade/PF_{m}USD/1d?from=1672531200',headers={'user-agent':'x'}),timeout=25).read());break
        except Exception:time.sleep(1+q)
    else:return None
    v=[c['time'] for c in d['candles'] if float(c['volume'])>0];return (m,v[0],v[-1],len(v)) if len(v)>20 else None
Z=[z for z in ThreadPoolExecutor(12).map(zakres,W) if z];json.dump(Z,open('G/wyc_z.json','w'));kon=[z for z in Z if z[2]<now-20*86400000];print('z handlem',len(Z),'zakończone wcześniej',len(kon),'nadal handlowane (nieaktywne w spisie?)',len(Z)-len(kon),flush=True)
J=[(f'PF_{m}USD',m,k) for m,a,b,n in Z for k in range(a//T7,b//T7+1)];J.sort(key=lambda x:-x[2]);print('kraken',len(J),flush=True);t=time.time()
mies=lambda a,b:[f'{y}-{q:02d}' for y in range(2023,2027) for q in range(1,13) if time.strftime('%Y-%m',time.gmtime(a/1000))<=f'{y}-{q:02d}'<=min('2026-11',time.strftime('%Y-%m',time.gmtime(b/1000)))]
B=[(m,mo) for m,a,b,n in Z for mo in mies(a,b)]
with ThreadPoolExecutor(20) as a,ThreadPoolExecutor(8) as b:
    fb=[b.submit(bin,j) for j in B]
    for i,r in enumerate(a.map(kra,J)):
        if i%3000==0:print('k',i,round(time.time()-t),'b',sum(x.done() for x in fb),len(fb),flush=True)
print('GOTOWE',round(time.time()-t))
