import numpy as np,pandas as pd
from reg import *
D=przyg(*wczyt('btc'));c=D.p.values;e=D.e.values;mv=D.mv.shift(1).values;S=D.sig.values;n=len(c);e50=D.p.ewm(span=50,adjust=False).mean().values;e20=D.p.ewm(span=20,adjust=False).mean().values;l100=D.p.shift(1).rolling(100).min().values
F=.001
def gra(kup,wyj,od,do=None,syg=True,pr=1.,rat=20):
    """kup: czy kupuje raty przy MVRV<pr; syg: czy dokupuje resztą na sygnale KUP; wyj: zasada wyjścia"""
    i0=D.index.searchsorted(od);i1=n if do is None else D.index.searchsorted(do);g,b=1.,0.;byl=False;ost=-99;W=[];porcja=0;szcz=0;tr=0
    for i in range(i0,i1):
        w=g+b*c[i]
        if b>0:
            if c[i]>e[i] and S[i]:byl=True
            szcz=max(szcz,mv[i])
            sp={'pod EMA200':byl and c[i]<e[i]*.98,'pod EMA50 i EMA20<EMA50':byl and c[i]<e50[i] and e20[i]<e50[i],'dołek 100 dni':byl and c[i]<l100[i],'MVRV>2,5':mv[i]>2.5,'MVRV>2 potem <0,85 szczytu':szcz>2 and mv[i]<szcz*.85,'nigdy':False}[wyj]
            if sp:g+=b*c[i]*(1-F);b=0;byl=False;porcja=0;szcz=0;tr+=1
        if kup and mv[i]<pr and i-ost>=7 and g>1e-9 and c[i]<e[i]:
            if porcja==0 or b==0:porcja=w/rat
            k=min(g,porcja);g-=k;b+=k*(1-F)/c[i];ost=i
        if syg and S[i] and g>.01*w:b+=g*(1-F)/c[i];g=0;byl=True
        W.append(g+b*c[i])
    W=np.array(W);l=len(W)/365;return W[-1]**(1/l)-1,(W/np.maximum.accumulate(W)-1).min(),W[-1],tr
for od,do in(('2012-01-01',None),('2015-01-01',None),('2018-01-01',None),('2022-01-01',None)):
    i0=D.index.searchsorted(od);l=(n-i0)/365;h=c[i0:]/c[i0];print(f'\nod {od}: trzymanie {h[-1]**(1/l)-1:+.0%}/rok, spadek {(h/np.maximum.accumulate(h)-1).min():.0%}')
    for w in('pod EMA200','pod EMA50 i EMA20<EMA50','dołek 100 dni','MVRV>2,5','MVRV>2 potem <0,85 szczytu'):
        print(f'  {w:28}',*[f'{nm}: {r[0]:+.0%}/rok spadek {r[1]:.0%}' for nm,r in(('sam sygnał',gra(0,w,od,do)),('dołek+sygnał',gra(1,w,od,do)),('sam dołek',gra(1,w,od,do,syg=False)))],sep=' | ')
print('czułość (pod EMA200, od 2015, dołek+sygnał):',{(pr,r):tuple(round(x,2) for x in gra(1,'pod EMA200','2015-01-01',pr=pr,rat=r)[:2]) for pr in(.85,.95,1,1.05,1.1) for r in(10,20,30)})
