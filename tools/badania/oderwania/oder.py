import numpy as np,json,glob,os,sys
from concurrent.futures import ProcessPoolExecutor
M5=300000;T0=1672531200000;NB=int((1798329600000-T0)//M5)+288
def wez(kat,m,vol):
    A=np.full((NB,5),np.nan)
    fs=glob.glob(f'{kat}/{m}_*.npy')
    for f in fs:
        a=np.load(f)
        if a.size==0:continue
        i=((a[:,0]-T0)//M5).astype(int);ok=(i>=0)&(i<NB);A[i[ok]]=a[ok,1:6]
    return A
def med24(q): # mediana ruchoma 24 z ostatnich świec z handlem
    from numpy.lib.stride_tricks import sliding_window_view as sw
    o=np.full(len(q),np.nan);w=sw(q,24);o[24:]=np.nanmedian(w[:-1],1);n=np.isfinite(w[:-1]).sum(1);o[24:][n<8]=np.nan;return o
def mon(m):
    K=wez('k5',m,1);B=wez('b5',m,0)
    if np.isfinite(B[:,3]).sum()<3000 or np.isfinite(K[:,3]).sum()<1000:return []
    import warnings;warnings.filterwarnings('ignore')
    K[K[:,4]<=0]=np.nan;bs=med24(K[:,3]/B[:,3]);o=[]
    dn=K[:,2]/(np.fmin(B[:,2],np.r_[np.nan,B[:-1,3]])*bs)-1;up=K[:,1]/(np.fmax(B[:,1],np.r_[np.nan,B[:-1,3]])*bs)-1
    for zn,od in((1,dn),(-1,up)):
        for i in np.flatnonzero((zn*od<-.004)&np.isfinite(od)):
            f=lambda j:K[i+j,3]/(B[i,3]*bs[i])-1 if i+j<NB else np.nan
            o.append((i,zn,od[i],K[i,4]*K[i,3],K[i,3]/(B[i,3]*bs[i])-1,f(1),f(3),f(12),B[i,3]/B[i,0]-1,K[i,0]/(B[i,0]*bs[i])-1))
    return [(m,)+x for x in o]
if __name__=='__main__':
    P=[x[1] for x in json.load(open('kr/instr.json'))]
    with ProcessPoolExecutor(2) as ex:R=[x for r in ex.map(mon,P) for x in r]
    import pandas as pd;D=pd.DataFrame(R,columns='m i zn od obr z0 z1 z3 z12 bruch kop'.split());D['dt']=pd.to_datetime(T0+D.i*M5,unit='ms');D['rok']=D.dt.dt.year;D.to_pickle('G/oder.pkl');print(len(D),D.m.nunique())
