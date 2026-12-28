# „Pajęczyna”: zlecenia czekają x% od uczciwej ceny (Binance × typowa różnica giełd), aktualizowane co sekundę z opóźnieniem; rozliczenie na taśmie Krakena
import json,gzip,os,sys
import numpy as np,pandas as pd
T0=1672531200000;MK,TK=.0002,.0005
def wcz(m,i):
    d=json.load(gzip.open(f'peg/{m}_{i}.json.gz'));t=np.array(d['t'],float).reshape(-1,4);t=t[np.argsort(t[:,0],kind='stable')];return t,np.array(d['k'],float).reshape(-1,6),np.array(d['s'],float).reshape(-1,4),np.array(d['b'],float).reshape(-1,5),d['ucieto']
def fair(s,b,bs): # funkcja: uczciwa cena znana w chwili T (s): zamknięcie ostatniej zakończonej sekundy; poza zakresem 1 s: zamknięcia minutowe
    kon=np.r_[s[:,0]+1,b[b[:,0]+60>s[-1,0]+1,0]+60];c=np.r_[s[:,3],b[b[:,0]+60>s[-1,0]+1,4]]*bs
    return lambda T:c[np.maximum(np.searchsorted(kon,T,side='right')-1,0)]
def graj(e,x=.03,y=.0,op=2.,trz=1800,usd=300.,dane=None,lat_wy=2.):
    t,k,s,b,_=dane or wcz(e.m,e.i);zn=e.zn
    if len(s)<100 or len(t)==0:return None
    F=fair(s,b,e.bs);T=t[:,0]/1000;P=t[:,1];Q=t[:,2];S=t[:,3]
    w=(T>=0)&(T<300);L=F(T-op)*(1-zn*x);prz=w&(zn*(P/L-1)<-1e-6)&(S==-zn)
    j=np.flatnonzero(prz)
    if not len(j):return None
    j0=j[0];te=T[j0];ce=L[j0];q=min(usd/ce,Q[prz&(T<te+30)].sum());odch=zn*(1-P[j0]/F(te-op))
    # wyjście: zlecenie po uczciwej cenie × (1 − zn·y), też aktualizowane; musi przejść wolumen
    U=F(T-lat_wy)*(1-zn*y);po=(T>te+1)&(T<te+trz)&(S==zn)&(zn*(P/U-1)>1e-6);kum=0
    for a in np.flatnonzero(po):
        kum+=Q[a]
        if kum>=q:return te,ce,q*ce,zn*(U[a]/ce-1)-2*MK,T[a]-te,'cel',odch
    # po taśmie (15 min po świecy) dalej świece 1 min
    Tk=1200. if T[-1]<1200 else T[-1]
    for a in k[(k[:,0]>=Tk-0)&(k[:,0]<te+trz)&(k[:,5]>0)]:
        u=F(a[0]-lat_wy)*(1-zn*y)
        if (a[2]>u*1.0003 if zn>0 else a[3]<u*.9997):return te,ce,q*ce,zn*(u/ce-1)-2*MK,a[0]-te,'cel',odch
    z=k[(k[:,0]<te+trz)&(k[:,5]>0)];c=z[-1,4] if len(z) and z[-1,0]>te else P[T<te+trz][-1]
    return te,ce,q*ce,zn*(c/ce-1)-MK-TK-.001,trz,'czas',odch
if __name__=='__main__':
    E=pd.read_json('G/peg_zd.json');E=E[[os.path.exists(f'peg/{m}_{i}.json.gz') for m,i in zip(E.m,E.i)]];print('zdarzeń',len(E),flush=True)
    DN={};
    for m,i in set(zip(E.m,E.i)):DN[m,i]=wcz(m,i)
    W=[]
    for x in(.02,.03,.04,.06):
        for y in(0,.005,.01):
            for trz in(900,3600):
                r=[(e.Index,)+g for e in E.itertuples() if e.pew>x*.7 and (g:=graj(e,x,y,trz=trz,dane=DN[e.m,e.i]))]
                R=pd.DataFrame(r,columns='ix te ce usd r czas co odch'.split()).set_index('ix').join(E);W.append(R.assign(x=x,y=y,trz=trz))
                print(f'x {x:.0%} y {y:.1%} trzymaj {trz//60} min: n {len(R)} śr {R.r.mean():+.2%} med {R.r.median():+.2%} traf {(R.r>0).mean():.0%} najg {R.r.min():+.0%} 1% {R.r.quantile(.01):+.0%} S {R.r.mean()/R.r.std():.2f} mediana czasu {R.czas.median():.0f}s śr kwota {R.usd.mean():.0f}$ |',{int(a):f'{g.r.mean():+.1%} ({len(g)})' for a,g in R.groupby('rok')},f"kupno {R[R.zn>0].r.mean():+.1%} sprzedaż {R[R.zn<0].r.mean():+.1%}",flush=True)
    pd.concat(W).to_pickle('G/pajak.pkl')
