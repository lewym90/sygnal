import sys;sys.path.insert(0,'G')
from kf import *
if __name__=='__main__':
    D=pd.read_pickle('G/kz2.pkl');D['r']=D.r8;D['t2']=D.t+65*60000;D=D[D.K>=8].reset_index(drop=True);D=ucz(D);D.to_pickle('G/kzp2.pkl');T=D[D.p.notna()]
    print('korelacja',T[['p','r']].corr('spearman').iloc[0,1].round(3));x=T[T.K==10];print('K10 piąte części',[f'{g.r.mean():+.2%}' for _,g in x.groupby(pd.qcut(x.p,5))])
    for lo in(5e4,5e5,2e6):
        U=T[np.exp(T.lv)>lo];print('--- obrót kontraktu >',lo/1e6,'M$/dobę')
        port(U[(U.K==12)],5,0,nm='bez filtra K12, 5 miejsc')
        for pr in(.003,.006,.01,.015):
            for g in(0,.002):port(plytki(U,pr,8),5,g,nm=f'FILTR>{pr:.1%} 5 miejsc g {g:.1%}')
        port(plytki(U,.01,8),3,0,nm='FILTR>1,0% 3 miejsca')
        for zn in(1,-1):port(plytki(U[U.zn==zn],.01,8),5,0,nm=f'FILTR>1% {"kupno" if zn>0 else "sprzedaż"} 5 miejsc')
