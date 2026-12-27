import sys;sys.path.insert(0,'G')
from szyb import *
print('koszt kupna i sprzedaży razem 0,3% już odjęty')
W={'+5–10% w dobę':(Z[24]>.05)&(Z[24]<=.1),'+10–20% w dobę':(Z[24]>.1)&(Z[24]<=.2),'ponad +20% w dobę':Z[24]>.2,'+3% w godzinę':Z[1]>.03,'+5% w godzinę':Z[1]>.05,'+10% w godzinę':Z[1]>.1,'+10% w 4 h':Z[4]>.1,'+10% w dobę i obrót 3x':(Z[24]>.1)&(v24>3*v7),'+10% w dobę, a BTC spada':(Z[24]>.1)&(Z[24][:,[b]]<-.01)}
for nm,m in W.items():
    I,J=zdarz(m&ok)
    for et,q in(('bessa',bessa[I]),('hossa',~bessa[I])):
        i,j=I[q],J[q];R=[];
        for g in(1,4,12,24,48,72):r=wyj(i,j,g=g)[0]-KO;R.append(f'{g}h {r.mean():+.2%}/{(r>0).mean():.0%}')
        mx=np.array([np.nanmax(H[a+1:a+49,c]) if a+1<T and np.isfinite(H[a+1:a+49,c]).any() else np.nan for a,c in zip(i,j)])/C[i,j]-1;mn=np.array([np.nanmin(L[a+1:a+49,c]) if a+1<T and np.isfinite(L[a+1:a+49,c]).any() else np.nan for a,c in zip(i,j)])/C[i,j]-1
        print(f'{nm:26} {et} n{len(i):6d} | '+' '.join(R)+f' | w 48h dotknęło +2%: {(mx>.02).mean():.0%}, +5%: {(mx>.05).mean():.0%}, -5%: {(mn<-.05).mean():.0%}')
