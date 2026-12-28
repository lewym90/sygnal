import pandas as pd,numpy as np
E=pd.read_pickle('G/dys.pkl');O=pd.read_json('G/tikbot.json').merge(E,on='ix');n=len(O);O=O[O.rt.notna()&O.b1.notna()&O.bs.notna()].copy()
print(n,len(O),'maker/taker',O.wzgl.value_counts().to_dict(),'śr świece',O.r.mean().round(4),'śr tiki',O.rt.mean().round(4))
O['u1']=O.zn*(O.b1*O.bs/O.cena-1);O['u3']=O.zn*(O.b3*O.bs/O.cena-1);O['w1']=O.u1/O.d
f=lambda g:pd.Series(dict(n=len(g),sr=g.rt.mean(),med=g.rt.median(),min=g.rt.min(),traf=(g.rt>0).mean(),S=g.rt.mean()/g.rt.std(),swiece=g.r.mean(),usd=g.usd.mean()))
for nm,bins in(('u1',[-9,-.02,0,.01,.02,.04,.08,9]),('u3',[-9,0,.01,.02,.04,.08,9]),('w1',[-99,0,.2,.4,.6,.8,99])):
    print(nm);print(O.groupby(pd.cut(O[nm],bins),observed=False).apply(f,include_groups=False).round(3).to_string())
O['g']=np.where(O.u1>.02,'oderwane','z rynkiem');print(O.groupby(['g','rok']).apply(f,include_groups=False).round(3).to_string());print(O.groupby(['g','K']).apply(f,include_groups=False).round(3).to_string());print(O.groupby(['g','zn']).apply(f,include_groups=False).round(3).to_string())
O.to_pickle('G/dys3.pkl')
