import sys;sys.path.insert(0,'G')
import numpy as np,pandas as pd,ctypes as ct
from stopy import wynik
D=pd.read_pickle('G/sd.pkl');X=np.load('G/sd.npy').astype(float)
R_,KON,MAE=wynik(D,X);lib=ct.CDLL('G/portc.so');T0=1672531200000
def ffill(a):
    a=a.copy()
    for j in range(a.shape[1]):
        w=~np.isfinite(a[:,j]);a[w,j]=a[w,j-1] if j else 0
    return a
CL=ffill(X[:,:,2]).astype(np.float32);LO=np.where(np.isfinite(X[:,:,1]),X[:,:,1],CL).astype(np.float32);M=D.m.astype('category').cat.codes.values.astype(np.int32)
p=lambda a:a.ctypes.data_as(ct.c_void_p)
def sim(stawki,kap=1370.,L=2.,Lm=1.,ud=.2,hc=0.,mm=.03,vmin=5e5,od=2023,do=2026.99,maska=None,rozk=False,r=None):
    w=(D.v24>vmin).values&(D.uf>0).values
    if maska is not None:w&=maska
    sk=D.K.map(stawki).fillna(0).values;w&=sk>0;i0=int((np.datetime64(f'{int(od)}-01-01','ms').astype(int)-T0)//300000);i1=int((np.datetime64(f'{int(do)+1}-01-01','ms').astype(int)-T0)//300000);i1=min(i1,int(D.i.max())+300);w&=(D.i.values>=i0)&(D.i.values<i1)
    ix=np.flatnonzero(w);ix=ix[np.lexsort((D.K.values[ix],D.i.values[ix]))];a=lambda x,t:np.ascontiguousarray(x[ix],dtype=t);nd=(i1-i0)//288+1;dz=np.zeros(nd);dm=np.zeros(nd);o=np.zeros(4)
    A=[a(D.i.values,np.int32),a(M,np.int32),a(sk,np.float64),a(R_ if r is None else r,np.float64),a(KON,np.int32),a(LO,np.float32),a(CL,np.float32),a(D.uf.values,np.float64)]
    f=ct.c_double;lib.sim(len(ix),*[p(x) for x in A],f(kap),f(L),f(Lm),f(ud),f(hc),f(mm),i0,nd,p(dz),p(dm),p(o));return o,dz,dm
def opis(nm,s,**kw):
    o,dz,dm=sim(s,**kw);k=kw.get('kap',1370.);n=len(dz);t=pd.Timestamp('2023-01-01')+pd.to_timedelta(np.arange(n),'D') if 'od' not in kw else pd.Timestamp(f"{kw['od']}-01-01")+pd.to_timedelta(np.arange(n),'D')
    q=pd.Series(np.r_[dz],index=t);mc=q.resample('ME').last();mr=mc/np.r_[k,mc.values[:-1]]-1;y=q.resample('YE').last();yr=y/np.r_[k,y.values[:-1]]-1
    print(f'{nm:42s} śr.mies {(o[0]/k)**(30.4/n)-1:+.1%} mediana {np.median(mr):+.1%} najg.mies {mr.min():+.0%} spadek {o[1]:.0%} likw {int(o[2])} wejść {int(o[3])}',{int(a.year):f'{b:+.0%}' for a,b in yr.items()});return mr,dz,dm
if __name__=='__main__':
    for hc in(0,.003,.006):
        print('--- potrącenie na transakcję',hc)
        opis('obecny ko: K12, 1/5',{12:.2},L=1,hc=hc);opis('obecny kg: K16, 1/5',{16:.2},L=1,hc=hc)
        for L in(1,2,3):
            opis(f'K12 stawka 50% L{L}',{12:.5},L=L,hc=hc);opis(f'K16 100% L{L}',{16:1.},L=L,Lm=1,hc=hc)
            opis(f'drabina rosnąca L{L}',{12:.1,16:.2,20:.3,25:.4,30:.5,40:.5},L=L,Lm=1,hc=hc)
            opis(f'drabina ostra L{L}',{12:.2,16:.4,20:.6,25:.8,30:1.,40:1.},L=L,Lm=1.5,hc=hc)
