import json,glob,os,numpy as np,time
t0=1672531200000;K=3600000;n=int((time.time()*1000-t0)//K)+1;F={}
for k in('h1','h1dead'):
    for f in glob.glob(k+'/*.json'):F[os.path.basename(f)[:-5]+('†' if k!='h1' else '')]=f
S=sorted(F);A=np.full((5,n,len(S)),np.nan,np.float32)
for j,s in enumerate(S):
    d=json.load(open(F[s]))
    if len(d)<200:continue
    x=np.array([r[:6] for r in d],float);i=((x[:,0]-t0)//K).astype(int);ok=(i>=0)&(i<n);A[:,i[ok],j]=x[ok,1:6].T
np.savez('G/h.npz',A=A,S=np.array(S));print(A.shape,np.isfinite(A[3]).sum(1)[[500,n//2,-3]])
