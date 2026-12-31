// アプリの Shaders.txt を、ブラウザ(WebGL2)用に書き直したもの
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
uniform mat4 vp, lightVP; uniform vec3 cam, light; uniform vec4 screen; uniform sampler2D P, Sh, SM; uniform sampler3D SD, NT; uniform vec3 sdLo, sdDim; uniform float sdH; uniform vec4 look[23];
float h1(uint x){ x^=x>>16; x*=0x7feb352dU; x^=x>>15; x*=0x846ca68bU; x^=x>>16; return float(x&0xffffffu)/16777216.0; }
float sat(float x){ return clamp(x,0.0,1.0); }
float sdf(vec3 p){ return textureLod(SD,((p-sdLo)/sdH+.5)/sdDim,0.0).x*7.9375; }
vec3 srgb(vec3 c){ return mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1.0/2.4))-.055,step(vec3(.0031308),c)); }
vec3 tone(vec3 c){ c*=1.05; c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.0,1.0); c=mix(c,c*c*(3.0-2.0*c),.14); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.07); return clamp(c*mix(vec3(1.02,.985,1.01),vec3(1.012,1.0,.982),l),0.0,1.0); }
vec2 smq(vec3 p,out float z){ vec4 c=lightVP*vec4(p,1); z=c.z*.5+.5; return c.xy*.5+.5; }
vec3 hairLit(vec3 w,vec3 T,vec3 c,float sh,float ao){ vec3 V=normalize(cam-w),Lg=light; float tl=clamp(dot(T,Lg),-1.0,1.0),tv=clamp(dot(T,V),-1.0,1.0),sl=sqrt(1.0-tl*tl),sv=sqrt(1.0-tv*tv);
  float base=sl*.75+.25; vec3 nrm=normalize(V-T*tv+1e-4); float wrap=sat(dot(nrm,Lg)*.45+.55),an=acos(tl)+acos(tv)-3.14159,s1=sat(cos(an+.13)),s2=sat(cos(an-.22));
  vec3 key=vec3(1.0,.95,.88)*2.5,rim=vec3(.80,.88,1.0),o=c*key*base*wrap*mix(.08,1.0,sh)*.50; o+=key*(pow(s1,90.0)*.036+pow(s2,22.0)*sqrt(c)*c*1.25)*sh*(.4+.6*wrap);
  vec3 L2=normalize(vec3(-.75,.35,-.75)); float t2=clamp(dot(T,L2),-1.0,1.0); o+=rim*pow(sat(sqrt(1.0-t2*t2)*sv-t2*tv),14.0)*(c*.7+.008)*ao*.8;
  vec3 amb=mix(vec3(.46,.42,.40),vec3(.78,.80,.86),nrm.y*.5+.5); return srgb(tone(o+c*amb*ao*ao*(.45+.55*sh)*.55)); }
vec3 studio(vec3 d,float r){ vec2 f=normalize(light.xz+1e-5); d=vec3(d.x*f.y-d.z*f.x,d.y,dot(d.xz,f)); vec3 c=mix(vec3(.34,.27,.23),vec3(.62,.66,.74),smoothstep(-.5,.8,d.y)); float s=.06+r*.6;
  #define BOX(C,W,H) { vec3 q=normalize(C),a=normalize(cross(vec3(0,1,0),q)),b=cross(q,a); float z=dot(d,q); if(z>.05){ vec2 e=abs(vec2(dot(d,a),dot(d,b))/z); k=(1.0-smoothstep(W-s,W+s,e.x))*(1.0-smoothstep(H-s,H+s,e.y)); } else k=0.0; }
  float k; BOX(vec3(.35,.75,.9),.42,.5) c+=vec3(1,.95,.87)*4.5*k; BOX(vec3(-1,.25,.25),.13,.9) c+=vec3(.82,.90,1)*2.4*k; BOX(vec3(.9,.2,-.7),.2,.7) c+=vec3(1,.93,.85)*1.6*k; return c; }
