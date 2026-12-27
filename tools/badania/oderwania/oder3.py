# pełna symulacja przyczynowa: poziom ustalony na koniec poprzedniej świecy (cena Binance × typowa różnica giełd), zlecenie nieruchome przez całą następną
import sys;sys.path.insert(0,'G')
from oder import *
import warnings;warnings.filterwarnings('ignore')
def Rr(B): # typowy zakres świecy z doby
    r=(B[:,1]-B[:,2])/B[:,3];c=np.cumsum(np.nan_to_num(r));n=np.cumsum(np.isfinite(r));o=np.full(len(r),np.nan);k=n[288:]-n[:-288];o[288:]=np.where(k>200,(c[288:]-c[:-288])/np.maximum(k,1),np.nan);return o
def mon3(m):
    K=wez('k5',m,1);B=wez('b5',m,0)
    if np.isfinite(B[:,3]).sum()<3000 or np.isfinite(K[:,3]).sum()<1000:return []
    K[K[:,4]<=0]=np.nan;bs=med24(K[:,3]/B[:,3]);R=Rr(B);vol=np.nan_to_num(K[:,4]*K[:,3]);cv=np.cumsum(vol);v24=np.zeros(NB);v24[288:]=cv[288:]-cv[:-288];o=[]
    F=B[:,3]*bs # uczciwa cena na koniec świecy
    for zn in(1,-1):
        for y0,kR in((.005,0),(.01,0),(.02,0),(0,3),(0,4),(0,6),(.005,3),(.01,4)):
            y=np.fmax(y0,kR*R);lv=F*(1-zn*y);nx=0
            ex=K[1:,2]<lv[:-1]*(1-.0003) if zn>0 else K[1:,1]>lv[:-1]*(1+.0003)
            for i in np.flatnonzero(ex&np.isfinite(lv[:-1])):
                if i<nx:continue
                e=lv[i];op=K[i+1,0]
                if zn*(op/e-1)<0:e=op if abs(op/e-1)<.05 else e
                r=None
                for j in range(i+2,min(i+14,NB)): # cel: uczciwa cena aktualizowana co świecę (maker), najdłużej 1 h
                    tp=F[j-1]
                    if np.isfinite(tp) and np.isfinite(K[j,3]) and (zn*(K[j,1 if zn>0 else 2]/tp-1)>.0002):r=zn*(tp/e-1)-.0004;break
                if r is None:
                    q=np.flatnonzero(np.isfinite(K[i+1:min(i+14,NB),3]));j=min(i+13,NB-1);r=zn*(K[i+1+q[-1],3]/e-1)-.0002-.0005-.0005 if len(q) else 0
                o.append((m,zn,y0,kR,i+1,j,r,y[i],K[i+1,4]*K[i+1,3],v24[i]));nx=j
    return o
if __name__=='__main__':
    import pandas as pd
    P=[x[1] for x in json.load(open('kr/instr.json'))]
    with ProcessPoolExecutor(2) as ex:R=[x for r in ex.map(mon3,P) for x in r]
    D=pd.DataFrame(R,columns='m zn y0 kR i j r y obr v24'.split());D['dt']=pd.to_datetime(T0+D.i*M5,unit='ms');D['rok']=D.dt.dt.year;D.to_pickle('G/oder3.pkl')
    for (zn,y0,kR),x in D.groupby(['zn','y0','kR']):
        x=x[x.obr>300];print('kupno ' if zn>0 else 'sprzed',f'y0 {y0} kR {kR}: n {len(x)} ({len(x)/1090:.1f}/d) śr {x.r.mean():+.3%} med {x.r.median():+.2%} trafne {(x.r>0).mean():.0%} najgorsza {x.r.min():.0%} | ',{int(a):f'{g.r.mean():+.2%}' for a,g in x.groupby('rok')},'| obrót kontraktu >1M$/d:',f'{x[x.v24>1e6].r.mean():+.2%} ({(x.v24>1e6).sum()})','<0,1M',f'{x[x.v24<1e5].r.mean():+.2%} ({(x.v24<1e5).sum()})')
