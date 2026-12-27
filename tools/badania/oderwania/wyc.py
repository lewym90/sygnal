import json,glob,os,urllib.request,time
from concurrent.futures import ThreadPoolExecutor
P={x[0] for x in json.load(open('kr/instr.json'))}
K={os.path.basename(f)[:-5] for d in('dead','all') for f in glob.glob(d+'/*.json')}|{os.path.basename(f)[:-9].replace('1000','') for f in glob.glob('fund/*USDT.json')}
C=sorted(k for k in K if f'PF_{k}USD' not in P and k.isascii() and k.isalnum())
def one(m):
    for q in range(4):
        try:
            d=json.loads(urllib.request.urlopen(urllib.request.Request(f'https://futures.kraken.com/api/charts/v1/trade/PF_{m}USD/1d?from=1672531200',headers={'user-agent':'x'}),timeout=25).read());c=d.get('candles',[]);return (m,len(c),c[0]['time'],c[-1]['time']) if c else None
        except Exception as e:
            if getattr(e,'code',0) in(400,404):return None
            time.sleep(1+q)
R=[r for r in ThreadPoolExecutor(12).map(one,C) if r];print('sprawdzono',len(C),'wycofane kontrakty z historią',len(R));json.dump(R,open('G/wyc.json','w'))
import datetime as dt
f=lambda t:dt.datetime.utcfromtimestamp(t/1000).strftime('%y-%m');print([(m,n,f(a),f(b)) for m,n,a,b in R][:80])
