import sys;sys.path.insert(0,'G')
import numpy as np,pandas as pd,warnings;warnings.filterwarnings('ignore')
from sklearn.ensemble import HistGradientBoostingRegressor
FE='d R r1z r3z r12z r72z r288z b1z b3z b12z b72z b288z xr1 xr3 xr12 xr72 xr288 bR prem vs lv Rrel tlok godz K zn'.split()
def ucz(D,od='2024-01-01',krok=91):
    D['p']=np.nan
    for a in pd.date_range(od,'2026-12-28',freq=f'{krok}D'):
        tr=D[D.dt<a-pd.Timedelta('1D')];te=(D.dt>=a)&(D.dt<a+pd.Timedelta(f'{krok}D'))
        if not te.any():continue
        y=tr.r.clip(-.12,.12);D.loc[te,'p']=np.mean([HistGradientBoostingRegressor(max_depth=3,learning_rate=.03,max_iter=200,min_samples_leaf=150,l2_regularization=20,max_features=.5,random_state=i).fit(tr[FE],y).predict(D.loc[te,FE]) for i in range(4)],0)
    return D
def plytki(T,pr,Kmin=6):return T[(T.p>pr)&(T.K>=Kmin)].sort_values(['t','m','zn','K']).drop_duplicates(['t','m','zn'],keep='first')
def port(E,m,g=0.,pok=True,nm='',ile_min=0,d0=None,d1=None,wag=None):
    E=E.sort_values(['t','p'],ascending=[True,True]) if 'p' in E else E.sort_values('t');akt=[];dn={};R=[];X=[]
    for q,(t,t2,r,s) in enumerate(zip(E.t.values,E.t2.values,E.r.values,E.m.values)):
        akt=[a for a in akt if a[0]>t]
        if len(akt)>=m or any(a[1]==s for a in akt):continue
        akt.append((t2,s));d=int(t2//864e5);dn[d]=dn.get(d,0)+(r-g)/m;R.append(r-g);X.append(q)
    a=int(pd.Timestamp(d0 or '2024-01-01').value//864e11);b=int(pd.Timestamp(d1 or '2026-12-26').value//864e11);ds=np.arange(a,b);q=np.array([max(dn.get(int(x),0),-.95) for x in ds]);w=np.cumprod(1+q);y=pd.to_datetime(ds,unit='D');dd=(w/np.maximum.accumulate(w)-1).min();ms=pd.Series(1+q,y).groupby(y.to_period('M')).prod()-1
    if pok:print(f'{nm:46} {len(R)/len(ds):4.2f}/d śr {np.mean(R):+.2%} traf {np.mean(np.array(R)>0):.0%} Sh {q.mean()/q.std()*19.1:4.1f} spadek {dd:.0%} lata {[f"{np.prod(1+q[y.year==k])-1:+.0%}" for k in sorted(set(y.year))]} mies+ {(ms>0).mean():.0%} med.mies {ms.median():+.1%} najg {ms.min():+.0%}')
    return pd.Series(q,y),E.iloc[X]
if __name__=='__main__':
    D=ucz(pd.read_pickle('G/kz.pkl'));D.to_pickle('G/kzp.pkl');T=D[D.p.notna()]
    print('korelacja prognozy z wynikiem',T[['p','r']].corr('spearman').iloc[0,1].round(3),{(zn,K):round(x[['p','r']].corr('spearman').iloc[0,1],2) for (zn,K),x in T.groupby(['zn','K'])})
    x=T[T.K==10];print('K10 wg piątych części prognozy',[f'{g.r.mean():+.2%}' for _,g in x.groupby(pd.qcut(x.p,5))])
    for g in(0,.002):
        for K in(10,16):port(T[T.K==K],3,g,nm=f'bez filtra K{K}, 3 miejsca, gorsze o {g:.1%}')
        for pr in(.002,.005,.01):
            for m in(1,3,5):port(plytki(T,pr),m,g,nm=f'FILTR>{pr:.1%} obie strony, miejsc {m}, g {g:.1%}')
        for zn in(1,-1):port(plytki(T[T.zn==zn],.005),3,g,nm=f'FILTR>0,5% {"kupno" if zn>0 else "sprzedaż"}, miejsc 3, g {g:.1%}')
