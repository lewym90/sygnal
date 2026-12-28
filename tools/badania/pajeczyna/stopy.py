import numpy as np,pandas as pd
def wynik(D,X,cel=.8,stop=None,mnoz=None,bars=12,maker=.0002,taker=.0005,posl=.0008,sl=.25):
    n=len(D);d=D.d.values;tp=cel*d;st=np.full(n,np.inf) if stop is None and mnoz is None else (np.full(n,stop) if mnoz is None else mnoz*d if stop is None else np.minimum(stop,mnoz*d))
    r=np.full(n,np.nan);kon=np.full(n,bars);last=X[:,0,2].copy();last[~np.isfinite(last)]=0;mae=np.zeros(n)
    for j in range(bars+1):
        w=np.isnan(r);h,l,c=X[:,j,0],X[:,j,1],X[:,j,2];ma=np.isfinite(c)
        s=w&ma&(l<=-st);r[s]=-st[s]-sl*(-st[s]-l[s])-taker-maker;kon[s]=j       # najpierw stop, potem cel (ostrożnie)
        w=np.isnan(r);mae=np.where(w&ma,np.minimum(mae,l),mae);mae=np.where(s,r,mae)
        if j: t=w&ma&(h>tp+.0003);r[t]=tp[t]-2*maker;kon[t]=j
        last=np.where(np.isnan(r)&ma,c,last)
    w=np.isnan(r);r[w]=last[w]-maker-taker-posl;return r,kon,mae
if __name__=='__main__':
    D=pd.read_pickle('G/sc.pkl');X=np.load('G/sc.npy').astype(float)
    ok=(D.v24>5e5).values
    for K in(8,10,12,16):
        w=ok&(D.K==K).values;d=D[w];x=X[w];a=(d.rok<=2024).values
        print(f'== K {K}: {w.sum()} transakcji')
        for nm,kw in [('bez stopu',{}),*[(f'stop {s:.0%}',{'stop':s}) for s in(.05,.08,.12,.16,.2,.3)],*[(f'stop {m}x odległość',{'mnoz':m}) for m in(.5,1,1.5,2,3)],('cel .5',{'cel':.5}),('cel 1',{'cel':1.}),('6 świec',{'bars':6}),('3 świece',{'bars':3})]:
            r,k,mae=wynik(d,x,**kw);print(f'  {nm:18s} do24 {r[a].mean():+.2%}  od25 {r[~a].mean():+.2%}  traf {(r>0).mean():.0%} najg {r.min():+.0%}  1% najgorszych {np.quantile(r,.01):+.0%} zysk/ryzyko {r.mean()/r.std():.3f}  MAE1% {np.quantile(mae,.01):+.0%}')
