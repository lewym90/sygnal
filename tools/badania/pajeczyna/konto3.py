import sys;sys.path.insert(0,'G')
from konto import *
D=pd.read_pickle('G/pajeczyna.pkl');D['t']+=1672531200;D=D[(D.v24>2e5)&(D.x>.03)|(D.x>=.05)]
z=lambda x,lim=-.05,y=0.,trz=3600:D[(D.x==x)&(D.lim==lim)&(D.y==y)&(D.trz==trz)]
if __name__=='__main__':
    for vm in(2e5,5e4):
        print('=== na zawołanie, obrót >',vm)
        for x in(.04,.05,.06,.08):
            for ud in(.25,.5,1.):konto(z(x),udzial=ud,dzwignia=1000.,L=2.,vmin=vm,maks=1e5,pokaz=f'x {x:.0%} stawka {ud:.0%} konta')
    print('=== gorsze wykonanie: każda transakcja o 1% i 2% gorsza')
    for k in(.01,.02):
        for x in(.05,.06,.08):konto(z(x),udzial=.5,dzwignia=1000.,L=2.,vmin=5e4,maks=1e5,koszt=k,pokaz=f'x {x:.0%} stawka 50% gorzej o {k:.0%}')
    print('=== kapitał (x 6%, 50%)')
    for k in(137.,1370.,5480.,27400.):konto(z(.06),udzial=.5,dzwignia=1000.,L=2.,vmin=5e4,maks=1e6,kap=k,pokaz=f'{k:.0f}$')
    for x in(.05,.06):
        q=z(x);print(x,q.assign(b=pd.cut(q.t%86400/3600,[-1,6,12,18,24])).groupby('b',observed=False).r.agg(['size','mean']).round(3).T.to_string())