vec4 nz(vec3 p){ vec4 v=textureLod(NT,p/32.0+.5/32.0,0.0); return vec4(v.x,v.yzw*2.0-1.0); }
`;
const HAIRP = `
const int PW=16; vec4 px(int i,int k){ return texelFetch(P,ivec2((i&63)*PW+k,i>>6),0); } vec4 sx(int i,int k){ return texelFetch(Sh,ivec2((i&63)*PW+k,i>>6),0); }
vec3 at(int i,float s){ s=clamp(s,0.0,14.9999); int k=int(s); return mix(px(i,k).xyz,px(i,k+1).xyz,s-float(k)); }
`;
// 巻いた毛の形。C の1つ目: 半径, ω(負なら毛先だけの曲げ -1内 -2外), 始まり, 位相か角度 / 2つ目: 元の長さ, 束の親, つかんだ所(0なら離れている), 横の位置。engine.js の #shape と同じ式
const CURLP = HAIRP + `
uniform sampler2D C; uniform vec4 iron; uniform vec3 ironA; uniform float wind; const float WP=1.35;
vec3 arcAt(int i,float F,float a,out vec3 d){ float s=min(15.0*pow(clamp(a/F,0.0,1.0),1.0/WP),14.9999); int k=int(s); float f=s-float(k); vec3 A=px(i,max(k-1,0)).xyz,B=px(i,k).xyz,D=px(i,k+1).xyz,E=px(i,min(k+2,15)).xyz,g=D-A,h=2.0*A-5.0*B+4.0*D-E,j=3.0*(B-D)+E-A; d=g+f*(2.0*h+f*3.0*j)+1e-5; return B+.5*f*(g+f*(h+f*j)); }
vec3 shape(int i,float a,out vec3 T){ ivec2 uv=ivec2((i&63)*2,i>>6); vec4 c=texelFetch(C,uv,0),g=texelFetch(C,uv+ivec2(1,0),0); float F=g.x,w=g.z>0.0?wind:0.0,r2=h1(uint(i)+22U); bool bend=c.y<0.0; float amp=bend?0.0:c.x,x=max(a-c.z,0.0)/4.0,k=amp*c.y,ce=sqrt(1.0-min(k*k,.72)),S=smoothstep(0.0,1.0,x),b=a; vec3 d;
  if(amp>0.0) b-=(1.0-w)*(1.0-ce)*4.0*(x<1.0?x*x*x*(1.0-.5*x):x-.5); if(bend) b=min(b,c.z); vec3 p=arcAt(i,F,b,d); T=normalize(d);
  if(amp>0.0){ int gi=int(g.y); if(gi!=i){ float gF=texelFetch(C,ivec2((gi&63)*2+1,gi>>6),0).x; vec3 q=arcAt(gi,gF,b,d); float m=mix((.28+.4*sat(amp*1.2))*mix(.6,1.0,h1(uint(i)+2U)),.9,sat(amp*1.1))*S*(1.0-smoothstep(gF*.75,gF,a))*(1.0-w)*(1.0-smoothstep(1.5,4.0,distance(p,q))); p=mix(p,q,m); T=normalize(mix(T,normalize(d),m)); }
    vec3 n1=normalize(cross(T,vec3(.3,.2,1))+1e-5),n2=cross(T,n1); float rr=amp*S*mix(.8,1.12,r2)*(1.0-w),ph=c.y*a+c.w; p+=(n1*cos(ph)+n2*sin(ph))*rr; T=normalize(T*mix(1.0,ce,S)+(n2*cos(ph)-n1*sin(ph))*rr*c.y); }
  if(bend&&a>c.z){ vec3 o=normalize(vec3(p.x,0,p.z+2.0)); o=normalize(o-T*dot(o,T)+1e-4); if(c.y>-1.5) o=-o; float rr=c.x*mix(.9,1.15,r2),th=min((a-c.z)/rr,c.w*(1.0-w)),re=a-c.z-th*rr; p+=T*(rr*sin(th)+re*cos(th))+o*(rr*(1.0-cos(th))+re*sin(th)); T=T*cos(th)+o*sin(th); }
  if(w>0.0){ vec3 X=normalize(cross(ironA,abs(ironA.y)<.9?vec3(0,1,0):vec3(1,0,0))),Y=cross(ironA,X); float e=max(a-g.z,0.0),R=iron.w+.12+.25*h1(uint(i)),th=e/R; vec3 q=iron.xyz+ironA*(g.w+min(e*.1,3.5)-1.0)+(X*cos(th)+Y*sin(th))*R; if(a>=g.z){ p=mix(p,q,w); T=normalize(mix(T,Y*cos(th)-X*sin(th)+ironA*.1,w)+1e-5); } else p+=(q-arcAt(i,F,g.z,d))*pow(a/g.z,3.0)*w; return p; }
  float want=min(.06+.22*r2,(a-.8)*.3); if(want>0.0) for(int j=0;j<2;j++){ float v=sdf(p); if(v>=want) break; vec2 h=vec2(.5,-.5); p+=normalize(h.xyy*sdf(p+h.xyy)+h.yyx*sdf(p+h.yyx)+h.yxy*sdf(p+h.yxy)+h.xxx*sdf(p+h.xxx)+1e-5)*(want-v); }
  return p; }
