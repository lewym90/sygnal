import sys;sys.path.insert(0,'G')
from konto import *
D=pd.read_pickle('G/pajeczyna.pkl');D['t']+=1672531200
z=lambda x,lim=.05,y=0.,trz=3600:D[(D.x==x)&(D.lim==lim)&(D.y==y)&(D.trz==trz)]
if __name__=='__main__':
    for x in(.04,.05,.06,.08):
        for ud in(.15,.3,.5):konto(z(x),udzial=ud,pokaz=f'x {x:.0%} zlecenie do {ud:.0%} konta, 10x')
    print('--- bez ograniczenia depozytu na czekające zlecenia (zlecenia stawiane dopiero przy odchyleniu)')
    for x in(.04,.06,.08):
        for ud in(.3,.5,1.):
            for L in(2.,4.):konto(z(x),udzial=ud,dzwignia=1000.,L=L,pokaz=f'x {x:.0%} zlecenie {ud:.0%} L{L:.0f}')
    print('--- kapitał');[konto(z(.06),udzial=.5,dzwignia=1000.,L=3.,kap=k,maks=1e5,pokaz=f'x 6% 50% kapitał {k:.0f}$') for k in(137.,1370.,5480.,27400.)]
    print('--- lata na zysk',z(.06).assign(p=lambda q:q.r*q.cap.clip(upper=300)).groupby('rok').agg(n=('r','size'),r=('r','mean'),traf=('r',lambda q:(q>0).mean()),najg=('r','min'),p=('p','sum')).round(3).to_string())
