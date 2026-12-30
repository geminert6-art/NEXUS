// Render deterministic monochrome dust lanes and a deep field to portable pixmap.
#include <cmath>
#include <vector>
#include <random>
#include <algorithm>
#include <cstdio>
using namespace std;
constexpr int W=2400,H=1500;
float radiance[H][W];
mt19937 rnd(611223);
double r(){return double(rnd())/rnd.max();}
double noise(double x,double y){
 int a=floor(x),b=floor(y);double dx=x-a,dy=y-b;dx=dx*dx*(3-2*dx);dy=dy*dy*(3-2*dy);
 auto v=[](int i,int j){unsigned int n=unsigned(i)*584759u+unsigned(j)*17832173u;n=(n^(n>>13))*1597334677u;return double(n^(n>>17))/4294967295.;};
 return ((1-dx)*v(a,b)+dx*v(a+1,b))*(1-dy)+((1-dx)*v(a,b+1)+dx*v(a+1,b+1))*dy;
}
double fbm(double x,double y){
 double n=0,amp=.49;for(int k=0;k<8;k++){n+=amp*noise(x,y);double t=x;x=x*1.82+y*.96+42;y=y*1.82-t*.96;amp*=.53;}return n;
}
void star(double x,double y,double size,double a){
 int w=ceil(size*3);
 for(int j=max(0,int(y)-w);j<=min(H-1,int(y)+w);j++)for(int i=max(0,int(x)-w);i<=min(W-1,int(x)+w);i++)
 radiance[j][i]+=a*exp(-((x-i)*(x-i)+(y-j)*(y-j))/(size*size));
}
int main(){
 for(int j=0;j<H;j++)for(int i=0;i<W;i++){
 double x=(i-W*.5)/H,y=(j-H*.5)/H;
 double t=y+x*.42-.055*sin(x*6)+.085;
 double a=fbm(4*x+13,8*t+11),b=fbm(10*x+a*3,22*t+a*4);
 double g=exp(-pow((t+.15*(a-.5))/.155,2))*exp(-x*x*1.7);
 radiance[j][i]=2.6+1.55*r()+g*max(0.,a*.78+b*.65-.405)*33+4*a;
 }
 for(int k=0;k<31000;k++){
 double x=r()*W,y=r()*H;
 if(k<17500){double t=(x-W*.5)/H;y=H*(.415-t*.42+.055*sin(t*6)+.12*(r()+r()+r()-1.5));}
 double s=pow(r(),9);star(x,y,.36+.55*s,(11+125*s)*(.23+.72*r()));
 if(s>.85)star(x,y,2.3,5);
 }
 printf("P6\n%d %d\n255\n",W,H);
 for(auto &row:radiance)for(float val:row){double c=min(229.,double(val));putchar(c*.97);putchar(c);putchar(c*1.06);}
}