`;
const VBACK = `void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.0-1.0; q=p; gl_Position=vec4(p,.9999,1); }`;
export const SH = {
hair: [HEAD + HAIRP + `layout(location=0) in float len; layout(location=1) in vec3 col; layout(location=2) in float id; uniform float seg,wid,bright; flat out vec3 cc; out vec3 vc; out float side;
void main(){ int i=int(id),k=gl_VertexID>>1; float f=float(k)/seg,s=f*len*15.0; vec3 p=at(i,s),t=normalize(at(i,min(s+.5,15.0))-at(i,max(s-.5,0.0))+1e-6); int a=int(min(s,14.999)); vec2 l=mix(sx(i,a).xy,sx(i,a+1).xy,s-float(a));
  vec3 V=cam-p; float pxs=length(V)*screen.z/screen.y,hw=max(wid*mix(.7,1.2,h1(uint(i)+41U)),pxs*.72)*(f>.93?.62:1.0); side=(gl_VertexID&1)==1?1.0:-1.0; vc=hairLit(p,t,col*col,l.x,l.y); cc=vc; gl_Position=vp*vec4(p+normalize(cross(t,V)+1e-6)*side*hw,1); if(len<=0.0) gl_Position=vec4(2,2,2,1); }`,
 HEAD + `in vec3 vc; in float side; out vec4 o; void main(){ o=vec4(vc*(1.0-.12*side*side),1); }`],
hairC: [HEAD + CURLP + `layout(location=0) in float len; layout(location=1) in vec3 col; layout(location=2) in float id; uniform float seg,wid,bright; flat out vec3 cc; out vec3 vc; out float side;
void main(){ int i=int(id),k=gl_VertexID>>1; float f=float(k)/seg,s=15.0*len*pow(f,1.0/WP); vec3 t,p=shape(i,f*pow(max(len,0.0),WP)*texelFetch(C,ivec2((i&63)*2+1,i>>6),0).x,t); int a=int(min(s,14.999)); vec2 l=mix(sx(i,a).xy,sx(i,a+1).xy,s-float(a));
  vec3 V=cam-p; float pxs=length(V)*screen.z/screen.y,hw=max(wid*mix(.7,1.2,h1(uint(i)+41U)),pxs*.72)*(f>.93?.62:1.0); side=(gl_VertexID&1)==1?1.0:-1.0; vc=hairLit(p,t,col*col,l.x,l.y); cc=vc; gl_Position=vp*vec4(p+normalize(cross(t,V)+1e-6)*side*hw,1); if(len<=0.0) gl_Position=vec4(2,2,2,1); }`,
 HEAD + `in vec3 vc; in float side; out vec4 o; void main(){ o=vec4(vc*(1.0-.12*side*side),1); }`],
hairS: [HEAD + HAIRP + `layout(location=0) in float len; layout(location=2) in float id; uniform float seg; void main(){ int i=int(id),k=gl_VertexID>>1; float s=float(k)/seg*len*15.0; vec3 p=at(i,s),t=normalize(at(i,min(s+.5,15.0))-at(i,max(s-.5,0.0))+1e-6); float sd=(gl_VertexID&1)==1?1.0:-1.0; gl_Position=lightVP*vec4(p+normalize(cross(t,light)+1e-6)*sd*.052,1); }`,
 HEAD + `void main(){}`],
hairCS: [HEAD + CURLP + `layout(location=0) in float len; layout(location=2) in float id; uniform float seg; void main(){ int i=int(id),k=gl_VertexID>>1; vec3 t,p=shape(i,float(k)/seg*pow(max(len,0.0),WP)*texelFetch(C,ivec2((i&63)*2+1,i>>6),0).x,t); float sd=(gl_VertexID&1)==1?1.0:-1.0; gl_Position=lightVP*vec4(p+normalize(cross(t,light)+1e-6)*sd*.052,1); }`,
 HEAD + `void main(){}`],
bake: [`#version 300 es
void main(){ gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.0-1.0,0,1); }`,
 HEAD + CURLP + `out vec4 o; void main(){ ivec2 e=ivec2(gl_FragCoord.xy); vec3 p=texelFetch(P,e,0).xyz,t; int i=e.y*64+e.x/PW; ivec2 uv=ivec2((i&63)*2,i>>6); float F=texelFetch(C,uv+ivec2(1,0),0).x; if(texelFetch(C,uv,0).x>0.0||texelFetch(C,uv+ivec2(1,0),0).z>0.0) p=shape(i,F*pow(float(e.x%PW)/15.0,WP),t); float z,acc=0.0; vec2 q=smq(p,z); vec2 of[5]=vec2[5](vec2(0),vec2(-.9,-.5),vec2(.5,-.9),vec2(.9,.5),vec2(-.5,.9)); for(int a=0;a<5;a++){ float d=(z-textureLod(SM,q+of[a]*1.6/1024.0,0.0).x)*90.0; acc+=exp(-max(d-.16,0.0)*1.15); }
  o=vec4(acc/5.0,mix(.34,1.0,smoothstep(.05,1.9,sdf(p))),0,1); }`],
mesh: [HEAD + `layout(location=0) in vec3 pos; layout(location=1) in vec3 nrm; layout(location=2) in vec3 rst; layout(location=3) in float rw; layout(location=4) in float scalp; layout(location=5) in float clo; uniform float sc; out vec3 w,n,col; out vec4 m;
float soft(vec3 p){ float z,acc=0.0; vec2 q=smq(p,z); vec2 d[8]=vec2[8](vec2(.2,0),vec2(-.26,.24),vec2(.04,-.45),vec2(.33,.43),vec2(-.6,-.11),vec2(.56,-.38),vec2(-.19,.71),vec2(-.32,-.73)); for(int i=0;i<8;i++) acc+=exp(-max((z-textureLod(SM,q+d[i]*4.5/1024.0,0.0).x)*90.0-.2,0.0)); return acc/8.0; }
void main(){ w=pos/sc; n=nrm; col=rst/sc; float ao=sat(.30+.42*sat(sdf(w+n*.9)/.9)+.30*sat(sdf(w+n*2.6)/2.6)); m=vec4(scalp,clo,rw*255.0/80.0,ao); shv=soft(w+n*.22); gl_Position=vp*vec4(w,1); }`.replace('out vec4 m;', 'out vec4 m; out float shv;'),
 HEAD + `in vec3 w,n,col; in vec4 m; in float shv; out vec4 oo;
