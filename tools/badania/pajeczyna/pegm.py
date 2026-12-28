import sys;sys.path.insert(0,'G')
from oder import *
import warnings;warnings.filterwarnings('ignore')
def mm(m):
    K=wez('k5',m,1);B=wez('b5',m,0);K[K[:,4]<=0]=np.nan
    if np.isfinite(B[:,3]).sum()<2000 or np.isfinite(K[:,3]).sum()<500:return []
    bs=med24(K[:,3]/B[:,3]);usd=np.nan_to_num(K[:,4]*K[:,3]);cv=np.cumsum(usd);v24=np.full(NB,np.nan);v24[288:]=cv[288:]-cv[:-288]
    # ostatnia znana cena Krakena (do 2 h) i odchylenie przed świecą
    idx=np.where(np.isfinite(K[:,3]),np.arange(NB),-1);li=np.maximum.accumulate(idx);dv=K[li,3]/(B[li,3]*bs)-1;dv[(li<0)]=np.nan;pdv=np.r_[np.nan,dv[:-1]]
    pc=np.r_[np.nan,B[:-1,3]];v=np.r_[np.nan,v24[:-1]];O=[]
    # gęstość handlu: ile świec z doby miało transakcje
    g=np.cumsum(np.isfinite(K[:,3]));gz=np.full(NB,np.nan);gz[288:]=(g[288:]-g[:-288])/288;gz=np.r_[np.nan,gz[:-1]]
    for zn in(1,-1):
        kr=K[:,2] if zn>0 else K[:,1];bl=np.fmin(B[:,2],pc) if zn>0 else np.fmax(B[:,1],pc);bh=np.fmax(B[:,1],pc) if zn>0 else np.fmin(B[:,2],pc)
        pew=zn*(1-kr/(bl*bs));moze=zn*(1-kr/(bh*bs));w=np.flatnonzero((moze>.02)&(v>2e4)&(v<=2e5)&(usd>300))
        for i in w:O.append((m,i,zn,pew[i],moze[i],pdv[i]*zn,v[i],usd[i],gz[i],bs[i],zn*(B[i,3]*bs[i]/K[i,3]-1)))
    return O
if __name__=='__main__':
    import pandas as pd
    P=[m for m in [x[1] for x in json.load(open('kr/instr.json'))]+[z[0] for z in json.load(open('G/wyc_z.json'))] if glob.glob(f'b5/{m}_*.npy')];P=list(dict.fromkeys(P))
    with ProcessPoolExecutor(2) as ex:R=[x for r in ex.map(mm,P,chunksize=4) for x in r]
    D=pd.DataFrame(R,columns='m i zn pew moze pdv v24 uf gest bs zamk'.split());D['rok']=pd.to_datetime(T0+D.i*M5,unit='ms').dt.year;D.to_pickle('G/pegm.pkl')
