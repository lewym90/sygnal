import json,gzip,os,numpy as np,pandas as pd
E=pd.read_pickle('G/dys.pkl');T0=1672531200000;O=[]
for x in E.itertuples():
    tb=T0+x.i*300000;f=f'ev/{x.m}_{tb}.npy'
    if not os.path.exists(f) or not np.isfinite(x.dB):continue
    a=np.load(f);t=a[:,0]-tb;p=a[:,1];zn=x.zn;e=x.C*(1-zn*x.d)
    h=np.flatnonzero((t>=0)&(t<300000)&(zn*(p/e-1)<-1e-6))
    if not len(h):continue
    tf=t[h[0]]/1000;d=json.load(gzip.open(f'min/{x.m}_{x.i}.json.gz'));s=np.array(d['s'],float)
    c=lambda T:s[np.searchsorted(s[:,0],T,side='right')-1,4]   # ostatnia zamknięta sekunda przed T
    o=dict(ix=x.ix,K=x.K,d=x.d,r=x.r,rok=x.rok,tf=tf,m=x.m,zn=zn,uA=x.dA/x.d,uB=x.dB/x.d,uC=x.dC/x.d)
    for nm,L in(('u0',0),('u1',1),('u3',3),('u10',10)):o[nm]=zn*(c(tf-1-L)*x.bs/e-1)/x.d   # kurs Binance sprzed 1,2,4,11 s
    # jak daleko zeszła taśma w 3 s po dotknięciu
    O.append(o)
O=pd.DataFrame(O);O.to_pickle('G/dys2.pkl');print(len(O),O.groupby('rok').size().to_dict(),'śr wszystkich',O.r.mean())
for nm in('uA','u10','u3','u1','u0','uB','uC'):
    b=pd.cut(O[nm],[-99,.2,.5,.8,99]);t=O.groupby(b,observed=False).r.agg(['size','mean','min',lambda z:(z>0).mean(),lambda z:z.mean()/z.std()]).round(3);t.columns=['n','śr','min','traf','S'];print(nm);print(t.to_string())
