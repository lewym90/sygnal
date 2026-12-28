import numpy as np,pandas as pd
OB=pd.read_pickle('G/obroty.pkl')
Nd=(OB.shift(1)>2e5).sum(axis=1);Nd.index=Nd.index
def konto(D,kap=1370.,udzial=.15,dzwignia=10.,L=3.,opozn=2.,minmon=0,vmin=2e5,koszt=0.,od='2023-01-01',maks=5000.,pokaz=None,nd=None):
    """jedno konto: na każdej monecie czekają 2 zlecenia po S; depozyt 1/dzwignia; po wypełnieniu L×kapitał reszta zleceń schodzi (z opóźnieniem)"""
    t0=pd.Timestamp(od).timestamp();D=D[(D.t>=t0)&(D.v24>vmin)].sort_values('t');n=(nd if nd is not None else Nd);otw=[];kasa=kap;szcz=kap;dd=0;H=[(t0,kap)];liq=False;poz=0;wst=0;ostpelne=-1e18;mies={}
    for e in D.itertuples():
        # zamknij, co się skończyło
        for p in sorted([p for p in otw if p[0]<=e.t]):
            kasa+=p[1]*(p[2]-koszt);H.append((p[0],kasa));szcz=max(szcz,kasa)
        otw=[p for p in otw if p[0]>e.t]
        if kasa<=kap*.02:liq=True;break
        dz=pd.Timestamp(e.t,unit='s').normalize();N=max(n.get(dz,60),10);S=min(udzial*kasa,maks,.9*dzwignia*kasa/N,e.cap)
        eks=sum(p[1] for p in otw if p[4]<=e.t-opozn);eksr=sum(p[1] for p in otw)
        if eks>=L*kasa or any(p[3]==e.m for p in otw):wst+=1;continue
        S=min(S,max(0,.9*dzwignia*kasa-eksr))
        if S<5:continue
        otw.append((e.t+e.czas,S,e.r,e.m,e.t,e.mae));poz+=1
        w=kasa+sum(p[1]*min(p[5],0) for p in otw);dd=min(dd,w/szcz-1)
        if w<.05*sum(p[1] for p in otw):liq=True;kasa=max(w*.5,0);break
    for p in otw:kasa+=0 if liq else p[1]*(p[2]-koszt);H.append((p[0],kasa))
    H=pd.Series([b for _,b in H],index=pd.to_datetime([a for a,_ in H],unit='s')).sort_index();m=H.resample('ME').last().ffill();q=m/np.r_[kap,m.values[:-1]]-1;y=H.resample('YE').last();yr=y/np.r_[kap,y.values[:-1]]-1;mn=(pd.Timestamp('2026-12-26')-pd.Timestamp(od)).days/30.4
    if pokaz:print(f'{pokaz:46s} śr.mies {(max(kasa,1e-9)/kap)**(1/mn)-1:+.1%} med {q.median():+.1%} najg.mies {q.min():+.0%} na plusie {(q>0).mean():.0%} spadek {dd:.0%} {"LIKWIDACJA" if liq else ""} wejść {poz} pominięte {wst}',{a.year:f'{b:+.0%}' for a,b in yr.items()},flush=True)
    return kasa,dd,q,H
