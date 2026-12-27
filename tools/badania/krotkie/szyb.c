// wyjścia dla kupna po cenie zamknięcia godziny i: cel, stop, stop kroczący, maks. godzin; w jednej świecy najpierw stop (ostrożnie)
#include <math.h>
void wyj(long n,const int*I,const int*J,const float*H,const float*L,const float*C,long T,long N,double cel,double stop,double kro,int maxg,double*r,int*g){
 for(long e=0;e<n;e++){long i=I[e],j=J[e];double c0=C[i*N+j],mx=c0,last=c0,w=NAN;int k;for(k=1;k<=maxg;k++){if(i+k>=T)break;double h=H[(i+k)*N+j],l=L[(i+k)*N+j],c=C[(i+k)*N+j];if(!(c>0))continue;
   double s=c0*(1-stop);if(kro>0&&mx*(1-kro)>s)s=mx*(1-kro);if(l<=s){w=s/c0-1;break;}if(cel>0&&h>=c0*(1+cel)){w=cel;break;}if(h>mx)mx=h;last=c;}
  if(isnan(w))w=last/c0-1;r[e]=w;g[e]=k>maxg?maxg:k;}}
