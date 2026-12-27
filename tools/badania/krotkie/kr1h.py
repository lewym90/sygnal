# godzinowe świece z transakcji Krakena (także wycofane kontrakty) + obrót
import sys;sys.path.insert(0,'G')
from oder import *
def one(m):
    K=wez('k5',m,1);v=np.nan_to_num(K[:,4]*K[:,3]);K[K[:,4]<=0]=np.nan;n=NB//12;X=K[:n*12].reshape(n,12,5);import warnings;warnings.filterwarnings('ignore')
    ok=np.isfinite(X[:,:,3]).any(1);o=np.full((5,n),np.nan,np.float32)
    f=np.isfinite(X[:,:,3]);a=f.argmax(1);l=11-f[:,::-1].argmax(1);r=np.arange(n)
    o[0]=np.where(ok,X[r,a,0],np.nan);o[1]=np.nanmax(X[:,:,1],1);o[2]=np.nanmin(X[:,:,2],1);o[3]=np.where(ok,X[r,l,3],np.nan);o[4]=v[:n*12].reshape(n,12).sum(1);return m,o
if __name__=='__main__':
    P=[x[1] for x in json.load(open('kr/instr.json'))]+[z[0]+'†' for z in json.load(open('G/wyc_z.json')) if z[0] not in {x[1] for x in json.load(open('kr/instr.json'))}]
    with ProcessPoolExecutor(2) as ex:R=dict(ex.map(one_,[p for p in P],chunksize=4)) if 0 else dict(ex.map(one,[p.rstrip('†') for p in P],chunksize=4))
    A=np.stack([R[p.rstrip('†')] for p in P],-1);np.savez('G/hk.npz',A=A,S=np.array(P));print(A.shape)
