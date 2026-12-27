import sys;sys.path.insert(0,'G')
from oder import *
import warnings;warnings.filterwarnings('ignore')
BT=None
def lagz(c,k):o=np.full(len(c),np.nan);o[k:]=c[k:]/c[:-k]-1;return o
def ff(x,n):
    i=np.where(np.isfinite(x),np.arange(len(x)),-10**9);i=np.maximum.accumulate(i);o=np.where(np.arange(len(x))-i<=n,x[np.maximum(i,0)],np.nan);return o
def rr(H,L,C):
    r=(H-L)/C;c=np.cumsum(np.nan_to_num(r));n=np.cumsum(np.isfinite(r));o=np.full(len(r),np.nan);k=n[288:]-n[:-288];o[288:]=np.where(k>200,(c[288:]-c[:-288])/np.maximum(k,1),np.nan);return o
def zd(m):
    global BT
    if BT is None:
        b=wez('b5','BTC',0);c=b[:,3];BT={k:lagz(c,k) for k in(1,3,12,72,288)};BT['R']=rr(b[:,1],b[:,2],c)
    K=wez('k5',m,1);B=wez('b5',m,0);K[K[:,4]<=0]=np.nan
    ile=np.isfinite(K[:,3]);
    if ile.sum()<2000:return []
    C=ff(K[:,3],6);usd=np.nan_to_num(K[:,4]*K[:,3]);cv=np.cumsum(usd);v24=np.full(NB,np.nan);v24[288:]=cv[288:]-cv[:-288]
    # zakres z Binance (gęstszy handel), a gdy go brak, z Krakena
    Rb=rr(B[:,1],B[:,2],B[:,3]);Rk=rr(K[:,1],K[:,2],K[:,3]);R=np.where(np.isfinite(Rb),Rb,Rk)
    bc=ff(B[:,3],3);q=C/bc;bs=med24(np.where(ile,q,np.nan));prem=q/bs-1
    lg={k:lagz(C,k) for k in(1,3,12,72,288,2016)};wiek=np.cumsum(ile);O=[]
    for zn in(1,-1):
        for k in(6,8,10,12,16):
            d=k*R;lv=C*(1-zn*d);hit=(K[1:,2]<lv[:-1]*.9997) if zn>0 else (K[1:,1]>lv[:-1]*1.0003);nx=0
            for i in np.flatnonzero(hit&np.isfinite(lv[:-1])&(v24[:-1]>5e4)):
                if i<nx or i+14>=NB:continue
                e=lv[i];o=K[i+1,0]
                last=K[i+1,3];rs_={}
                for ff_ in(.3,.5,.8):
                    tp=e*(1+zn*ff_*d[i]);r=None;last=K[i+1,3]
                    for j in range(i+2,i+14):
                        if not np.isfinite(K[j,3]):continue
                        last=K[j,3]
                        if (K[j,1]>tp*1.0003) if zn>0 else (K[j,2]<tp*.9997):r=zn*(tp/e-1)-.0004;break
                    if r is None:r=zn*(last/e-1)-.0002-.0005-.0008
                    rs_[ff_]=r
                    if ff_==.3:j3=j
                r=rs_[.3];j=j3
                O.append((m,i+1,j,zn,k,r,d[i],R[i],*(lg[x][i] for x in(1,3,12,72,288,2016)),*(BT[x][i] for x in(1,3,12,72,288)),BT['R'][i],prem[i],usd[i]/max(v24[i]/288,1),np.log(v24[i]),wiek[i],usd[i+1],rs_[.5],rs_[.8],lv[i]));nx=j
    return O
if __name__=='__main__':
    import pandas as pd
    P=[m for m in [x[1] for x in json.load(open('kr/instr.json'))]+[z[0] for z in json.load(open('G/wyc_z.json'))] if glob.glob(f'b5/{m}_*.npy')];print('kontraktów',len(P),flush=True)
    with ProcessPoolExecutor(2) as ex:R=[x for r in ex.map(zd,P) for x in r]
    D=pd.DataFrame(R,columns='m i j zn K r d R r1 r3 r12 r72 r288 r2016 b1 b3 b12 b72 b288 bR prem vs lv wiek uf r5 r8 lv0'.split());D['dt']=pd.to_datetime(T0+D.i*M5,unit='ms');D['t']=T0+D.i*M5;D['t2']=T0+D.j*M5;D['s']=D.m.astype('category').cat.codes;D['godz']=D.dt.dt.hour
    D=D.sort_values('t').reset_index(drop=True)
    for a,b in(('r1','b1'),('r3','b3'),('r12','b12'),('r72','b72'),('r288','b288')):D['x'+a]=D[a]*D.zn-D[b]*D.zn;D[a+'z']=D[a]*D.zn;D[b+'z']=D[b]*D.zn
    D['Rrel']=D.R/D.bR
    for zn in(1,-1):
        q=D[(D.K==8)&(D.zn==zn)].t.values;w=D.zn==zn;t=D.t[w].values;D.loc[w,'tlok']=np.searchsorted(q,t-1)-np.searchsorted(q,t-1800000)
    D.to_pickle('G/kz2.pkl');print(len(D),D.m.nunique());print(D.groupby(['zn','K']).r.agg(['size','mean','median']).join(D.groupby(['zn','K'])[['r5','r8']].mean()).round(4).to_string())
