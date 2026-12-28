# wszystkie zdarzenia (pewne + niepewne, bez próbkowania) -> tabela transakcji pajęczyny
import sys;sys.path.insert(0,'G')
from pajak import *
from concurrent.futures import ProcessPoolExecutor
def jedno(a):
    e,X=a;from types import SimpleNamespace as SN;e=SN(**e);f=f'peg/{e.m}_{e.i}.json.gz'
    if not os.path.exists(f):return []
    try:d=wcz(e.m,e.i)
    except Exception:return []
    t,k,s,b,uc=d
    if len(s)<100 or not len(t):return []
    F=fair(s,b,e.bs);T=t[:,0]/1000;P=t[:,1];Q=t[:,2];S=t[:,3];zn=e.zn;O=[];op=2.
    def zakres(q): # rozrzut Binance w ostatnich 60 s, znany w chwili q
        w=s[(s[:,0]>=q-60)&(s[:,0]+1<=q)];return w[:,1].max()/w[:,2].min()-1 if len(w) else 9.
    for x in X:
        L=F(T-op)*(1-zn*x);prz=(T>=0)&(T<300)&(zn*(P/L-1)<-1e-6)&(S==-zn);j=np.flatnonzero(prz)
        # wariant „na zawołanie”: zlecenie staje dopiero 3 s po tym, jak cena odejdzie o połowę drogi, i stoi do końca świecy
        W2=F(T-op)*(1-zn*x/2);pol=np.flatnonzero((T>=0)&(T<300)&(zn*(P/W2-1)<0));tz=T[pol[0]]+3 if len(pol) else 1e9
        for lim in(.03,.05,-.05): # zlecenia zdjęte, gdy Binance w ostatniej minucie ruszył się mocniej niż lim
            j0=next((a for a in j if zakres(T[a]-op)<=abs(lim) and (lim>0 or T[a]>=tz)),None)
            if j0 is None:continue
            te=T[j0];ce=L[j0];cap=(Q*P)[prz&(T>=te)&(T<te+30)].sum()
            for y,trz in((0.,3600),(0.,1800),(.005,3600)):
                U=F(T-op)*(1-zn*y);po=np.flatnonzero((T>te+1)&(T<te+trz)&(S==zn)&(zn*(P/U-1)>1e-6));kum=0;w=None;q=min(300,cap)/ce
                for a in po:
                    kum+=Q[a]
                    if kum>=q:w=(zn*(U[a]/ce-1)-2*MK,T[a]-te,'cel');break
                if w is None:
                    Tk=max(1200.,T[-1])
                    for a in k[(k[:,0]>=Tk)&(k[:,0]<te+trz)&(k[:,5]>0)]:
                        u=F(a[0]-op)*(1-zn*y)
                        if (a[2]>u*1.0003 if zn>0 else a[3]<u*.9997):w=(zn*(u/ce-1)-2*MK,a[0]-te,'cel');break
                if w is None:
                    z=k[(k[:,0]<te+trz)&(k[:,5]>0)];c=z[-1,4] if len(z) and z[-1,0]>te else P[T<te+trz][-1];w=(zn*(c/ce-1)-MK-TK-.001,float(trz),'czas')
                g=np.arange(te,te+w[1]+5,5.);mae=min(0,(zn*(F(g)/ce-1)).min())
                O.append((e.m,e.i,zn,x,lim,y,trz,te,cap,*w,mae,zakres(te-op),e.v24,e.pew,e.gr,zn*(1-P[j0]/F(te-op))))
    return O
if __name__=='__main__':
    A=pd.read_json('G/peg_zd.json').assign(gr='pewne');B=pd.read_json('G/nie_full.json').assign(gr='niepewne');C=pd.read_json('G/male.json');E=pd.concat([A,B,C],ignore_index=True);E=E.sort_values('gr',ascending=False).drop_duplicates(['m','i','zn'])
    with ProcessPoolExecutor(2) as ex:R=[x for r in ex.map(jedno,[(e,(.03,.04,.05,.06,.08)) for e in E.to_dict("records")],chunksize=50) for x in r]
    D=pd.DataFrame(R,columns='m i zn x lim y trz te cap r czas co mae rg v24 pew gr odch'.split());D['t']=D.i*300+D.te;D['rok']=pd.to_datetime(1672531200+D.t,unit='s').dt.year
    mam=E[[os.path.exists(f'peg/{m}_{i}.json.gz') for m,i in zip(E.m,E.i)]];print('mam plików',len(mam),'z',len(E));D.to_pickle('G/pajeczyna.pkl');print(len(D))
