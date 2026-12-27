import numpy as np,warnings;warnings.filterwarnings('ignore')
def roll(x,n,f):  # prosta średnia/suma z obsługą NaN
    from numpy.lib.stride_tricks import sliding_window_view as sw
    o=np.full(x.shape,np.nan);w=sw(x,n,axis=0);o[n-1:]=f(w,-1);return o
def sma(x,n):
    c=np.nancumsum(np.where(np.isfinite(x),x,0),0);k=np.cumsum(np.isfinite(x),0);z=lambda a:a-np.vstack([np.zeros((n,a.shape[1])),a[:-n]]);m=z(k);return np.where(m>=n*.9,z(c)/np.maximum(m,1),np.nan)
def std(x,n):return np.sqrt(np.maximum(sma(x*x,n)-sma(x,n)**2,0))
def lag(x,n):o=np.full(x.shape,np.nan);o[n:]=x[:-n] if n else x;return o
def ema(x,n):
    o=np.full(x.shape,np.nan);a=2/(n+1);e=np.full(x.shape[1],np.nan);k=np.zeros(x.shape[1])
    for i in range(len(x)):
        v=x[i];ok=np.isfinite(v);e=np.where(ok,np.where(np.isfinite(e),e+(v-e)*a,v),e);k+=ok;o[i]=np.where(ok&(k>=n),e,np.nan)
    return o
def wczyt(f='G/d.npz'):
    z=np.load(f);O,H,L,C,V=z['A'];S=z['S'];r=C/lag(C,1)-1
    # denominacje i podmiany tokenów: dzienny ruch >20x albo <-99,5% to błąd danych, a nie rynek
    zle=(r>20)|(r<-.995);r=np.where(zle,0,r);return O,H,L,C,V,S,r
def cechy(O,H,L,C,V,r,b):
    lr=np.log1p(np.clip(r,-.99,20));cum=np.nancumsum(np.nan_to_num(lr),0);cum=np.where(np.isfinite(C),cum,np.nan);m=lr[:,[b]];F={}
    mom=lambda n:cum-lag(cum,n)
    for n in(1,2,3,5,7,10,14,21,30,60,90,180):F[f'zmiana {n}d']=mom(n)
    for n in(30,90):F[f'zmiana {n}d bez ost. 7']=lag(cum,7)-lag(cum,n)
    s30=std(lr,30);s90=std(lr,90)
    for n in(7,14,30):F[f'zmiana {n}d / zmienność']=mom(n)/s30
    mm=np.where(np.isfinite(lr),m,np.nan);cov=sma(lr*mm,60)-sma(lr,60)*sma(mm,60);be=cov/np.maximum(std(mm,60)**2,1e-9);F['beta']=be;res=lr-be*m
    rc=np.nancumsum(np.nan_to_num(res),0);rc=np.where(np.isfinite(res),rc,np.nan)
    for n in(3,7,14,30):F[f'siła wobec BTC {n}d']=rc-lag(rc,n)
    F['siła wobec BTC 14d / szum']=(rc-lag(rc,14))/std(res,30);F['szum własny']=std(res,30);F['zmienność 30d']=s30;F['zmienność 7/30']=std(lr,7)/s30
    F['zielona gdy BTC spada (30d)']=sma(np.where(mm<-.005,lr-0*mm,0),30)*30/np.maximum(sma((mm<-.005)*1.,30)*30,1)
    ce=np.exp(cum)
    hi=lambda n:roll(np.where(np.isfinite(ce),ce*(H/C),-np.inf),n,np.max);lo=lambda n:roll(np.where(np.isfinite(ce),ce*(L/C),np.inf),n,np.min)
    for n in(20,50,200):h=hi(n);l=lo(n);F[f'do szczytu {n}d']=ce/h-1;F[f'nad dołkiem {n}d']=ce/l-1
    F['cena/EMA20']=C/ema(C,20)-1;F['cena/EMA50']=C/ema(C,50)-1;F['cena/EMA200']=C/ema(C,200)-1
    lv=np.log(np.maximum(V,1));F['obrót 1/30']=lv-np.log(np.maximum(sma(V,30),1));F['obrót 7/30']=np.log(np.maximum(sma(V,7),1)/np.maximum(sma(V,30),1));F['obrót 7/90']=np.log(np.maximum(sma(V,7),1)/np.maximum(sma(V,90),1));F['wielkość obrotu']=np.log(np.maximum(sma(V,30),1))
    F['niepłynność']=sma(np.abs(lr)/np.maximum(V,1)*1e6,30);F['największy dzień 30d']=roll(np.nan_to_num(lr),30,np.max);F['najgorszy dzień 30d']=roll(np.nan_to_num(lr),30,np.min)
    clv=(2*C-H-L)/np.maximum(H-L,1e-12);F['zamknięcie w świecy']=clv;F['zamknięcia 7d']=sma(clv,7);F['przepływ (CMF 20)']=sma(clv*V,20)/np.maximum(sma(V,20),1)
    up=np.maximum(lr,0);dn=np.maximum(-lr,0)
    for n in(2,7,14):F[f'RSI{n}']=sma(up,n)/np.maximum(sma(up,n)+sma(dn,n),1e-9)
    F['dni na plusie 14d']=sma((lr>0)*1.,14);F['wiek']=np.cumsum(np.isfinite(C),0).astype(float);F['wzrost na dużym obrocie']=np.sign(lr)*np.maximum(F['obrót 1/30'],0)*np.abs(lr)/s30
    return F
