import sys;sys.path.insert(0,'G')
import json,gzip,os
import numpy as np,pandas as pd
E=pd.read_json('G/zdarz.json');C={}
def wcz(m,i):
    k=(m,i)
    if k not in C:
        d=json.load(gzip.open(f'min/{m}_{i}.json.gz'));C[k]={a:(np.array(d[a],float) if d.get(a) else None) for a in 'ksb'}
    return C[k]
if __name__!="__main__":raise SystemExit
W=[]
for x in E.itertuples():
    d=wcz(x.m,x.i);k,s,b=d['k'],d['s'],d['b'];zn=x.zn;e=x.C*(1-zn*x.d);o=dict(ix=x.ix,jm=np.nan)
    if k is not None:
        q=k[(k[:,0]>=0)&(k[:,0]<300)&(k[:,5]>0)];h=q[(q[:,3]<e*.9997) if zn>0 else (q[:,2]>e*1.0003)]
        if len(h):
            j=h[0,0];o['jm']=j
            if b is not None and s is not None and len(s)>70:
                kp=k[(k[:,0]<0)&(k[:,5]>0)];bm={a:c for a,c in zip(b[:,0],b[:,4])};r=[c/bm[a] for a,c in zip(kp[:,0],kp[:,4]) if a in bm];p0=s[s[:,0]<0]
                bs=np.median(r) if len(r)>=3 else x.C/p0[-1,4] if len(p0) else np.nan
                pr=s[s[:,0]<j];w=s[(s[:,0]>=j)&(s[:,0]<j+60)]
                if len(pr) and len(w):
                    f=lambda c:zn*(c*bs/e-1)
                    o|=dict(dA=f(pr[-1,4]),dB=f(w[:,3].min() if zn>0 else w[:,2].max()),dC=f(w[-1,4]),bs=bs,obB=0)
    W.append(o)
W=pd.DataFrame(W);E=E.merge(W,on='ix');E['rok']=pd.to_datetime(1672531200000+E.i*300000,unit='ms').dt.year;E.to_pickle('G/dys.pkl')
print(len(E),'bez dotknięcia na 1m',E.jm.isna().sum(),'z Binance',E.dB.notna().sum())
for nm in('dA','dB','dC'):
    E['u']=E[nm]/E.d
    print('---',nm,'udział ruchu, którego nie ma na Binance')
    for K,g in(('12',E[E.K==12]),('16',E[E.K==16]),('20-40',E[E.K>=20])):
        b=pd.cut(g.u,[-99,0,.2,.4,.6,.8,.95,99]);t=g.groupby(b,observed=False).r.agg(['size','mean','median','min',lambda z:(z>0).mean(),lambda z:z.mean()/z.std()]).round(4);t.columns=['n','śr','med','min','traf','S'];print(K);print(t.to_string())
