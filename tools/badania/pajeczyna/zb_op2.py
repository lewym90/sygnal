import pandas as pd,numpy as np
D=pd.read_pickle('G/pajeczyna.pkl');D['ob']=np.where(D.v24>2e5,'duże','małe')
f=lambda g:pd.Series(dict(n=len(g),sr=g.r.mean(),med=g.r.median(),traf=(g.r>0).mean(),najg=g.r.min(),q1=g.r.quantile(.01),S=g.r.mean()/g.r.std(),kwota=g.cap.clip(upper=300).mean(),zysk=(g.r*g.cap.clip(upper=300)).sum(),czas=g.czas.median(),**{str(y):round((g[g.rok==y].r*g[g.rok==y].cap.clip(upper=300)).sum()) for y in range(2023,2027)}))
for tr in((0.,3600),(0.,1800),(.005,3600)):
    q=D[(D.y==tr[0])&(D.trz==tr[1])&((D.v24>2e5)&(D.x>.03)|(D.x>=.05))];print('wyjście',tr);print(q.groupby(['ob','x','lim']).apply(f,include_groups=False).round(3).to_string())