float ex(float a){ return exp(-a*a); } float hs(vec3 p){ return fract(sin(dot(p,vec3(12.98,78.23,37.7)))*43758.5); }
float browAt(float x,float y){ float k=(x-1.25)/3.55; if(k<-.12||k>1.1) return 0.0; float q=clamp(k,0.0,1.0)*8.0; int a=min(int(q),7); vec2 m=mix(look[14+a].xy,look[15+a].xy,q-float(a)); float e=(y-m.x)/max(m.y,.05); return (1.0-smoothstep(.25,1.35,e))*smoothstep(-1.25,-.55,e)*smoothstep(-.10,.30,k)*(1.0-smoothstep(.92,1.06,k)); }
void main(){ vec3 N=normalize(n),V=normalize(cam-w),Lg=light,p=w; float sh=shv,ao=m.w,x=abs(p.x),nv=sat(dot(N,V)); vec3 key=vec3(1,.95,.88)*2.5,rim=vec3(.80,.88,1),H=normalize(Lg+V),L2=normalize(vec3(-.75,.35,-.75)),amb=mix(vec3(.50,.42,.38),vec3(.78,.80,.86),N.y*.5+.5),o;
  if(m.y>.5){ vec3 c=look[2].xyz; float band=(1.0-smoothstep(.6,.75,abs(p.y+13.2)))*step(length(p.xz-vec2(0,-3.4)),7.3); c=mix(c,look[2].xyz*.55,band); vec4 wn=nz(p*vec3(9,3,9)); N=normalize(N+(wn.yzw-N*dot(wn.yzw,N))*.10); float dl=sat(dot(N,Lg)*.8+.2);
    o=c*(.95+.08*wn.x)*(key*dl*sh*.42+amb*.62*mix(.35,1.0,ao))+pow(1.0-nv,3.0)*rim*.12+studio(reflect(-V,N),.85)*.05*ao+pow(sat(dot(N,H)),24.0)*.06*sh; oo=vec4(srgb(tone(o)),1); return; }
  p=col; x=abs(p.x); vec3 c=look[0].xyz; vec4 fe=look[6]; float dk=1.0-smoothstep(.10,.45,c.x),face=smoothstep(1.0,4.0,p.z);
  float cheek=ex((x-4.1)/1.9)*ex((p.y+2.3)/1.7)*face,nose=exp(-x*x/1.2)*ex(p.y+2.6)*face,chin=exp(-x*x/3.0)*ex((p.y+8.9)/1.2)*face; c=mix(c,c*vec3(1.06,.72,.68),sat(cheek*fe.w+nose*.22+chin*.14));
  float lid=ex((x-3.0)/1.7)*ex((p.y-.45)/.75)*face; c=mix(c,c*vec3(.93,.72,.66),lid*.45);
  c=mix(c,look[7].xyz,look[7].w*sat(ex((x-3.05)/1.75)*ex((p.y-.75)/.85)*1.3)*face*step(-.55+.10*(x-3.0)*(x-3.0),p.y));
  if(fe.x>0.0){ vec2 fq=p.xy*4.2,ic=floor(fq); float hh=hs(vec3(ic,3)); vec2 ce=vec2(hs(vec3(ic,5)),hs(vec3(ic,7)))*.6+.2; float dd=length(fract(fq)-ce),reg=ex((x-2.6)/2.4)*ex((p.y+1.7)/1.6)*face; c*=1.0-fe.x*.5*step(1.0-reg*.75,hh)*(1.0-smoothstep(.10,.26,dd))*vec3(.45,.8,1); }
  if(look[8].z>.5){ float md=length(p.xy-look[8].xy); c=mix(c,vec3(.05,.025,.018),(1.0-smoothstep(.09,.15,md))*.85*face); }
  float my=-5.52+.035*x*x+.05*exp(-x*x/.12),lip=smoothstep(.42,.72,m.z)*step(2.0,p.z); if(lip>0.0){ vec3 lc=look[1].xyz*(1.0-.07*sin(p.x*17.0+nz(p*3.0).x*3.0)); c=mix(c,lc,lip*.72); } c*=1.0-.55*ex((p.y-my)/.075)*(1.0-smoothstep(1.45,1.95,x))*step(3.0,p.z);
  float ly=-.50+.10*(x-3.0)*(x-3.0),ll=ex((p.y-ly)/.06)*(1.0-smoothstep(1.35,1.62,abs(x-3.0)))*(1.0-smoothstep(3.05,3.75,x))*step(4.0,p.z); c*=1.0-.75*ll; float cy=.95-.17*(x-2.95)*(x-2.95); c*=1.0-look[10].x*ex((p.y-cy)/(.06+.02*look[10].y))*(1.0-smoothstep(1.1,1.6,abs(x-3.0)))*step(4.0,p.z);
  c=mix(c,c*.18+look[13].xyz*.75,browAt(x,p.y)*.72*step(2.0,p.z));
  float sc=m.x; if(sc>.15){ vec3 e=w-vec3(.6,10.5,-5); c=mix(c,mix(c*vec3(.97,.93,.90),look[3].xyz*1.25+.008,.84+.14*nz(p*9.0).x),smoothstep(.15,.8,sc)*.96)*(1.0-.6*exp(-dot(e,e)/7.0)*smoothstep(.15,.8,sc)); }
  vec4 n1=nz(p*26.0),n2=nz(p*5.0); c*=.975+.05*n2.x; vec3 bp=n1.yzw*.055*(1.0-lip); if(lip>0.0) bp+=nz(vec3(p.x*13.0,p.y*2.5,p.z*3.0)).yzw*.10*lip; N=normalize(N+bp-N*dot(bp,N));
  float zone=exp(-x*x/2.2)*face,rough=mix(.50,.40,zone)+(n1.x-.5)*.16; rough=mix(rough,.27,lip); rough=mix(rough,.75,sc);
  float nl=dot(N,Lg),wr=sat((nl+.35)/1.35); vec3 sss=mix(vec3(1,.42,.30),vec3(1),smoothstep(0.0,.55,wr)),shc=mix(mix(vec3(.42,.25,.21),vec3(.42,.34,.31),dk),vec3(1),sh); float pen=sh*(1.0-sh)*4.0; sss*=mix(vec3(1),vec3(1.2,.9,.84),pen*.8);
  o=c*(key*wr*wr*sss*shc*.50+amb*.62*mix(.62,1.0,sh)*mix(vec3(.52,.36,.32),vec3(1),ao)); o+=c*vec3(1,.28,.16)*pow(sat(dot(V,-Lg)*.5+.5),3.0)*smoothstep(6.0,7.5,abs(w.x))*.5;
  float fr=pow(1.0-nv,4.0),a2=rough*rough,exx=2.0/(a2*a2+1e-3),sp=pow(sat(dot(N,H)),exx)*(exx+8.0)*.0033; o+=key*sp*mix(.55,.80,lip)*sh*(1.0-ll)*(1.0-sc*.95); o+=studio(reflect(-V,N),rough)*(.026+.20*fr)*ao*(1.0-ll)*(1.0-sc*.7)*mix(1.0,1.8,lip); o+=rim*fr*.22+c*vec3(1,.55,.45)*pow(1.0-nv,2.5)*.10; o+=rim*c*pow(sat(dot(N,L2)),2.0)*.35;
  oo=vec4(srgb(tone(o)),1); }`],
meshS: [HEAD + `layout(location=0) in vec3 pos; uniform float sc; void main(){ gl_Position=lightVP*vec4(pos/sc,1); }`, HEAD + `void main(){}`],
lash: [HEAD + `layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; layout(location=3) in vec4 d; layout(location=4) in vec4 e; layout(location=5) in vec3 col; uniform float sc; out vec3 vc; out float side;
void main(){ int k=gl_VertexID>>1; vec4 q[5]=vec4[5](a,b,c,d,e); vec3 p=q[k].xyz/sc,t=normalize(q[min(k+1,4)].xyz-q[max(k-1,0)].xyz+1e-3); float wd=q[k].w/8000.0; vec3 V=cam-p; float pxs=length(V)*screen.z/screen.y; side=(gl_VertexID&1)==1?1.0:-1.0; vc=hairLit(p,t,col*col,.85,.9); gl_Position=vp*vec4(p+normalize(cross(t,V)+1e-6)*side*max(.009*wd,pxs*.42*wd),1); }`,
 HEAD + `in vec3 vc; in float side; out vec4 o; void main(){ o=vec4(vc,1); }`],
piece: [HEAD + `layout(location=0) in vec4 p0; layout(location=1) in vec4 ax; layout(location=2) in vec4 col; uniform float wid; out vec3 vc; out float side;
vec3 perp(vec3 t){ return normalize(cross(t,abs(t.y)<.9?vec3(0,1,0):vec3(1,0,0))); }
void main(){ float f=float(gl_VertexID>>1)/5.0,x=f*2.0-1.0; vec3 n=perp(ax.xyz),n2=cross(ax.xyz,n); n=n*cos(col.w*6.28)+n2*sin(col.w*6.28); vec3 p=p0.xyz+ax.xyz*x*.5*p0.w+n*ax.w*p0.w*(1.0-x*x-.5),t=normalize(ax.xyz-n*ax.w*4.0*x); float z; vec2 q=smq(p,z); float sh=exp(-max((z-textureLod(SM,q,0.0).x)*90.0-.3,0.0)*1.15); vec3 V=cam-p; float pxs=length(V)*screen.z/screen.y; side=(gl_VertexID&1)==1?1.0:-1.0; vc=hairLit(p,t,col.xyz,sh,.8); gl_Position=vp*vec4(p+normalize(cross(t,V)+1e-6)*side*max(wid,pxs*.72),1); }`,
 HEAD + `in vec3 vc; in float side; out vec4 o; void main(){ o=vec4(vc*(1.0-.12*side*side),1); }`],
prop: [HEAD + `layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; out vec3 w,n,col; out float mt;
vec3 perp(vec3 t){ return normalize(cross(t,abs(t.y)<.9?vec3(0,1,0):vec3(1,0,0))); }
void main(){ int v=gl_VertexID,qd=v/6,k=v%6,rx=qd%14,ry=qd/14; ivec2 of[6]=ivec2[6](ivec2(0),ivec2(1,0),ivec2(1),ivec2(0),ivec2(1),ivec2(0,1)); ivec2 g=ivec2(rx,ry)+of[k]; float th=6.28318*float(g.x)/14.0; vec3 T=normalize(b.xyz-a.xyz+1e-5),X=perp(T),Y=cross(T,X); bool top=g.y>5; float ph=(float(top?g.y-1:g.y)/9.0-.5)*3.14159; n=(X*cos(th)+Y*sin(th))*cos(ph)+T*sin(ph); w=(top?b.xyz:a.xyz)+n*(top?b.w:a.w); col=c.xyz; mt=c.w; gl_Position=vp*vec4(w,1); }`,
 HEAD + `in vec3 w,n,col; in float mt; out vec4 oo; void main(){ vec3 N=normalize(n),V=normalize(cam-w),H=normalize(light+V),er=studio(reflect(-V,N),mix(.55,.12,mt)); float nl=sat(dot(N,light)*.7+.3); vec3 dif=col*(nl*1.25+.42)+er*.05,met=col*(er*1.25+.10); vec3 o=mix(dif,met,mt)+pow(sat(dot(N,H)),70.0)*mix(.25,1.2,mt)+pow(1.0-sat(dot(N,V)),4.0)*.12; oo=vec4(srgb(tone(o)),1); }`],
back: [HEAD + `out vec2 q; ` + VBACK,
 HEAD + `in vec2 q; out vec4 o; void main(){ vec2 s=q*vec2(screen.x/screen.y,1); vec3 c=mix(look[5].xyz,look[4].xyz,smoothstep(-1.1,1.0,s.y)); c+=exp(-dot(s-vec2(.10,.25),s-vec2(.10,.25))*1.7)*.16; for(int k=0;k<7;k++){ float f=float(k); vec2 p=vec2(sin(f*2.4+.6)*.72,.15+.75*fract(f*.618)); float r=.05+.05*fract(f*.37); c+=vec3(1,.93,.82)*(1.0-smoothstep(r*.72,r,length(s-p)))*.045; } c*=1.0-.12*dot(s,s); o=vec4(srgb(c)+(fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.23)))*43758.5)-.5)/255.0,1); }`]
};
