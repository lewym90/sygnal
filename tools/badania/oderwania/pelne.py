import numpy as np,json,os,urllib.request,time,datetime as dt,io,zipfile,sys
from concurrent.futures import ThreadPoolExecutor
T7=600000000;P=json.load(open('kr/instr.json'));now=int(time.time()*1000)
def kra(j):
    s,m,k=j;f=f'k5/{m}_{k}.npy'
    if os.path.exists(f):return 0
    a=k*T7//1000
    for q in range(6):
        try:d=json.loads(urllib.request.urlopen(urllib.request.Request(f'https://futures.kraken.com/api/charts/v1/trade/{s}/5m?from={a}&to={a+T7//1000-300}',headers={'user-agent':'x'}),timeout=30).read());break
        except Exception as e:
            if getattr(e,'code',0) in(400,404):d={};break
            time.sleep(1+2*q)
    else:return 0
    np.save(f,np.array([[c['time'],*(float(c[x]) for x in('open','high','low','close','volume'))] for c in d.get('candles',[])],np.float64));return 1
def bin(j):
    m,mo=j;f=f'b5/{m}_{mo}.npy'
    if os.path.exists(f):return 0
    for q in range(4):
        try:z=urllib.request.urlopen(f'https://data.binance.vision/data/spot/monthly/klines/{m}USDT/5m/{m}USDT-5m-{mo}.zip',timeout=60).read();break
        except Exception as e:
            if getattr(e,'code',0)==404:return 0
            time.sleep(2)
    else:return 0
    t=zipfile.ZipFile(io.BytesIO(z));import pandas as pd
    a=pd.read_csv(t.open(t.namelist()[0]),header=None,usecols=[0,1,2,3,4,7],dtype=str).apply(pd.to_numeric,errors='coerce').dropna().to_numpy(float);a[:,0]=np.where(a[:,0]>1e14,a[:,0]//1000,a[:,0]);np.save(f,a);return 1
if __name__=='__main__':
    J=[]
    for s,m,_,o,_2 in P:
        a=max(int(dt.datetime.fromisoformat(o.replace('Z','+00:00')).timestamp()*1000),1672531200000)
        J+=[(s,m,k) for k in range(a//T7,now//T7)]
    J.sort(key=lambda x:-x[2]);print('kraken',len(J),flush=True);t=time.time();n=0
    mies=[f'{y}-{q:02d}' for y in range(2023,2027) for q in range(1,13) if f'{y}-{q:02d}'<='2026-11']
    B=[(x[1],mo) for x in P for mo in mies if x[1].isascii()]
    with ThreadPoolExecutor(14) as a,ThreadPoolExecutor(10) as b:
        fb=[b.submit(bin,j) for j in B]
        for i,r in enumerate(a.map(kra,J)):
            if i%3000==0:print('k',i,round(time.time()-t),'b',sum(x.done() for x in fb),flush=True)
        print('KRAKEN GOTOWE',round(time.time()-t),flush=True)
    print('GOTOWE',round(time.time()-t))
