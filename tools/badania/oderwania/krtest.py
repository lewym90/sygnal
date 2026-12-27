import json,glob,os,sys;sys.path.insert(0,'G')
import numpy as np,datetime as dt
from cechy import *
D=86400000;t0=1640995200000;fs=sorted(glob.glob('kr/PF_*.json'));S=[os.path.basename(f)[3:-8].replace('XBT','BTC') for f in fs];n=int((1798329600000-t0)//D)+1
A=np.full((5,n,len(S)),np.nan);Fk=np.full((n,len(S)),np.nan)
for j,f in enumerate(fs):
    d=json.load(open(f))
    for k in d['k']:
        i=int((k[0]-t0)//D)
        if 0<=i<n and k[4]>0:A[:,i,j]=k[1:5]+[k[5]*k[4]]
    c={}
    for t,r in d['f']:
        x=dt.datetime.fromisoformat(t.replace('Z','+00:00')).timestamp()*1000;i=int((x-1)//D-t0//D) # opłata z 01:00..24:00 należy do dnia
        c[i]=c.get(i,0)+r
    for i,v in c.items():
        if 0<=i<n:Fk[i,j]=v
O,H,L,C,V=A;T,N=C.shape
dz=[dt.date(2022,1,1)+dt.timedelta(i) for i in range(T)];rok=np.array([d.year for d in dz])
r=C/lag(C,1)-1;b=S.index('BTC')
# opłaty z Binance do sygnału przed 17.12.2025 (Kraken udostępnia tylko rok)
z=np.load('G/f.npz');Bs=[s[:-4].replace('1000','') for s in z['S']];o=int((t0-int(z['t0']))//D);Fb=np.full((T,N),np.nan);nb=z['A'].shape[1]-o
for j,s in enumerate(S):
    if s in Bs:Fb[:nb,j]=z['A'][5][o:,Bs.index(s)][:T]
wsp=np.isfinite(Fk)&np.isfinite(Fb);print('dni wspólnych',wsp.sum(),'korelacja opłat Kraken-Binance',np.corrcoef(Fk[wsp],Fb[wsp])[0,1].round(2),'śr. |Kraken|',np.abs(Fk[wsp]).mean().round(6),'śr. |Binance|',np.abs(Fb[wsp]).mean().round(6))
from scipy.stats import spearmanr
print('zgodność kolejności monet (dzień po dniu)',np.nanmean([spearmanr(Fk[i][wsp[i]],Fb[i][wsp[i]])[0] for i in range(T) if wsp[i].sum()>20]).round(2))
import trend,ls,zloz
v30_=sma(V,30);print('obrót Krakena: 10./30./60. moneta',[f'{np.sort(np.nan_to_num(v30_[-2]))[::-1][k]/1e6:.2f} mln $' for k in(9,29,59)])
lr=np.log1p(np.clip(np.nan_to_num(r),-.99,20))
def zbuduj(sygF,platF):
    for m in(trend,ls,zloz):
        for k,v in dict(O=O,H=H,L=L,C=C,V=V,r=r,Fu=np.nan_to_num(platF),S=np.array(S),T=T,N=N,dz=np.array(dz),rok=rok,b=b).items():setattr(m,k,v)
        cum=np.where(np.isfinite(C),np.cumsum(lr,0),np.nan);m.cum=cum;m.v30=v30_;m.wiek=np.cumsum(np.isfinite(C),0);m.s30=np.maximum(std(np.where(np.isfinite(C),lr,np.nan),30),.01)*np.sqrt(365)
        m.r1=np.nan_to_num(np.vstack([r[1:],np.full((1,N),np.nan)]));m.f1=np.vstack([np.nan_to_num(platF)[1:],np.zeros((1,N))])
        STAB=np.array([s in('USDC','USDT','EUR','GBP','PAXG','XAUT') for s in S]);m.STAB=STAB;m.ok0=(m.wiek>90)&~STAB&np.isfinite(C)
        F=cechy(O,H,L,C,V,r,b)
        for q in(1,3,7,30):F[f'opłata za trzymanie {q}d']=sma(np.where(np.isfinite(C),sygF,np.nan),q)
        m.F=F
from zloz import FU,MO
MIX={**{a:-1/3 for a in FU},**{a:1/4 for a in MO}}
# pełne lata: sygnał z Binance (gdy brak Krakena), płatności: Kraken albo Binance jako przybliżenie
Fs=np.where(np.isfinite(Fk),Fk,Fb);zbuduj(Fs,np.where(np.isfinite(Fk),Fk,Fb))
for K,mv in((20,1e5),(30,1e5),(30,5e5),(50,1e5)):
    for nm,w in(('opłaty',FU),('siła',MO),('razem',MIX)):
        for h in(7,14):
            u=zloz.uniw(K,mv);zloz.wynik(ls.ls(zloz.zl(u,w),u,.2,h,0),.0010,f'Kraken {K} monet >{mv/1e6}mln {nm} {h}d')
u=zloz.uniw(30,1e5);U=ls.ls(zloz.zl(u,MIX),u,.2,7,0);m=np.array(dz)>=dt.date(2025,12,25);p=zloz.wynik(U,.0010,'',pokaz=False)[m];print('tylko okres z opłatami Krakena',f'{np.prod(1+p)-1:+.1%}','Sharpe',(p.mean()/p.std()*19.1).round(2))
