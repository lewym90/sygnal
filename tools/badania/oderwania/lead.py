import sys;sys.path.insert(0,'G')
from tsim import *
from collections import defaultdict
def fair(t,b,hl=900):
    n=len(b);p=np.full(n,np.nan);i=((t[:,0]-T0_)//1000).astype(int);ok=(i>=0)&(i<n);p[i[ok]]=t[ok,1]
    return p
def kan(m,D,th,win,lat,hold,wait=5):
    z=dane(m,D)
    if z is None:return None
    t,b=z;t0=int(dt.datetime.fromisoformat(D[0]+'T00:00:00+00:00').timestamp()*1000);b=pd.Series(b).ffill(limit=60).values.astype(float);n=len(b)
    mv=np.full(n,np.nan);mv[win:]=b[win:]/b[:-win]-1
    sek=((t[:,0]-t0)/1000);buy=t[:,3]>0;tb,pb=sek[buy],t[buy,1];ts_,ps=sek[~buy],t[~buy,1]
    R=[];nx=0
    for s in np.flatnonzero(np.abs(mv)>th):
        if s<nx:continue
        zn=np.sign(mv[s]);w=s+1+lat;(tt,pp)=(tb,pb) if zn>0 else (ts_,ps);i=np.searchsorted(tt,w)
        if i>=len(tt) or tt[i]>w+wait:continue
        e=pp[i];x=tt[i]+hold;(t2,p2)=(ts_,ps) if zn>0 else (tb,pb);j=np.searchsorted(t2,x)
        if j>=len(t2):continue
        # ile Kraken już zdążył pójść: ostatnia transakcja przed sygnałem
        k=np.searchsorted(sek,s+1-win)-1
        R.append((zn*(p2[j]/e-1),zn*(e/t[k,1]-1) if k>=0 else np.nan,t2[j]-x,s));nx=s+hold
    return R
M=json.load(open('G/tm.json'));D=okres('2026-12-08','2026-12-21')
if __name__=='__main__':
    for th,win in((.002,2),(.003,3),(.005,5),(.01,10),(.01,60),(.02,60)):
        for lat in(0,1,2):
            for hold in(10,60,300):
                R=[x for m in M for x in(kan(m,D,th,win,lat,hold) or [])]
                if len(R)>20:a=np.array(R);print(f'skok {th:.1%} w {win}s, opóźn. {lat}s, trzymaj {hold}s: n {len(a)} ({len(a)/14:.0f}/d) brutto {a[:,0].mean():+.3%} (med {np.median(a[:,0]):+.3%}) netto po 0,10% {a[:,0].mean()-.001:+.3%} trafne netto {(a[:,0]>.001).mean():.0%}')
