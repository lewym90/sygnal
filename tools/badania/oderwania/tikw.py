import sys;sys.path.insert(0,'G')
from kf import *
from oder import wez,T0,M5,NB
from kz import ff
import os
def dodaj_poziom(x):
    x=x.copy();x['lv0']=np.nan
    for m,g in x.groupby('m'):
        K=wez('k5',m,1);K[K[:,4]<=0]=np.nan;C=ff(K[:,3],6);i=g.i.values-1;x.loc[g.index,'lv0']=C[i]*(1-g.zn.values*g.d.values)
    return x
def tik(m,t,zn,lv,d,usd=300,lat=3.,lat2=1.,minuty=60,cel=.8,pol=0.):
    f=f'ev/{m}_{int(t)}.npy'
    if not os.path.exists(f):return None
    a=np.load(f)
    if not len(a):return ('pusto',0,0,t,0)
    T,P,Q,S=a[:,0],a[:,1],a[:,2],a[:,3];akt=t+lat*1000;kon=t+300000;need=usd/lv
    if pol: # zlecenie dopiero, gdy cena przejdzie część drogi do poziomu
        C0=lv/(1-zn*d);h0=np.flatnonzero((T>=t)&(T<kon)&(zn*(P/C0-1)<-pol*d))
        if not len(h0):return ('nie',0,0,t,0)
        akt=max(akt,T[h0[0]]+lat*1000)
    przed=np.searchsorted(T,akt);e=lv;fee=.0002;got=0;tf=None
    if przed>0 and zn*(P[przed-1]/lv-1)<-1e-6: # cena już za poziomem: kupujemy od razu po rynku
        s=np.flatnonzero((S[przed:]==zn)&(T[przed:]<kon));
        if len(s):k=przed+s[0];e=P[k]*(1+zn*.0005);fee=.0005;got=need;tf=T[k]
    if tf is None:
        h=np.flatnonzero((T>=akt)&(T<kon)&(S==-zn)&(zn*(P/lv-1)<-1e-6))
        if not len(h):return ('nie',0,0,t,0)
        tf=T[h[0]];w=h[T[h]<tf+60000];got=min(need,Q[w].sum())
    tp=e*(1+zn*cel*d);kn=tf+minuty*60000;h=np.flatnonzero((T>=tf+lat2*1000)&(T<kn)&(S==zn)&(zn*(P/tp-1)>1e-6));c=np.cumsum(Q[h])
    if len(h) and c[-1]>=got:
        j=h[np.searchsorted(c,got)];return ('cel',zn*(tp/e-1)-fee-.0002,got*e,T[j],T[j]-tf)
    ile=c[-1]/got if len(h) else 0
    h=np.flatnonzero((T>=kn-1)&(S==-zn));p=P[h[0]] if len(h) else P[-1];r=ile*(zn*(tp/e-1)-.0002)+(1-ile)*(zn*(p/e-1)-.0005-.0005)-fee;return ('czas',r,got*e,kn,kn-tf)
def spr(x,**k):
    R=[tik(a,b,c,l,d,**k) for a,b,c,l,d in zip(x.m,x.t,x.zn,x.lv0,x.d)];ok=[q is not None for q in R];x=x[ok].copy();R=[q for q in R if q is not None]
    x['co']=[q[0] for q in R];x['rt']=[q[1] for q in R];x['us']=[q[2] for q in R];x['tt']=[q[3] for q in R];return x
if __name__=='__main__':
    x=pd.read_pickle('G/x6.pkl');x=x[[os.path.exists(f'ev/{m}_{int(q)}.npy') for m,q in zip(x.m,x.t)]]
    ua=len(x)/len(pd.read_pickle('G/x6.pkl'));print('sprawdzono',len(x),f'({ua:.0%})')
    for usd,lat,cel,mi in((300,3,.8,60),(300,3,.5,60),(300,3,.8,20),(300,3,1.2,120),(2000,3,.8,60),(300,15,.8,60)):
        y=spr(x,usd=usd,lat=lat,cel=cel,minuty=mi);k=y[y.co.isin(['cel','czas'])];li=np.exp(k.lv)
        print(f'${usd} opóźn {lat}s cel {cel} do {mi} min: {y.co.value_counts().to_dict()} kwota ${k.us.mean():.0f} | świece {k.r.mean():+.2%} TIKI {k.rt.mean():+.2%} med {k.rt.median():+.2%} traf {(k.rt>0).mean():.0%} | kupno {k[k.zn>0].rt.mean():+.2%} sprzedaż {k[k.zn<0].rt.mean():+.2%} | lata',{int(a):f'{g.rt.mean():+.2%}' for a,g in k.groupby(k.dt.dt.year)},'| obrót>0,5M',f'{k[li>5e5].rt.mean():+.2%}','>2M',f'{k[li>2e6].rt.mean():+.2%}','| p>1,5%',f'{k[k.p>.015].rt.mean():+.2%}')
