import numpy as np,pandas as pd
from reg import *
D=przyg(*wczyt('btc'));c=D.p.values;mv=D.mv.values;ep=[(i,j) for i,j in epizody(D) if j]
print('MVRV ostatnio:',[(str(t.date()),round(v,3)) for t,v in D.mv.iloc[-28:].items()])
print('średnia cena zakupu USD',round(c[-2]/mv[-2]),'zł',round(c[-2]/mv[-2]*206824/49957))
print('okresy MVRV<1:');b=D.mv<1;g=(b!=b.shift()).cumsum()
for _,x in D[b].groupby(g[b]):
    if len(x)>=5:print(x.index[0].date(),x.index[-1].date(),len(x),'dni, cena',round(x.p.iloc[0],1),'min',round(x.p.min(),1))
def raty(pr,n,co):
    R=[]
    for i,j in ep:
        k=[q for q in range(i,j+1) if mv[q]<pr][::co][:n];u=[(q,1/n) for q in k];
        if len(k)<n:u.append((j,1-len(k)/n))
        sr=1/sum(b/c[q] for q,b in u);w=np.ones(j-i+1)
        for q,b in u:w[q-i:]+=b*(c[q:j+1]/c[q]-1)
        R.append((c[j]/sr-1,w.min()-1))
    return R
print('próg, rat, co ile dni -> przewaga nad sygnałem w 7 epizodach, najgorszy spadek')
for pr in(.8,.9,.95,1,1.05,1.1,1.2,1.4):
    for n,co in((10,7),(20,7),(30,7),(10,14)):
        R=raty(pr,n,co);print(pr,n,co,[f'{x:+.0%}' for x,_ in R],f'śr {np.mean([x for x,_ in R]):+.0%} gorsze {sum(x<-.005 for x,_ in R)} spadek {min(y for _,y in R):.0%}')
# czy to nie zasługa samych rat? losowe dni zamiast MVRV, tyle samo zakupów
rng=np.random.default_rng(0);R=np.mean([x for x,_ in raty(1,20,7)]);Z=[]
for _ in range(5000):
    s=[]
    for i,j in ep:
        n=min(20,len([q for q in range(i,j+1) if mv[q]<1][::7]));
        if j-i<8 or n==0:s.append(0);continue
        a=rng.integers(i,max(i+1,j-min(j-i-1,7*n)));k=[min(a+7*q,j) for q in range(n)];sr=1/(sum(1/20/c[q] for q in k)+(1-n/20)/c[j]);s.append(c[j]/sr-1)
    Z.append(np.mean(s))
print('średnia przewaga',f'{R:.1%}','losowy moment tych samych rat',f'{np.mean(Z):.1%}','szansa przypadku',np.mean(np.array(Z)>=R))
# zysk rok i 2 lata po zakupie przy MVRV<1 kontra zwykły dzień, osobno okresy
for h in(90,180,365,730):
    f=pd.Series(np.r_[c[h:]/c[:-h]-1,np.full(h,np.nan)],D.index);a=f[(D.mv<1)].dropna();print(h,'dni po dniu z MVRV<1: na plusie',f'{(a>0).mean():.0%}','środkowo',f'{a.median():+.0%}','najgorzej',f'{a.min():+.0%}','| każdy dzień od 2012',f'{(f["2012":].dropna()>0).mean():.0%}',f'{f["2012":].median():+.0%}');print('   wg lat:',a.groupby(a.index.year).median().round(2).to_dict())
