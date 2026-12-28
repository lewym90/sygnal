import sys;sys.path.insert(0,'G')
import numpy as np,pandas as pd
from stopy import wynik
D=pd.read_pickle('G/sd.pkl');X=np.load('G/sd.npy').astype(float)
for lo,hi in((2e5,5e5),(5e5,2e6),(2e6,1e7),(1e7,1e13)):
    print('obrót',lo,hi)
    for K in(8,10,12,14,16,20,25,30,40):
        w=((D.K==K)&(D.v24>lo)&(D.v24<=hi)&(D.uf>3000)).values;d=D[w];r,k,mae=wynik(d,X[w])
        if len(r)<30:continue
        print(f'  K {K:2d} n {len(r):5d} śr {r.mean():+.2%} med {np.median(r):+.2%} traf {(r>0).mean():.0%} najg {r.min():+.0%} MAE1% {np.quantile(mae,.01):+.0%} |',{int(y):f'{r[(d.rok==y).values].mean():+.2%} ({(d.rok==y).sum()})' for y in range(2023,2027)},'kupno/sprzedaż',f'{r[(d.zn>0).values].mean():+.2%}/{r[(d.zn<0).values].mean():+.2%}')
