import sys;sys.path.insert(0,'G')
from tikw import *
x=pd.read_pickle('G/x7.pkl');n0=x.groupby('wer').size().to_dict();x=x[[os.path.exists(f'ev/{m}_{int(q)}.npy') for m,q in zip(x.m,x.t)]]
print('sprawdzono',x.groupby('wer').size().to_dict(),'z',n0);pel=len(x)/sum(n0.values())>.97
for wer in('prosty','filtr'):
    for usd,lat in((300,3),(1000,15),(1000,3)):
        y=spr(x[x.wer==wer],usd=usd,lat=lat);k=y[y.co.isin(['cel','czas'])].copy();se=k.rt.std()/len(k)**.5
        print(f'{wer} ${usd} opóźn {lat}s: {y.co.value_counts().to_dict()} kwota ${k.us.mean():.0f} świece {k.r.mean():+.2%} TIKI {k.rt.mean():+.2%} ±{se:.2%} med {k.rt.median():+.2%} traf {(k.rt>0).mean():.0%} kupno {k[k.zn>0].rt.mean():+.2%} sprz {k[k.zn<0].rt.mean():+.2%} lata',{int(a):f'{g.rt.mean():+.2%}' for a,g in k.groupby(k.dt.dt.year)},'najgorsze',k.rt.nsmallest(3).round(2).tolist())
        if pel or 1:
            z=k.assign(r=k.rt*k.us/usd,t2=k.tt)
            for m in((3,5,8) if usd==1000 and lat==3 else (5,)):port(z,m,0,nm=f'   konto na tikach, {m} miejsc')
