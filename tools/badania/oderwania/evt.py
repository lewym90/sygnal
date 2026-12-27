import sys;sys.path.insert(0,'G')
from kf import *
from tick import g
import json,os
from concurrent.futures import ThreadPoolExecutor
sy={x[1]:x[0] for x in json.load(open('kr/instr.json'))};sy.update({z[0]:f'PF_{z[0]}USD' for z in json.load(open('G/wyc_z.json')) if z[0] not in sy})
def one(j):
    m,t=j;f=f'ev/{m}_{t}.npy'
    if os.path.exists(f):return 0
    a=t-2000;b=t+66*60000;R=[];tok=None
    for _ in range(12):
        x=g(f'https://futures.kraken.com/api/history/v3/market/{sy[m]}/executions?count=1000&sort=asc&since={a}&before={b}'+(f'&continuationToken={tok}' if tok else ''))
        if x is None:break
        for e in x.get('elements',[]):
            q=e['event'].get('Execution',{}).get('execution')
            if q:R.append((q['timestamp'],float(q['price']),float(q['quantity']),1. if q['takerOrder']['direction']=='Buy' else -1.,1. if q['takerOrder'].get('orderType')in('Liquidation','liquidation') else 0.))
        tok=x.get('continuationToken')
        if not tok or len(x.get('elements',[]))<1000:break
    np.save(f,np.array(R,float).reshape(-1,5));return 1
if __name__=='__main__':
    D=pd.read_pickle('G/kzp2.pkl');T=D[D.p.notna()&(np.exp(D.lv)>5e5)];a=T[T.K==12].copy();a['wer']='prosty';b=plytki(T,.015,8).copy();b['wer']='filtr';x=pd.concat([a,b]);x.to_pickle('G/x7.pkl');print('prosty',len(a),'filtr',len(b));x=x.sample(frac=1,random_state=1);J=[(m,int(t)) for m,t in zip(x.m,x.t)];J=list(dict.fromkeys(J));print('zdarzeń',len(J),flush=True);import time;t0=time.time();n=0
    for i,r in enumerate(ThreadPoolExecutor(24).map(one,J)):
        if i%300==299:print(i+1,round(time.time()-t0),flush=True)
    print('GOTOWE',round(time.time()-t0))
