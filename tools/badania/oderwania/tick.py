import json,urllib.request,time,os,sys,io,zipfile,numpy as np,datetime as dt,gzip
from concurrent.futures import ThreadPoolExecutor
def g(u,raw=False):
    for q in range(6):
        try:
            r=urllib.request.urlopen(urllib.request.Request(u,headers={'user-agent':'x','accept-encoding':'gzip'}),timeout=60);b=r.read()
            if r.headers.get('content-encoding')=='gzip':b=gzip.decompress(b)
            return b if raw else json.loads(b)
        except Exception as e:
            if getattr(e,'code',0) in(400,404):return None
            time.sleep(1.5+2*q)
def kra(j):
    s,m,d=j;f=f'tk/{m}_{d}.npy'
    if os.path.exists(f):return 0
    a=int(dt.datetime.fromisoformat(d+'T00:00:00+00:00').timestamp()*1000);b=a+86400000;R=[];tok=None;t=a
    for _ in range(400):
        x=g(f'https://futures.kraken.com/api/history/v3/market/{s}/executions?count=1000&sort=asc&since={a}&before={b}'+(f'&continuationToken={tok}' if tok else ''))
        if x is None:break
        for e in x.get('elements',[]):
            q=e['event'].get('Execution',{}).get('execution')
            if q:R.append((q['timestamp'],float(q['price']),float(q['quantity']),1. if q['takerOrder']['direction']=='Buy' else -1.,float(q.get('markPrice') or 0)))
        tok=x.get('continuationToken')
        if not tok or len(x.get('elements',[]))<1000:break
    np.save(f,np.array(R,float).reshape(-1,5));return len(R)
def bi(j):
    s,m,d=j;f=f'ts/{m}_{d}.npy'
    if os.path.exists(f):return 0
    b=g(f'https://data.binance.vision/data/spot/daily/klines/{m}USDT/1s/{m}USDT-1s-{d}.zip',True)
    if not b:return 0
    z=zipfile.ZipFile(io.BytesIO(b));import pandas as pd;a=pd.read_csv(z.open(z.namelist()[0]),header=None,usecols=[0,2,3,4]).to_numpy(float);t=np.where(a[:,0]>1e14,a[:,0]//1000,a[:,0]);t0=int(dt.datetime.fromisoformat(d+'T00:00:00+00:00').timestamp()*1000)
    o=np.full((86400,3),np.nan,np.float32);i=((t-t0)//1000).astype(int);ok=(i>=0)&(i<86400);o[i[ok]]=a[ok][:,1:4];np.save(f,o);return 1
if __name__=='__main__':
    P=json.load(open('kr/instr.json'));M=json.load(open('G/tm.json'));sy={x[1]:x[0] for x in P};d0,d1=sys.argv[1:3];D=[];a=dt.date.fromisoformat(d0)
    while a<=dt.date.fromisoformat(d1):D.append(str(a));a+=dt.timedelta(1)
    J=[(sy[m],m,d) for d in D for m in M];t=time.time()
    with ThreadPoolExecutor(14) as A,ThreadPoolExecutor(8) as B:fb=[B.submit(bi,j) for j in J];n=sum(A.map(kra,J));[x.result() for x in fb]
    print(d0,d1,'transakcji',n,round(time.time()-t),'s',flush=True)
