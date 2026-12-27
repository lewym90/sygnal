import sys,io,contextlib,json;sys.path.insert(0,'G')
with contextlib.redirect_stdout(io.StringIO()):from carry import *
rt={x['symbol']:x for x in json.load(open('/tmp/rxt.json'))['data']};kt={x['symbol']:x for x in json.load(open('/tmp/krt.json'))['tickers']}
sr=np.full(N,np.nan);sk=sr.copy()
for j,s in enumerate(S):
    x=rt.get(s+'/USD') or rt.get(s+'/EUR');k=kt.get('PF_'+('XBT' if s=='BTC' else s)+'USD')
    if x and float(x['bid'] or 0)>0:sr[j]=(float(x['ask'])/float(x['bid'])-1)/2
    if k and k.get('bid') and k.get('ask'):sk[j]=(k['ask']/k['bid']-1)/2
m=np.isfinite(Sp[-3])&np.isfinite(C[-3]);print('monet na obu',m.sum(),'pół różnicy kupno/sprzedaż: Revolut X mediana',f'{np.nanmedian(sr[m]):.2%}','75%',f'{np.nanpercentile(sr[m],75):.2%}','Kraken',f'{np.nanmedian(sk[m]):.2%}',f'{np.nanpercentile(sk[m],75):.2%}')
kosz=np.nan_to_num(sr,nan=.01)+np.nan_to_num(sk,nan=.01)+.0009+.0005
b_=S.index('BTC');print('BTC średnia opłata dzienna Kraken',f'{np.nanmean(Fk[a][:,b_]):.4%}','Binance',f'{np.nanmean(Fb[a][:,b_]):.4%}','ETH',f'{np.nanmean(Fk[a][:,S.index("ETH")]):.4%}',f'{np.nanmean(Fb[a][:,S.index("ETH")]):.4%}')
def test(win,th,wyj,mx=5,km=1.,okx=None,pok=True,cap=.02,nm='',maxk=.01):
    s_=sma(np.clip(Fk,-cap,cap),win);o=ok&(kosz<maxk)[None,:]
    if okx is not None:o=o&okx
    H_=np.zeros((T,N),bool)
    for t in range(1,T):
        c=np.nan_to_num(s_[t],nan=-1);trz=o[t]&H_[t-1]&(c>wyj);kand=np.where(o[t]&~trz&(c>th),c,-9);w=mx-trz.sum()
        H_[t]=trz
        if w>0:
            for j in np.argsort(-kand)[:w]:
                if kand[j]>0:H_[t,j]=True
    W=H_/mx;d=np.abs(W-np.vstack([np.zeros((1,N)),W[:-1]]));K_=(d*kosz*km).sum(1);op=(W*np.nan_to_num(Fn)).sum(1);rz=(W*(rs-rp)).sum(1);q=(op+rz-K_)[a][:-1];w=np.cumprod(1+q)
    if pok:print(f'{nm} śr.{win}d >{th:.2%} <{wyj:.2%} miejsc {mx}: rok {q.mean()*365:+.0%} (opłaty {op[a].mean()*365:+.0%} ceny {rz[a].mean()*365:+.0%} koszty {-K_[a].mean()*365:+.0%}) Sharpe {q.mean()/q.std()*19.1:.1f} spadek {(w/np.maximum.accumulate(w)-1).min():.0%} zajęte {H_.sum(1)[a].mean()/mx:.0%} zmian/mies {(d[a]>0).sum()/12.3:.0f}')
    return q,H_,op,rz
if __name__=='__main__':
    for win in(3,7):
        for th in(.001,.002,.003,.004):
            for mx in(3,5,10):test(win,th,.0002,mx)
    test(7,.002,.0002,5,2,nm='koszty x2');test(7,.002,.0002,5,1,okx=v30_>1e5,nm='obrót>100k$');test(7,.002,.0002,5,1,okx=v30_>3e5,nm='obrót>300k$')
    q,H_,op,rz=test(7,.002,.0002,5);g=np.array(dz)[a][:-1];mc={}
    for x,y in zip(g,q):mc.setdefault((x.year,x.month),[]).append(y)
    print('miesiące',{f'{k[1]}.{k[0]%100}':f'{np.sum(v):+.1%}' for k,v in mc.items()});w=(H_[a]*np.nan_to_num(Fn[a])/5);wr=(H_[a]*(rs-rp)[a]/5);o_=w.sum(0)+wr.sum(0);i=np.argsort(-o_);print('monety',[(S[j],f'{w[:,j].sum():+.1%}',f'{wr[:,j].sum():+.1%}',int(H_[a][:,j].sum()),f'{kosz[j]:.2%}') for j in list(i[:10])+list(i[-6:])])
