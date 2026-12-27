import sys;sys.path.insert(0,'G')
import szyb,numpy as np,pandas as pd,ctypes,json,glob
from szyb import *
z=np.load('G/hk.npz');O,H,L,C,V=z['A'];S=z['S'];T,N=C.shape
C=pd.DataFrame(C).ffill(limit=3).values.astype(np.float32);d=pd.to_datetime(1672531200000+np.arange(T)*3600000,unit='ms');rok=d.year.values;b=list(S).index('BTC')
for k,v in dict(O=O,H=H,L=L,C=C,V=V,S=S,T=T,N=N,d=d,rok=rok).items():setattr(szyb,k,v)
v24=su(V,24);Z={k:lg(k) for k in(1,4,24,72)};wiek=np.cumsum(np.isfinite(H),0);e=pd.Series(C[:,b]).ewm(span=4800,adjust=False).mean().values;bessa=C[:,b]<e
zl=np.array([s.rstrip('†') in('USDC','USDT','PAXG','XAUT','EUR','GBP','LUNA','LUNA2') for s in S]);ok=(v24>5e5)&(wiek>24*7)&~zl&np.isfinite(C)
# opłaty za trzymanie z Krakena (ostatni rok), godzinowo
Fh=np.full((T,N),np.nan,np.float32)
import datetime as dt
for j,s in enumerate(S):
    f=f'kr/PF_{"XBT" if s=="BTC" else s}USD.json'
    try:x=json.load(open(f))['f']
    except Exception:continue
    for t,r in x:
        i=int((dt.datetime.fromisoformat(t.replace('Z','+00:00')).timestamp()*1000-1672531200000)//3600000)
        if 0<=i<T:Fh[i,j]=r
FC=np.cumsum(np.nan_to_num(Fh),0)
def krotka(I,J,cel,stop,g,koszt=.003): # sprzedaż po zamknięciu godziny; najpierw stop
    r=np.zeros(len(I));q=np.zeros(len(I),int)
    for e,(i,j) in enumerate(zip(I,J)):
        c0=C[i,j];h=H[i+1:i+1+g,j];l=L[i+1:i+1+g,j];c=C[i+1:i+1+g,j];s=np.flatnonzero(h>=c0*(1+stop));t=np.flatnonzero(l<=c0*(1-cel)) if cel else [];a=s[0] if len(s) else 10**6;bb=t[0] if len(t) else 10**6
        if a<=bb and a<10**6:r[e]=-stop-.005;q[e]=a+1
        elif bb<10**6:r[e]=cel;q[e]=bb+1
        else:
            f=np.flatnonzero(np.isfinite(c));k=f[-1] if len(f) else 0;r[e]=-(c[k]/c0-1) if len(f) else 0;q[e]=k+1
    return r-koszt,q
if __name__=='__main__':
    import sz3;
    for k,v in dict(C=C,H=H,L=L,T=T,d=d,rok=rok,S=S).items():setattr(sz3,k,v)
    W={'+10%/1h':Z[1]>.1,'+5–10%/1h':(Z[1]>.05)&(Z[1]<=.1),'+20%/24h':Z[24]>.2,'+10–20%/24h':(Z[24]>.1)&(Z[24]<=.2),'-20%/24h sama (BTC>-3%)':(Z[24]<-.2)&(Z[24][:,[b]]>-.03)}
    for nm,m in W.items():
        I,J=zdarz(m&ok,24)
        for cel,st,g in((0,9,24),(0,9,48),(0,.15,48),(.1,.15,48),(0,.3,72)):
            r,q=krotka(I,J,cel,st,g);x=(FC[np.minimum(I+q,T-1),J]-FC[I,J]);w=d[I]>=pd.Timestamp('2025-12-20');sz3.konto(I,J,r,q,10,f'SPRZEDAŻ {nm} cel {cel} stop {st} do {g}h (opłaty 2026: {x[w].mean():+.2%})',zn=-1)
