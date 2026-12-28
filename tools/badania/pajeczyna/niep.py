import sys;sys.path.insert(0,'G')
from pajak import *
S=pd.read_json('G/nie_pr.json');S=S[[os.path.exists(f'peg/{m}_{i}.json.gz') for m,i in zip(S.m,S.i)]].reset_index(drop=True);a=S.pew>.01
S['waga']=np.where(a,2183/a.sum(),10801/(~a).sum());DN={(m,i):wcz(m,i) for m,i in set(zip(S.m,S.i))};print('próba',len(S),a.sum())
P=pd.read_pickle('G/pajak.pkl');P=P[(P.y==0)&(P.trz==3600)&(P.pew>.04)]
for x in(.04,.06):
  for op in(1.,2.,5.):
    r=[(e.Index,)+g for e in S.itertuples() if (g:=graj(e,x,0.,op=op,trz=3600,dane=DN[e.m,e.i]))];R=pd.DataFrame(r,columns='ix te ce usd r czas co odch'.split()).set_index('ix').join(S)
    if not len(R):print(x,op,'brak wejść');continue
    w=R.waga*R.usd;f=lambda g:f'{len(g)} wejść w próbie ≈ {g.waga.sum():.0f} w całości, śr {np.average(g.r,weights=g.waga):+.2%}, traf {np.average(g.r>0,weights=g.waga):.0%}, najg {g.r.min():+.0%}, zysk ≈ {(g.r*g.usd*g.waga).sum():.0f}$'
    print(f'x {x:.0%} opóźnienie {op:.0f}s: niepewne razem {f(R)} | pew>1%: {f(R[R.pew>.01]) if (R.pew>.01).any() else "-"} | pew<=1%: {f(R[R.pew<=.01]) if (R.pew<=.01).any() else "-"}',R.groupby('rok').r.agg(['size','mean']).round(3).to_dict('index'),flush=True)
  p=P[P.x==x];print('   pewne:',len(p),f'zysk {(p.r*p.usd).sum():.0f}$ śr {p.r.mean():+.2%}')
R.to_pickle('G/niep.pkl')
