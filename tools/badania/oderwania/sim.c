// Symulacja sekunda po sekundzie na jednym kontrakcie. Wejście: transakcje Krakena (ms, cena, ilość, strona biorącego), cena Binance co sekundę.
#include <math.h>
#include <stdlib.h>
#include <string.h>
typedef struct{double y,ys,lat,tmax,prog,poj,fm,ft,eps,hl,skok,win,okno;}U; // y: min. oddalenie, ys: mnożnik zmienności, lat: opóźnienie s, tmax: maks. s, prog: próg przestawienia, poj: $ na wejście, eps: zysk ponad uczciwą, hl: półokres różnicy giełd
// wynik: tablica [t_in, zn, cena_in, $; t_out, cena_out, wynik netto, powód, y]
int sim(long nt,const double*T,const double*P,const double*Q,const double*S,long n,const float*B,double t0,const U*u,double*out,int maxo){
  double bas=NAN;double*F=malloc(n*sizeof(double)),*V=malloc(n*sizeof(double));long k=0;double lp=NAN,var=0,lastb=NAN;long widz=0;double px=NAN;long ls=0;
  // uczciwa cena na koniec każdej sekundy
  for(long s=0;s<n;s++){double te=t0+(s+1)*1000.;double b=B[s];if(!(b>0))b=lp;int byl=0;while(k<nt&&T[k]<te){px=P[k];k++;widz++;byl=1;}
    if(byl&&lp>0){double q=px/lp-1;if(isnan(bas)){if(fabs(q)<.05)bas=q;}else{double d=q-bas,dt=s-ls;if(dt>120)dt=120;if(d>.01)d=.01;if(d<-.01)d=-.01;bas+=d*(1-exp(-log(2)*dt/u->hl));}ls=s;}
    if(b>0){if(lp>0&&s%10==0){double r=lastb>0?b/lastb-1:0;var+=(r*r-var)*(1-exp(-log(2)/180.));lastb=b;}lp=b;}
    F[s]=(widz>=20&&s>900)?lp*(1+bas):NAN;V[s]=sqrt(var*6);} // V: typowy ruch na minutę
  // po skoku ceny Binance >skok w win sekund: przez okno sekund wolno grać tylko PRZECIW skokowi
  char*G=calloc(n,1);if(u->skok>0){long w=(long)u->win,ok=(long)u->okno;long do_=-1;int zn=0;for(long s=w;s<n;s++){if(B[s]>0&&B[s-w]>0){double m=B[s]/B[s-w]-1;if(fabs(m)>u->skok){do_=s+ok;zn=m>0?2:1;}}if(s<=do_)G[s]=zn;}}
  int no=0;k=0;int lat=(int)u->lat;double lv[2]={NAN,NAN},yy[2]={0,0};int poz=0;double il=0,ce=0,ti=0,yi=0;double wyj=NAN;double blok=0;double zb=0;
  for(long s=0;s<n;s++){long i=s-1-lat;double f=i>=0?F[i]:NAN;double te=t0+(s+1)*1000.;
    if(!isnan(f)){double y=u->y;if(u->ys*V[i]>y)y=u->ys*V[i];
      for(int z=0;z<2;z++){double c=f*(1-(z?-1:1)*y);if(u->skok>0&&G[i]!=z+1){lv[z]=NAN;continue;}if(isnan(lv[z])||fabs(c/lv[z]-1)>u->prog){lv[z]=c;yy[z]=y;}}
      if(poz){double c=f*(1+poz*u->eps);if(isnan(wyj)||fabs(c/wyj-1)>u->prog)wyj=c;}}
    else {lv[0]=lv[1]=NAN;}
    while(k<nt&&T[k]<te){double p=P[k],q=Q[k],sd=S[k],t=T[k];k++;
      if(!poz){for(int z=0;z<2;z++){int zn=z?-1:1;if(isnan(lv[z])||t<blok)continue;if(zn*sd<0&&zn*(p/lv[z]-1)<-1e-6){poz=zn;ce=lv[z];double mx=u->poj/ce;il=q<mx?q:mx;ti=t;yi=yy[z];zb=0;wyj=NAN;double c=f*(1+poz*u->eps);wyj=c;break;}}}
      else {
        if(poz*sd<0&&t-ti<60000&&!isnan(ce)&&poz*(p/ce-1)<-1e-6&&il*ce<u->poj){double d=u->poj/ce-il;il+=q<d?q:d;} // dopełnienie po tej samej cenie w pierwszej minucie
        else if(t>ti+1000*(1+lat)&&poz*sd>0&&!isnan(wyj)&&poz*(p/wyj-1)>1e-6&&(zb+=q)>=il){if(no<maxo){double*o=out+9*no++;o[0]=ti;o[1]=poz;o[2]=ce;o[3]=il*ce;o[4]=t;o[5]=wyj;o[6]=poz*(wyj/ce-1)-2*u->fm;o[7]=1;o[8]=yi;}poz=0;blok=t+2000;wyj=NAN;}
      }}
    if(poz&&te-ti>u->tmax*1000){double p=k>0?P[k-1]:ce;double r=poz*(p/ce-1)-u->fm-u->ft-.0005;if(no<maxo){double*o=out+9*no++;o[0]=ti;o[1]=poz;o[2]=ce;o[3]=il*ce;o[4]=te;o[5]=p;o[6]=r;o[7]=2;o[8]=yi;}poz=0;blok=te+2000;wyj=NAN;}
  }
  free(F);free(V);free(G);return no;}
