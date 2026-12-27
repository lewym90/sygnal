import sys;sys.path.insert(0,'G')
from ls import *
def rks(x,uni):
    z=np.where(uni&np.isfinite(x),x,np.nan);n=np.isfinite(z).sum(1,keepdims=True);q=np.argsort(np.argsort(np.where(np.isfinite(z),z,np.inf),1),1);return np.where(np.isfinite(z),(q+.5)/n-.5,0)
def uniw(K,minv=2e6):
    q=np.argsort(np.argsort(-np.where(ok0,v30,-np.inf),1),1);return ok0&(q<K)&(v30>minv)
def zl(uni,wagi):
    x=sum(w*rks(F[n],uni) for n,w in wagi.items());return np.where(uni,x,np.nan)
FU={'opłata za trzymanie 1d':-1,'opłata za trzymanie 3d':-1,'opłata za trzymanie 7d':-1}
MO={'siła wobec BTC 7d':1,'siła wobec BTC 14d':1,'zmiana 14d / zmienność':1,'zmiana 30d / zmienność':1}
def wynik(U,k,nm,od=200,pokaz=True):
    ob=np.abs(U-np.vstack([np.zeros((1,N)),U[:-1]])).sum(1);br=(U*r1).sum(1);fu=-(U*f1).sum(1);p=br+fu-ob*k;m=(np.arange(T)>od);q=p[m];R=rok[m];w=np.cumprod(1+q)
    sh=lambda z:z.mean()/z.std()*19.1
    if pokaz:print(f'{nm:42} Sharpe {sh(q):.2f} (do23 {sh(q[R<=2023]):.2f} 24+ {sh(q[R>=2024]):.2f}) rok {q.mean()*365:+.0%} [cena {br[m].mean()*365:+.0%} opłaty za trzym. {fu[m].mean()*365:+.0%} koszty {-ob[m].mean()*k*365:+.0%}] spadek {(w/np.maximum.accumulate(w)-1).min():.0%}',{int(t):round(float(np.prod(1+q[R==t])-1),2) for t in sorted(set(R))})
    return p
if __name__=='__main__':
    for K,k in((20,.0008),(30,.0008),(50,.0010),(100,.0012)):
        u=uniw(K)
        for nm,w in(('opłaty',FU),('siła',MO),('opłaty+siła',{**{a:-1/3 for a in FU},**{a:1/4 for a in MO}})):
            for h in(3,7,14):wynik(ls(zl(u,w),u,.2,h,k),k,f'{K} monet {nm} trzymanie {h}d')
