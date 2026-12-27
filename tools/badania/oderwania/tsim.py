import ctypes,numpy as np,json,os,glob,sys,datetime as dt,pandas as pd
L=ctypes.CDLL('G/sim.so')
class U(ctypes.Structure):_fields_=[(k,ctypes.c_double) for k in'y ys lat tmax prog poj fm ft eps hl skok win okno'.split()]
pd_=ctypes.POINTER(ctypes.c_double);pf=ctypes.POINTER(ctypes.c_float);L.sim.argtypes=[ctypes.c_long,pd_,pd_,pd_,pd_,ctypes.c_long,pf,ctypes.c_double,ctypes.POINTER(U),pd_,ctypes.c_int]
def okres(a,b):
    D=[];x=dt.date.fromisoformat(a)
    while x<=dt.date.fromisoformat(b):D.append(str(x));x+=dt.timedelta(1)
    return D
C={}
def dane(m,D):
    k=(m,D[0],D[-1])
    if k not in C:
        T=[];B=[];ok=0
        for d in D:
            f=f'tk/{m}_{d}.npy';g=f'ts/{m}_{d}.npy'
            if os.path.exists(f):T.append(np.load(f))
            if os.path.exists(g):B.append(np.load(g)[:,2]);ok+=1
            else:B.append(np.full(86400,np.nan,np.float32))
        t=np.concatenate(T) if T else np.zeros((0,5));t=t[np.argsort(t[:,0],kind='stable')];C[k]=(t,np.ascontiguousarray(np.concatenate(B),np.float32)) if ok and len(t)>50*len(D) else None
    return C[k]
def licz(M,D,**kw):
    p=dict(y=.005,ys=0,lat=1,tmax=1800,prog=.0005,poj=300,fm=.0002,ft=.0005,eps=0,hl=900,skok=0,win=10,okno=10);p.update(kw);u=U(**p);R=[]
    t0=int(dt.datetime.fromisoformat(D[0]+'T00:00:00+00:00').timestamp()*1000)
    for m in M:
        z=dane(m,D)
        if z is None:continue
        t,b=z;c=[np.ascontiguousarray(t[:,i],float) for i in range(4)];o=np.zeros((60000,9));q=lambda a:a.ctypes.data_as(pd_)
        n=L.sim(len(t),*[q(a) for a in c],len(b),b.ctypes.data_as(pf),float(t0),ctypes.byref(u),q(o),60000)
        x=pd.DataFrame(o[:n],columns='t zn ce usd t2 cw r pow y'.split());x['m']=m;R.append(x)
    return pd.concat(R,ignore_index=True) if R else pd.DataFrame()
def opis(x,D,nm):
    if not len(x):print(nm,'brak');return
    zl=(x.r*x.usd).sum();print(f'{nm:44} n {len(x):6d} ({len(x)/len(D):6.1f}/d) śr {x.r.mean():+.3%} med {x.r.median():+.3%} trafne {(x.r>0).mean():.0%} cel {(x["pow"]==1).mean():.0%} zysk ${zl/len(D):+7.2f}/d na {x.usd.mean():.0f}$ | kupno {x[x.zn>0].r.mean():+.3%} sprzedaż {x[x.zn<0].r.mean():+.3%}')
