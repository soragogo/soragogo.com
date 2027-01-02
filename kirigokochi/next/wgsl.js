// アプリの Shaders.txt の髪の計算と描画を、WebGPU(WGSL)に書き直したもの。式と数はアプリに合わせてある
// まだ入れていないもの: 結ぶ・編む・ワックス・1.1 のくし
const HEAD = `
struct UB { vp:mat4x4f, lvp:mat4x4f, cam:vec4f, light:vec4f, screen:vec4f, tool:vec4f, toolVel:vec4f, blade:vec4f, bladeP:vec4f, sdLo:vec4f, sdDim:vec4f, phys:vec4f, ironAxis:vec4f, cmd:vec4f, fx:vec4f, lod:vec4f, n:vec4u, clip:array<vec4f,8>, clipN:array<vec4f,8>, barPos:vec4f, barAxis:vec4f, plane:vec4f, pickAxis:vec4f, dye:vec4f, dyeP:vec4f }
struct Strand { root:vec4f, dir:vec4f, curl:vec4f, color:vec4f, grip:vec4f, st:vec4i }
struct Piece { p:vec4f, v:vec4f, a:vec4f, c:vec4f }
@group(0) @binding(0) var<uniform> U:UB;
@group(0) @binding(1) var SD:texture_3d<f32>;
@group(0) @binding(2) var LS:sampler;
@group(0) @binding(3) var SM:texture_depth_2d;
const PN=20u; const R=36u; const LN=19u;
fn sat(x:f32)->f32{ return clamp(x,0.,1.); }
fn ss(a:f32,b:f32,x:f32)->f32{ let t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); }
fn h1(y:u32)->f32{ var x=y; x^=x>>16u; x*=0x7feb352du; x^=x>>15u; x*=0x846ca68bu; x^=x>>16u; return f32(x&0xffffffu)/16777216.; }
fn sdf(p:vec3f)->f32{ return textureSampleLevel(SD,LS,((p-U.sdLo.xyz)/U.sdLo.w+.5)/U.sdDim.xyz,0.).x*7.9375; }
fn sdn(p:vec3f)->vec3f{ let e=vec2f(.5,0.); return normalize(vec3f(sdf(p+e.xyy)-sdf(p-e.xyy),sdf(p+e.yxy)-sdf(p-e.yxy),sdf(p+e.yyx)-sdf(p-e.yyx))+1e-5); }
fn perp(t:vec3f)->vec3f{ return normalize(cross(t,select(vec3f(1,0,0),vec3f(0,1,0),abs(t.y)<.9))); }
fn visible(p:vec3f)->bool{ let d=normalize(U.cam.xyz-p); var s=.9; for(var i=0;i<14;i++){ let v=sdf(p+d*s); if(v<-.15){ return false; } s+=max(v,.5); if(s>26.){ break; } } return true; }
`;
const LIT = `
fn tone(c0:vec3f)->vec3f{ var c=c0*1.05; c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),vec3f(0),vec3f(1)); c=mix(c,c*c*(3.-2.*c),vec3f(.14)); let l=dot(c,vec3f(.3,.59,.11)); c=mix(vec3f(l),c,vec3f(1.07)); return clamp(c*mix(vec3f(1.02,.985,1.01),vec3f(1.012,1.,.982),vec3f(l)),vec3f(0),vec3f(1)); }
fn smd(q:vec2f)->f32{ let n=vec2f(textureDimensions(SM)); if(q.x<0.||q.y<0.||q.x>=1.||q.y>=1.){ return 1.; } return textureLoad(SM,vec2i(q*n),0); }
fn shadowAt(p:vec3f,soft:f32)->f32{ let c=U.lvp*vec4f(p,1.); let q=c.xy*vec2f(.5,-.5)+.5; var ofs=array<vec2f,5>(vec2f(0),vec2f(-.9,-.5),vec2f(.5,-.9),vec2f(.9,.5),vec2f(-.5,.9)); var a=0.; for(var i=0;i<5;i++){ a+=exp(-max((c.z-smd(q+ofs[i]*soft/2048.))*90.-.12,0.)*1.15); } return a/5.; }
fn hairLit(w:vec3f,T:vec3f,c:vec3f)->vec3f{ let V=normalize(U.cam.xyz-w); let Lg=normalize(U.light.xyz); let sh=shadowAt(w,2.4); let ao=mix(.34,1.,ss(.05,1.9,sdf(w))); let tl=clamp(dot(T,Lg),-1.,1.); let tv=clamp(dot(T,V),-1.,1.); let sl=sqrt(1.-tl*tl); let sv=sqrt(1.-tv*tv);
  let base=sl*.75+.25; let nrm=normalize(V-T*tv+1e-4); let wrap=sat(dot(nrm,Lg)*.45+.55); let an=acos(tl)+acos(tv)-3.14159; let s1=sat(cos(an+.13)); let s2=sat(cos(an-.22));
  let key=vec3f(1.,.95,.88)*2.5; let rim=vec3f(.80,.88,1.); var o=c*key*base*wrap*mix(.08,1.,sh)*.50; o+=key*(pow(s1,90.)*.036+pow(s2,22.)*sqrt(c)*c*1.25)*sh*(.4+.6*wrap);
  let L2=normalize(vec3f(-.75,.35,-.75)); let t2=clamp(dot(T,L2),-1.,1.); o+=rim*pow(sat(sqrt(1.-t2*t2)*sv-t2*tv),14.)*(c*.7+.008)*ao*.8;
  let amb=mix(vec3f(.46,.42,.40),vec3f(.78,.80,.86),nrm.y*.5+.5); return tone(o+c*amb*ao*ao*(.45+.55*sh)*.55); }
`;
const CROSS = `
struct Hit { at:f32, seen:bool }
fn crossing(i:u32)->Hit{ let o=i*R; var hid=-1.; let asp=vec2f(U.screen.x/U.screen.y,1.); let A=U.blade.xy*asp; let e=U.blade.zw*asp-A; let c0=U.vp*vec4f(O[o].xyz,1.); var a=c0.xy/c0.w*asp;
  for(var k=1u;k<R;k++){ let c=U.vp*vec4f(O[o+k].xyz,1.); let b=c.xy/c.w*asp; let d=b-a; let den=d.x*e.y-d.y*e.x;
    if(abs(den)>1e-9){ let w=A-a; let t=(w.x*e.y-w.y*e.x)/den; let q=(w.x*d.y-w.y*d.x)/den; if(t>=0.&&t<=1.&&q>=-.02&&q<=1.02){ let h=mix(O[o+k-1u],O[o+k],t); if(visible(h.xyz)){ return Hit(h.w,true); } if(hid<0.){ hid=h.w; } } }
    a=b; } return Hit(hid,false); }
`;
const st = (i, name, type, rw) => `@group(1) @binding(${i}) var<storage,${rw ? 'read_write' : 'read'}> ${name}:${type};\n`;
const B = { S: [0, 'array<Strand>'], P: [1, 'array<vec4f>'], Q: [2, 'array<vec4f>'], O: [3, 'array<vec4f>'], F: [4, 'array<Piece>'], T: [5, 'array<atomic<u32>>'], C: [6, 'array<vec2u>'], K: [7, 'array<vec4f>'], G: [8, 'array<atomic<u32>>'], L: [9, 'array<u32>'], A: [10, 'array<atomic<u32>>'], W: [11, 'array<u32>'], H: [12, 'array<u32>'], GR: [8, 'array<u32>'], J: [13, 'array<u32>'], N: [14, 'array<f32>'], D: [15, 'array<u32>'], X: [5, 'array<f32>'] };
const use = (ro, rw = '') => ro.split(' ').filter(Boolean).map(k => st(B[k][0], k, B[k][1], false)).join('') + rw.split(' ').filter(Boolean).map(k => st(B[k][0], k, B[k][1], true)).join('');
const K = (ro, rw, code, extra = '') => ({ code: HEAD + use(ro, rw) + extra + code, bind: (ro + ' ' + rw).split(' ').filter(Boolean).map(k => [B[k][0], k === 'GR' ? 'G' : k]) });
const MAIN = '@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3u){ let i=id.x; ';

// 染めた色: 1本の毛に、根元から 3cm ごと16点。xyz=重ねた色がさえぎる分、w=ブリーチの進み(アプリと同じ式)
const DYED = `
fn lifted(base:vec3f,B:f32)->vec3f{ let W=vec3f(.86,.80,.74); let m=-log(clamp(base/W,vec3f(.004),vec3f(1.))); return max(base,W*exp(-m*pow(vec3f(1.-B*.97),vec3f(2.4,1.25,.65)))); }
fn dyed(i:u32,s:f32,base:vec3f,seed:u32)->vec3f{ let f=clamp(s/3.,0.,14.999); let k=u32(f); let q=mix(unpack4x8unorm(D[i*16u+k]),unpack4x8unorm(D[i*16u+k+1u]),f-f32(k)); if(max(max(q.x,q.y),max(q.z,q.w))<.004){ return base; }
  var c=base; if(q.w>.004){ c=lifted(base,q.w)*mix(1.,mix(.88,1.10,h1(seed+61u)),q.w); } let T=(1.-q.xyz)*(1.-q.xyz); return c*T+T*.013*max(q.x,max(q.y,q.z)); }
`;
const SIM = `
fn barAt(s:Strand)->vec3f{ return U.barPos.xyz+U.barAxis.xyz*s.grip.y; }
// ほかの髪の表面(gpu.js の #sense)。持った毛は、その外がわを通る
fn overHair(p:vec3f,gap:f32,w:f32)->vec3f{ let e=p-vec3f(0.,min(p.y,2.),-1.); let r=length(e); let x=(atan2(e.x,e.z)/6.2831853+.5)*64.-.5; let y=max(0.,select(12.+(2.-p.y)/1.1-.5,12.*(1.-atan2(e.y,max(length(e.xz),1e-4))/1.5707963)-.5,p.y>2.)); if(y>=39.){ return p; }
  let fx=floor(x); let a=x-fx; let i=u32((i32(fx)+64)&63); let i1=(i+1u)&63u; let j=u32(y); let b=y-f32(j); let Rr=mix(mix(X[j*64u+i],X[j*64u+i1],a),mix(X[j*64u+64u+i],X[j*64u+64u+i1],a),b)+gap; if(r<Rr){ return p+e/max(r,.01)*(Rr-r)*w; } return p; }
fn contraction(c:vec4f,s:f32,rl:f32)->f32{ if(c.y<0.){ return 1.; } let k=c.x*c.y*ss(c.z,c.z+rl,s); return sqrt(1.-min(k*k,.72)); }
fn combReach(x:vec3f)->f32{ let V=normalize(U.tool.xyz-U.cam.xyz); var r=x-U.tool.xyz; var z=dot(r,V); r-=V*z; if(dot(r,r)>U.tool.w*U.tool.w){ return 99.; }
  if(z>1.5){ for(var k=1;k<7;k++){ if(sdf(x-V*(f32(k)*1.7))<-.4){ return 99.; } } } z=select(max(-z-11.,0.),max(z-13.,0.),z>0.); return sqrt(dot(r,r)+z*z); }
fn simOne(i:u32){
  var s=S[i]; let b=i*PN; let Ln=s.root.w; let seg=Ln/f32(PN-1u); let dt=U.phys.x; let g=vec3f(0.,-U.phys.y,0.)*dt*dt; let rnd=h1(u32(s.st.w));
  let still=P[b].w; if(still>48.&&U.lod.z<.5&&s.st.x==0&&P[u32(s.st.z)*PN].w>40.){ return; } var mvx=0.;
  var pp=s.root.xyz; P[b]=vec4f(pp,0.);
  if(s.st.x==1){ let c=s.st.y&7; let A=U.clip[c].xyz; let N=U.clipN[c].xyz; let X=perp(N); let Y=cross(N,X); let sc=max(U.clip[c].w,.6); let D=distance(pp,A); let r2=h1(u32(s.st.w)+5u); let r3=h1(u32(s.st.w)+9u); let Rr=sc*(.55+.45*r2); // 留めた毛: 留め具まで頭にそって上がり、そこでまるまる
    for(var j=1u;j<PN;j++){ let a=f32(j)*seg; var q:vec3f; if(a<D){ let f=a/D; q=mix(pp,A,f); let want=.25+.5*rnd+.9*f*f; let d=sdf(q); if(d<want){ q+=sdn(q)*(want-d); } }
      else { let th=(a-D)/Rr+r2*6.28; let tb=r3*6.28+(a-D)*.12; let tr=sc*.42*sqrt(rnd); q=A+N*(sc*.35+tr*sin(tb))+(X*cos(th)+Y*sin(th))*(Rr+tr*cos(tb)); }
      let x=mix(P[b+j].xyz,q,.09); P[b+j]=vec4f(x,0.); Q[b+j]=vec4f(x,0.); } return; }
  var held=s.st.x==2; var sg=0.; var BB=vec3f(0.); var wD=vec3f(0.); var wh:array<f32,9>; // 持った毛が頭や顔に当たるときの、回り込む向きと高さ
  if(held){ BB=barAt(s); sg=distance(BB,pp); if(sg>Ln-.05||U.barPos.w<.5){ s.st.x=0; S[i].st.x=0; held=false; } else {
    let C=vec3f(0.,-1.,-1.); let ln=(BB-pp)/max(sg,.01); wD=normalize(pp-C)+normalize(BB-C); wD=normalize(wD-ln*dot(wD,ln)+1e-4); var inn=false; for(var k=0;k<9;k++){ wh[k]=0.; if(sdf(mix(pp,BB,f32(k+1)*.1))<-.2){ inn=true; } }
    if(inn){ for(var k=0;k<9;k++){ let p=mix(pp,BB,f32(k+1)*.1); var h=14.; let want=min(.35+.25*rnd,.1+sg*f32(k+1)*.05); if(sdf(p+wD*h)<want){ continue; } for(var m=0;m<20;m++){ if(h<=0.){ break; } let d=sdf(p+wD*h)-want; if(d<.03){ break; } h-=max(d,.03); } wh[k]=max(h,0.); } } } }
  let iron=s.st.x==3; var dp=s.dir.xyz; let ax=U.ironAxis.xyz; let iX=perp(ax); let iY=cross(ax,iX);
  var arc=0.; var swept=0.; var pull=0.; var touched=false; let front=s.root.y>3.5&&s.root.z>select(1.,-.8,s.root.y>7.); let wk=i32(U.toolVel.w); let rl=select(4.,1.2,s.color.w<.5);
  for(var j=1u;j<PN;j++){ arc+=seg; let len=seg*contraction(s.curl,arc-.5*seg,rl); let x=P[b+j].xyz; var v=(x-Q[b+j].xyz)*U.phys.z; let vl=length(v); if(vl>1.2){ v*=1.2/vl; } var q=x+v+g;
    if(held&&arc<=sg+seg){ let rt=s.root.xyz; let d0=(BB-rt)/max(sg,.01); var tg=rt+d0*arc; if(arc>sg){ tg=BB+d0*(arc-sg); } else { let f=arc/max(sg,.01); var h=0.; for(var k=0;k<9;k++){ let fk=f32(k+1)*.1; h=max(h,wh[k]*min(f/fk,(1.-f)/(1.-fk))); } tg+=wD*h; }
      for(var k=0;k<3;k++){ let d=sdf(tg); if(d>=.35){ break; } tg+=sdn(tg)*(.35-d); } tg=overHair(tg,.1+.4*rnd,ss(.6,4.,arc)); q=mix(x,tg,.16); let dh=sdf(q); if(dh<.12){ q+=sdn(q)*(.12-dh); }
      P[b+j]=vec4f(q,0.); Q[b+j]=vec4f(mix(q,x,.3),0.); dp=normalize(q-pp+1e-5); pp=q; continue; }
    if(iron&&arc>=s.grip.x){ let a=arc-s.grip.x; let r=U.ironAxis.w+.12+.25*rnd; let th=a/r; let tg=U.tool.xyz+ax*(s.grip.y+min(a*.10,3.5)-1.)+(iX*cos(th)+iY*sin(th))*r; q=mix(x,tg,.14); P[b+j]=vec4f(q,0.); Q[b+j]=vec4f(q,0.); dp=normalize(q-pp+1e-5); pp=q; continue; }
    if(iron){ q=mix(q,U.tool.xyz,.06*pow(arc/s.grip.x,3.)); }
    var cw=0.; if(wk==1||wk==3){ var rc=0.; if(wk==1){ rc=combReach(x); } else { rc=distance(x,U.tool.xyz); } cw=1.-ss(U.tool.w*.45,U.tool.w,rc);
      if(cw>0.){ touched=true; var mv=U.toolVel.xyz; let nn=sdn(x); mv-=nn*max(dot(mv,nn),0.)*ss(-1.,3.,x.y); let ml=length(mv); if(ml>.6){ mv*=.6/ml; } q=x+g*.6+mv*cw*.95; if(arc<9.&&front&&x.z>1.){ swept=max(swept,cw); } if(arc<14.){ pull=max(pull,cw); }
        if(wk==3){ let k=.07*cw*min(1.,length(U.toolVel.xyz)*8.); if(s.curl.y<0.){ s.curl.w*=1.-k; } else { s.curl.x*=1.-k; } S[i].curl=s.curl; } }
      else if(touched){ q=x+v*.55+g; } }
    if(s.color.w>5.5){ let bk=ss(-4.5,-1.5,q.z)*ss(20.,13.,arc); if(bk>0.&&!iron&&!held){ let n=sdn(pp); var bd=vec3f(s.root.x*.05,.10,-1.); bd=normalize(bd-n*dot(bd,n)+n*select(.03,.16,arc<4.)); q=mix(q,pp+bd*len,.55*bk); } }
    else if(!held&&s.color.w>1.5&&q.z>-4.){ let lim=(4.9+.5*rnd)*ss(9.,2.5,q.y)*select(ss(8.,14.,Ln),1.,s.color.w>3.5)*ss(-4.,-1.,q.z); let sd0=select(-1.,1.,s.color.w==3.||s.color.w==5.); let ex=(lim-q.x*sd0)*(1.-cw); if(ex>0.){ q.x+=sd0*min(ex*.4,.45); } }
    var kb=.012+.42*exp(-seg*2.6); if(j==1u){ kb=max(kb,.55); } else if(arc<2.){ kb=max(kb,.12); }
    q=mix(q,pp+dp*len,kb); var d=q-pp; let q0=q; q=pp+d*(len/max(length(d),1e-5)); var cr=q-q0; if(j>1u&&(!held||arc-seg>sg+seg)&&!iron&&!touched){ let c2=length(cr); if(c2>.8){ cr*=.8/c2; } Q[b+j-1u]+=vec4f(cr*.88,0.); }
    let shell=.10+s.dir.w*ss(0.,3.5,arc); let sd=sdf(q); var hit=false;
    if(sd<shell){ let n=sdn(q); q+=n*min(shell-sd,.9)*select(.55,1.,sd<0.); d=q-pp; q=pp+d*(len/max(length(d),1e-5)); hit=true; }
    if(held){ let o=overHair(q,.1+.4*rnd,.35); if(any(o!=q)){ d=o-pp; q=pp+d*(len/max(length(d),1e-5)); } } // 指より先も、ほかの髪の上にのる
    var old=x; if(hit){ old=mix(x,q,.18); if(U.phys.w>.5&&wk==0&&distance(q,x)<.028&&arc<6.&&(q.y>7.||q.z< -1.)){ q=x; old=x; } }
    if(cw>0.){ let s2=sdf(q); if(s2>shell+.9){ q-=sdn(q)*min((s2-shell-.9)*.3,.3)*cw*ss(-1.,3.,q.y); d=q-pp; q=pp+d*(len/max(length(d),1e-5)); } old=q; }
    if(U.sdDim.w>0.){ q=mix(q,x,U.sdDim.w); old=mix(old,q,U.sdDim.w); }
    mvx=max(mvx,distance(q,x)); P[b+j]=vec4f(q,0.); Q[b+j]=vec4f(old,0.); dp=normalize(q-pp+1e-5); pp=q; }
  P[b].w=select(0.,still+1.,mvx<.006&&U.lod.z<.5&&s.st.x==0);
  if(wk!=1){ return; }
  // 前の毛を横へとかすと、流した側にとどまる(4左 5右)。真下へとかすと前へ下りる(1)。後ろへとかすと後ろに流れる(6)
  let tv=U.toolVel.xyz; let tl=length(tv); let side=s.root.z>-4.&&s.root.y>-3.&&s.color.w>.5; let back=tl>.012&&dot(tv/max(tl,1e-5),vec3f(0.,.50,-.866))>.55; let me=u32(s.st.z)==i;
  if(side&&(back||s.color.w>5.5)){ var near=1.-ss(U.tool.w*.7,U.tool.w*1.25,distance(s.root.xyz,U.tool.xyz)); if(back&&(!front||tv.y>.45*tl)){ near=max(near,pull); } /* 根元に届かなくても、毛の途中を後ろへとかせば流れる */ var fl=s.color.w;
    if(me){ if(back&&near>.15){ fl=6.; } else if(fl>5.5&&!front&&near>.3&&tv.y< -.7*tl&&tl>.012){ fl=select(2.,3.,s.root.x>0.); } } else { let pf=S[s.st.z].color.w; if(pf>5.5){ fl=6.; } else if(fl>5.5){ fl=select(select(2.,3.,s.root.x>0.),pf,front); } }
    if(fl!=s.color.w){ S[i].color.w=fl; s.color.w=fl; }
    if(fl>5.5&&near>0.&&back){ let n=sdn(s.root.xyz); var vd=normalize(vec3f(s.root.x*.05,.1,-1.)); vd=normalize(vd-n*dot(vd,n)); S[i].dir=vec4f(normalize(mix(s.dir.xyz,vd*.80+n*.62,.12)),s.dir.w); } }
  if(front&&U.tool.z>1.&&!back){ var fl=s.color.w; if(me){ let vl=length(tv.xy); if(swept>.15&&vl>.012){ let vx=tv.x/vl; if(abs(vx)>.5){ fl=select(4.,5.,vx>0.); } else if(abs(vx)<.2&&tv.y<0.&&abs(U.tool.x)<3.6&&abs(s.root.x)<4.6){ fl=1.; } } } else { fl=S[s.st.z].color.w; }
    if(fl!=s.color.w){ S[i].color.w=fl; }
    if(fl>3.5&&fl<5.5&&swept>0.){ let n=sdn(s.root.xyz); var vd=vec3f(select(-1.,1.,fl>4.5),-.35,.12); vd=normalize(vd-n*dot(vd,n)); S[i].dir=vec4f(normalize(mix(s.dir.xyz,vd*.84+n*.55,.10)),s.dir.w); } }
  let w=1.-ss(U.tool.w*.6,U.tool.w*1.2,distance(s.root.xyz,U.tool.xyz)); if(w>0.&&tl>.004){ let n=sdn(s.root.xyz); var vd=tv/tl; vd=normalize(vd-n*dot(vd,n)+1e-4); S[i].dir=vec4f(normalize(mix(s.dir.xyz,vd*.86+n*.5,.10*w)),s.dir.w); }
}
`;
const BUILD = `
fn crom(a:vec3f,b:vec3f,c:vec3f,d:vec3f,t:f32)->vec3f{ return .5*((2.*b)+(c-a)*t+(2.*a-5.*b+4.*c-d)*t*t+(3.*b-a-3.*c+d)*t*t*t); }
fn evalS(i:u32,f0:f32)->vec3f{ let f=clamp(f0,0.,f32(PN)-1.0001); let k=u32(f); let b=i*PN; let p1=P[b+k].xyz; let p2=P[b+k+1u].xyz; var p0=2.*p1-p2; if(k>0u){ p0=P[b+k-1u].xyz; } var p3=2.*p2-p1; if(k<PN-2u){ p3=P[b+k+2u].xyz; } return crom(p0,p1,p2,p3,f-f32(k)); }
fn build(i:u32){ let s=S[i]; let gi=u32(s.st.z); if(U.lod.w<.5&&P[i*PN].w>44.&&P[gi*PN].w>44.){ return; } let gd=S[gi]; let o=i*R; let Ln=s.root.w; let seg=Ln/f32(PN-1u); let gseg=gd.root.w/f32(PN-1u); let rl=select(4.,1.2,s.color.w<.5); let sw=u32(s.st.w);
  let same=gd.st.x==s.st.x&&s.st.x==0&&gi!=i&&gd.color.w==s.color.w; let bend=s.curl.y<0.; let ck=select(sat(s.curl.x*1.1),0.,bend); let cl=mix((.28+.40*sat(s.curl.x*1.2))*mix(.6,1.,h1(sw+2u)),.90,ck);
  var n1=normalize(cross(s.dir.xyz,vec3f(.3,.2,1.)))+1e-4; let r1=h1(sw+21u)*6.28; let r2=h1(sw+22u); let z0=min(s.curl.z,Ln-.05); let free=select(select(1.,0.,s.st.x==3),.25,s.st.x==2);
  for(var k=0u;k<R;k++){ let aa=Ln*f32(k)/f32(R-1u); let a=select(aa,min(aa,z0),bend); var p=evalS(i,a/seg); var t=normalize(evalS(i,a/seg+.3)-evalS(i,a/seg-.3)+1e-5); if(k==0u){ t=normalize(evalS(i,.3)-p+1e-5); }
    if(same){ let w=cl*mix(ss(1.,11.,a),ss(s.curl.z,s.curl.z+rl,a),ck)*(1.-ss(gd.root.w*.75,gd.root.w,a)); if(w>0.){ p=mix(p,evalS(gi,min(a/gseg,f32(PN)-1.)),w); } }
    n1=normalize(n1-t*dot(n1,t)+1e-5); let n2=cross(t,n1); let cr=s.curl.x*ss(s.curl.z,s.curl.z+rl,a)*select(free,.3,s.st.x==1); if(cr>.001&&!bend){ let ph=s.curl.y*a+s.curl.w; p+=(n1*cos(ph)+n2*sin(ph))*cr*mix(.8,1.12,r2); }
    let fl=(.05+.16*r2*r2)*ss(1.,10.,a)*free; p+=(n1*sin(a*.55+r1)+n2*cos(a*.43+r1*2.))*fl;
    if(bend&&aa>z0){ var ou=normalize(vec3f(p.x,0.,p.z+2.)); ou=normalize(ou-t*dot(ou,t)+1e-4); let nn=select(ou,-ou,s.curl.y>-1.5); let rr=s.curl.x*mix(.9,1.15,r2)*select(1.,3.,free<.5); let th=min((aa-z0)/rr,s.curl.w); let re=aa-z0-th*rr; p+=t*(rr*sin(th)+re*cos(th))+nn*(rr*(1.-cos(th))+re*sin(th)); let dd=sdf(p); if(dd<.12){ p+=sdn(p)*(.12-dd); } }
    if(s.st.x!=1&&aa>.8){ let want=min(.06+.22*r2,(aa-.8)*.3); for(var j=0;j<3;j++){ let dd=sdf(p); if(dd>=want){ break; } p+=sdn(p)*(want-dd); } }
    O[o+k]=vec4f(p,aa); } }
`;
export const CS = {
  sim: K('X', 'S P Q', SIM + MAIN + 'if(i>=U.n.x){ return; } for(var k=0u;k<U.n.w;k++){ simOne(i); } }'),
  build: K('S P', 'O', BUILD + MAIN + 'if(i<U.n.x){ build(i); } }'),
  // アイロン: 3 はさむ 5 はなす(熱で形がつく)
  select: K('O', 'S', MAIN + `if(i>=U.n.x){ return; } var s=S[i]; let sw=u32(s.st.w); let c=i32(U.cmd.x);
    if(c==3&&s.st.x==0){ for(var k=2u;k<R;k++){ let e=O[i*R+k]; let rp=e.xyz-U.tool.xyz; let q=dot(rp,U.ironAxis.xyz); let al=select(0.,clamp(q,-3.4,3.4),U.fx.z>.5); if(length(rp-U.ironAxis.xyz*al)<U.tool.w){ s.st.x=3; s.grip.x=min(e.w,s.root.w*.9); s.grip.y=select((h1(sw+3u)-.5)*.5,clamp(q,-3.6,3.6)+1.,U.fx.z>.5); break; } } }
    else if(c==1&&s.st.x==0&&s.root.w>1.5){ // つかむ: さわった所(plane)で、指の間を実際に通っている毛だけ
      let T=U.plane.xyz; let ax=U.pickAxis.xyz; let V=normalize(T-U.cam.xyz); let up=normalize(cross(ax,V)); let wd=U.pickAxis.w; var p=O[i*R].xyz-T; var a=dot(p,ax); let z0=dot(p,V); var on=abs(a)<wd&&abs(dot(p,up))<1.1&&z0>-1.6&&z0<U.plane.w;
      for(var k=1u;k<R;k++){ if(on){ break; } let q=O[i*R+k].xyz-T; let v0=dot(p,up); let v1=dot(q,up); let x=(v0>0.)!=(v1>0.); var h=q; if(x){ h=mix(p,q,v0/(v0-v1)); } let z=dot(h,V); a=dot(h,ax); on=z>-1.6&&z<U.plane.w&&select(length(h-V*z)<.8,abs(a)<wd,x); p=q; }
      if(on){ s.st.x=2; s.grip.y=a*.95+(h1(sw)-.5)*.1; } }
    else if(c==4&&s.st.x==2){ s.st.x=0; }
    else if(c==5&&s.st.x==3){ let k=U.cmd.z*mix(.55,1.,U.fx.w); let gz=u32(s.st.z);
      if(k>.05&&U.fx.z>.5){ let ang=mix(1.5,4.6,U.fx.w)*U.cmd.z*mix(.88,1.08,h1(sw+31u)); s.curl=vec4f(U.ironAxis.w*mix(1.25,1.,U.fx.w),-U.fx.z,max(.4,s.root.w-U.ironAxis.w*ang-.3),ang); }
      else if(k>.05){ s.curl.z=max(0.,s.grip.x-2.); s.curl.x=U.ironAxis.w*k; s.curl.y=min(.82/U.ironAxis.w,.80/max(s.curl.x,.05))*mix(.97,1.03,h1(gz*13u+1u)); s.curl.w=U.cmd.y+(h1(gz*7u)-.5)*.9+(h1(sw)-.5)*.45; } s.st.x=0; }
    S[i]=s; }`),
  // 留める・おろす: どの毛をどの留め具で留めるかは JS が決めて J に書く(0 は留めない)
  pin: K('J', 'S P', MAIN + 'if(i>=U.n.x){ return; } let st=S[i].st; if(st.x>1){ return; } let j=i32(J[i]); S[i].st=vec4i(min(j,1),max(j-1,0),st.z,st.w); P[i*PN].w=0.; }'),
  // 染める: mode(dyeP.x) 1ぬる 3落とす。dye.x<-1.5 地毛にもどす、<0 ブリーチ、それ以外は色
  dye: K('S O', 'D', MAIN + `if(i>=U.n.x){ return; } let s=S[i]; if(s.st.x==1){ return; } let o=i*R; let L=max(s.root.w,.1); let rad=U.dyeP.y; let V=normalize(U.tool.xyz-U.cam.xyz);
    for(var k=0u;k<16u;k++){ let d=f32(k)*3.; if(d>L+3.){ break; } let f=min(d,L)/L*f32(R-1u); let j=min(u32(f),R-2u); let x=mix(O[o+j].xyz,O[o+j+1u].xyz,f-f32(j))-U.tool.xyz; let z=dot(x,V); if(z>2.6||z< -7.){ continue; } let a=(1.-ss(rad*.62,rad,length(x-V*z)))*U.dye.w; if(a<.003){ continue; }
      var q=unpack4x8unorm(D[i*16u+k]); if(U.dyeP.x==3.){ q=vec4f(q.xyz*(1.-a),q.w); } else if(U.dye.x< -1.5){ q*=1.-a; } else if(U.dye.x<0.){ q=vec4f(q.xyz*(1.-a),max(q.w,mix(q.w,U.dye.y,a))); } else { q=vec4f(mix(q.xyz,U.dye.xyz,a),q.w); } D[i*16u+k]=pack4x8unorm(q); }}`),
  cut: K('O N D', 'S P Q F T', DYED + CROSS + `
// 奥の髪か: 手前に見えていた髪よりずっと奥で、頭の中心よりも向こうなら切らない
fn behind(i:u32,at:f32)->bool{ let o=i*R; var k=1u; while(k<R-1u&&O[o+k].w<at){ k++; } let w0=O[o+k-1u].w; let h=mix(O[o+k-1u].xyz,O[o+k].xyz,clamp((at-w0)/max(O[o+k].w-w0,1e-5),0.,1.)); let z=dot(h,vec3f(N[0],N[1],N[2]))-N[3]; if(z<2.||N[3]>1e8){ return false; } let c=U.vp*vec4f(h,1.); let g=vec2i(floor((c.xy/c.w*.5+.5)*vec2f(48.,96.))); var n=1e9; for(var x=-1;x<2;x++){ let q=g+vec2i(x,-1); if(q.x>=0&&q.y>=0&&q.x<48&&q.y<96){ n=min(n,N[4+q.y*48+q.x]); } } return z>n+6.; }

fn spawn(a:vec3f,b:vec3f,m:vec3f,len:f32,col:vec3f,sd:u32){ let k=atomicAdd(&T[1],1u)%U.n.y; let d=b-a; let dl=max(length(d),1e-4); let bow=m-(a+b)*.5; F[k]=Piece(vec4f((a+b)*.5,min(len,dl)),vec4f((vec3f(h1(sd),h1(sd+1u),h1(sd+2u))-.5)*vec3f(16.,6.,16.),1.),vec4f(d/dl,clamp(length(bow)/dl,.03,.35)),vec4f(col,h1(sd+4u))); }
` + MAIN + `if(i>=U.n.x){ return; } let s=S[i]; if((s.st.x!=0&&s.st.x!=2)||(U.bladeP.y>.5&&s.st.x!=2)){ return; } let o=i*R; let Ln=s.root.w; if(Ln<.35){ return; } let sd=u32(s.st.w)*31u+u32(U.bladeP.z)*977u; let thin=U.bladeP.x==2.; if(thin&&h1(sd+11u)>.30){ return; } var cs=-1.;
    if(U.bladeP.x==3.){ cs=distance(U.barPos.xyz+U.barAxis.xyz*s.grip.y,s.root.xyz)+.35+(h1(sd)-.5)*.12; } else if(U.bladeP.x==4.){ let a=U.tool.xyz-U.toolVel.xyz; let ab=U.toolVel.xyz; let l2=max(dot(ab,ab),1e-5); var q=sat(dot(s.root.xyz-a,ab)/l2); if(distance(s.root.xyz,a+ab*q)<=U.tool.w){ cs=U.bladeP.w*(1.+(h1(sd)-.5)*.10); } else { for(var k=1u;k<R;k++){ let x=O[o+k].xyz; q=sat(dot(x-a,ab)/l2); if(distance(x,a+ab*q)<U.tool.w*.8){ cs=O[o+k].w; break; } } } }
    else { let h=crossing(i); var seen=h.seen; if(h.at>=0.&&!seen&&u32(s.st.z)!=i&&!thin){ let g=crossing(u32(s.st.z)); seen=g.at>=0.&&g.seen; } if(seen&&!behind(i,h.at)){ cs=h.at; } }
    if(cs<0.){ return; } if(thin){ cs-=h1(sd+12u)*3.; } cs=max(cs,.3); if(cs>=Ln-.02){ return; }
    let cutL=Ln-cs; let f0=cs/Ln*f32(R-1u); let pc=select(select(1,2,cutL>4.),3,cutL>9.); for(var q=0;q<pc;q++){ let fa=mix(f0,f32(R-1u),f32(q)/f32(pc)); let fb=mix(f0,f32(R-1u),f32(q+1)/f32(pc)); var a=O[o+u32(fa)].xyz; let b=O[o+min(R-1u,u32(ceil(fb)))].xyz; let m=O[o+u32((fa+fb)*.5)].xyz; if(cutL<Ln/f32(R-1u)){ a=mix(O[o+R-2u].xyz,b,1.-cutL/(Ln/f32(R-1u))); } var col=s.color.xyz; if(U.dyeP.z>.5){ col=dyed(i,mix(cs,Ln,(f32(q)+.5)/f32(pc)),col,u32(s.st.w)); } spawn(a,b,m,cutL/f32(pc),col,sd+u32(q)*17u); }
    atomicAdd(&T[0],1u); var tp:array<vec3f,20>; var tq:array<vec3f,20>; let seg=Ln/f32(PN-1u); let b=i*PN; for(var j=0u;j<PN;j++){ let f=min(cs*f32(j)/f32(PN-1u)/seg,f32(PN)-1.001); let k=u32(f); tp[j]=mix(P[b+k].xyz,P[b+k+1u].xyz,f-f32(k)); tq[j]=mix(Q[b+k].xyz,Q[b+k+1u].xyz,f-f32(k)); }
    for(var j=0u;j<PN;j++){ P[b+j]=vec4f(tp[j],0.); Q[b+j]=vec4f(tq[j],0.); } S[i].root.w=cs; }`),
  slip: K('S', 'P Q', MAIN + `if(i>=U.n.x){ return; } let s=S[i]; if(s.st.x!=0||s.color.w<.5){ return; } let b=i*PN; let D=U.toolVel.xyz; let V=normalize(U.tool.xyz-U.cam.xyz); let H=normalize(cross(V,D)); let w=U.tool.w; let k=U.toolVel.w*mix(.55,1.,h1(u32(S[s.st.z].st.w)+31u))*mix(.8,1.,h1(u32(s.st.w)+37u)); var any=false; let seg=s.root.w/f32(PN-1u);
    for(var j=1u;j<PN;j++){ let x=P[b+j].xyz; let r=x-U.tool.xyz; let a=dot(r,D); let h=dot(r,H); let z=dot(r,V); if(a< -.5||a>w||z< -2.5||z>5.){ continue; } let m=sat((w-a)/w*1.3)*exp(-h*h/4.5)*ss(-.5,.1,a)*ss(5.,2.5,z)*ss(1.,5.,f32(j)*seg)*k; if(m<.004){ continue; } var q=x+D*m; let d=sdf(q); if(d<.12){ q+=sdn(q)*(.12-d); } P[b+j]=vec4f(q,P[b+j].w); Q[b+j]+=vec4f((q-x)*.85,0.); any=true; }
    if(any){ P[b].w=0.; } }`),
  fall: K('', 'F', MAIN + `if(i>=U.n.y){ return; } var q=F[i]; if(q.v.w<.5){ return; } let dt=U.phys.x*f32(U.n.w); var p=q.p.xyz; var v=q.v.xyz; let r=q.c.w*6.28; v.y-=U.phys.y*dt*.55; v*=1.-1.9*dt; v+=vec3f(sin(U.cam.w*5.+r),0.,cos(U.cam.w*4.+r))*dt*26.; var ax=normalize(q.a.xyz+cross(vec3f(sin(r),cos(r*2.),cos(r)),q.a.xyz)*dt*2.4);
    p+=v*dt; let d=sdf(p); let off=.10+q.c.w*.25; if(d<off&&p.y>-33.){ let n=sdn(p); p+=n*(off-d); v-=n*min(dot(v,n),0.); v*=pow(select(.985,.80,n.y>.45),f32(U.n.w)); ax=normalize(mix(ax,normalize(ax-n*dot(ax,n)+1e-4),.25)); if(length(v)<.5&&n.y>.35){ v=vec3f(0); } }
    if(p.y< -36.){ q.v.w=0.; } F[i]=Piece(vec4f(p,q.p.w),vec4f(v,q.v.w),vec4f(ax,q.a.w),q.c); }`),
  // さわった所を JS で調べるための、間引いた写し(1本おき・12点)
  pack: K('O S', 'K', MAIN + 'if(i>=U.n.x/2u){ return; } for(var k=0u;k<12u;k++){ K[i*12u+k]=O[i*2u*R+min(R-1u,(k*35u+5u)/11u)]; } K[i*12u].w=f32(S[i*2u].st.x); }'),
  // 見えない毛を省く: 画面を 48x104 のマスと奥行き 56 段に区切って、毛が何層重なっているかを数える
  veil0: K('', 'G', 'const VX=48u; const VY=104u; const VZ=56u; fn vz(w:f32)->u32{ return u32(clamp((w-distance(U.cam.xyz,vec3f(0.,-1.,-1.))+14.)/.5,0.,55.)); }' + MAIN + `if(i>=VX*VY){ return; } for(var z=0u;z<VZ;z++){ atomicStore(&G[i*VZ+z],0u); } let X=vec3f(U.vp[0].x,U.vp[1].x,U.vp[2].x); let Y=vec3f(U.vp[0].y,U.vp[1].y,U.vp[2].y); let Z=vec3f(U.vp[0].w,U.vp[1].w,U.vp[2].w); let q=((vec2f(f32(i%VX),f32(i/VX))+.5)/vec2f(48.,104.)*2.-1.)*vec2f(1.,-1.); let d=Z+X*(q.x/dot(X,X))+Y*(q.y/dot(Y,Y));
    var w=distance(U.cam.xyz,vec3f(0.,-1.,-1.))-15.; for(var k=0;k<48;k++){ let v=sdf(U.cam.xyz+d*w); if(v< -.05){ atomicStore(&G[i*VZ+vz(w)],1u<<20u); return; } w+=max(v*.8,.2); if(vz(w)>=VZ-1u){ return; } } }`),
  veil: K('O', 'G', 'const VX=48u; const VY=104u; const VZ=56u; fn vz(w:f32)->u32{ return u32(clamp((w-distance(U.cam.xyz,vec3f(0.,-1.,-1.))+14.)/.5,0.,55.)); }' + MAIN + `if(i>=u32(U.lod.y)){ return; } let o=i*R; let cell=U.screen.xy/vec2f(48.,104.); let k1=256./(cell.x*cell.y); var a=U.vp*vec4f(O[o+(i&1u)].xyz,1.);
    for(var k=(i&1u)+2u;k<R;k+=2u){ let b=U.vp*vec4f(O[o+k].xyz,1.); let qa=a.xy/a.w; let qb=b.xy/b.w; let m=(qa+qb)*.5*vec2f(.5,-.5)+.5; a=b; if(m.x<0.||m.y<0.||m.x>=1.||m.y>=1.){ continue; } let px=b.w*U.screen.z/U.screen.y; let wd=2.*max(U.screen.w*.95/(2.*px),.62); let c=vec2u(m*vec2f(48.,104.)); atomicAdd(&G[(c.y*VX+c.x)*VZ+vz(b.w)],u32(length((qb-qa)*.5*U.screen.xy)*wd*k1)); } }`),
  veilSum: K('', 'G', MAIN + 'if(i>=48u*104u){ return; } var a=0u; for(var z=0u;z<56u;z++){ a+=atomicLoad(&G[i*56u+z]); atomicStore(&G[i*56u+z],a); } }'),
  args: K('', 'A', MAIN + 'if(i>2u){ return; } atomicStore(&A[i*4u],((R-1u+i)/(i+1u)+1u)*2u); atomicStore(&A[i*4u+1u],0u); atomicStore(&A[i*4u+2u],0u); atomicStore(&A[i*4u+3u],0u); }'),
  cull: K('O GR', 'L A W H', `
fn vzi(w:f32)->i32{ return i32(clamp((w-distance(U.cam.xyz,vec3f(0.,-1.,-1.))+14.)/.5,0.,55.)); }
fn veiled(p:vec3f)->bool{ let c=U.vp*vec4f(p,1.); let q=(c.xy/c.w*vec2f(.5,-.5)+.5)*vec2f(48.,104.)-.5; let a=vec2i(floor(q)); if(a.x<0||a.y<0||a.x>=47||a.y>=103){ return false; } let z=vzi(c.w)-2; if(z<0){ return false; } let e=u32((a.y*48+a.x)*56+z); return min(min(GR[e],GR[e+56u]),min(GR[e+2688u],GR[e+2744u]))>u32(U.fx.x*256.); }
fn sparse(o:u32,s:u32,lim:f32,see:u32)->bool{ for(var k=0u;k+s<R;k+=s){ if(((see>>(k>>1u))&3u)==0u){ continue; } let a=O[o+k].xyz; let b=O[o+k+s].xyz; for(var j=1u;j<s;j++){ let d=O[o+k+j].xyz-mix(a,b,f32(j)/f32(s)); if(dot(d,d)>lim){ return false; } } } return true; }
` + MAIN + `if(i>=U.n.x){ return; } if(i>=u32(U.lod.y)){ H[i]=0u; return; } let o=i*R; var see=0u; for(var k=0u;k<R;k++){ if(((see>>(k>>1u))&1u)==1u){ continue; } if(!veiled(O[o+k].xyz)){ see|=1u<<(k>>1u); } } if(see==0u){ H[i]=0u; return; } see|=(see<<1u)|(see>>1u);
    var e=U.lod.x*2.*distance(U.cam.xyz,O[o+R/2u].xyz)*U.screen.z/U.screen.y; e*=e; var m=0u; if(sparse(o,3u,e,see)){ m=2u; } else if(sparse(o,2u,e,see)){ m=1u; } if(m==2u){ see|=(see<<1u)|(see>>1u); }
    H[i]=select(2u,1u,H[i]!=0u&&(see&~W[i])==0u); W[i]=see; L[m*U.n.x+atomicAdd(&A[m*4u+1u],1u)]=i; }`),
  lit: K('S O H W D', 'C', MAIN + `if(i>=U.n.x){ return; } if(H[i]==0u||(U.n.z>0u&&H[i]==1u&&(U.n.z>2u||(i&1u)==U.n.z-1u))){ return; } let o=i*R; let see=W[i]|(W[i]<<1u); let bc=S[i].color.xyz;
    for(var m=0u;m<LN;m++){ if(((see>>m)&1u)==0u){ continue; } let k=min(m*2u,R-1u); let p=O[o+k].xyz; let t=normalize(O[o+min(k+1u,R-1u)].xyz-O[o+max(k,1u)-1u].xyz+1e-6); var hc=bc; if(U.dyeP.z>.5){ hc=dyed(i,O[o+k].w,bc,u32(S[i].st.w)); } let c=hairLit(p,t,hc); C[i*LN+m]=vec2u(pack2x16float(c.xy),pack2x16float(vec2f(c.z,1.))); } }`, DYED + LIT),
};

const HV = `
struct HO { @builtin(position) pos:vec4f, @location(0) col:vec3f, @location(1) side:f32 }
fn hairV(p:vec3f,t:vec3f,sd:f32,f:f32,col:vec3f,w:f32)->HO{ var h:HO; let V=U.cam.xyz-p; let px=length(V)*U.screen.z/U.screen.y; let hw=max(w,px*.62)*select(1.,mix(1.,.55,(f-.93)/.07),f>.93); h.pos=U.vp*vec4f(p+normalize(cross(t,V)+1e-6)*sd*hw,1.); h.col=col; h.side=sd; return h; }
`;
const HFS = '@fragment fn fs(i:HO)->@location(0) vec4f{ return vec4f(i.col*(1.-.22*i.side*i.side),1.); }';
const MV = `
@group(0) @binding(4) var NT:texture_3d<f32>; @group(0) @binding(5) var RS:sampler; @group(0) @binding(6) var<uniform> look:array<vec4f,23>;
fn nz(p:vec3f)->vec4f{ let v=textureSampleLevel(NT,RS,p/32.+.5/32.,0.); return vec4f(v.x,v.yzw*2.-1.); }
fn box(d:vec3f,C:vec3f,W:f32,H:f32,s:f32)->f32{ let q=normalize(C); let a=normalize(cross(vec3f(0,1,0),q)); let b=cross(q,a); let z=dot(d,q); if(z<=.05){ return 0.; } let e=abs(vec2f(dot(d,a),dot(d,b))/z); return (1.-ss(W-s,W+s,e.x))*(1.-ss(H-s,H+s,e.y)); }
fn studio(d0:vec3f,r:f32)->vec3f{ let f=normalize(U.light.xz+1e-5); let d=vec3f(d0.x*f.y-d0.z*f.x,d0.y,dot(d0.xz,f)); var c=mix(vec3f(.34,.27,.23),vec3f(.62,.66,.74),ss(-.5,.8,d.y)); let s=.06+r*.6; c+=vec3f(1.,.95,.87)*4.5*box(d,vec3f(.35,.75,.9),.42,.5,s); c+=vec3f(.82,.90,1.)*2.4*box(d,vec3f(-1.,.25,.25),.13,.9,s); c+=vec3f(1.,.93,.85)*1.6*box(d,vec3f(.9,.2,-.7),.2,.7,s); return c; }
`;
const R_ = (ro, code, vb, o = {}) => ({ code: HEAD + (ro ? use(ro) : '') + code, bind: ro.split(' ').filter(Boolean).map(k => [B[k][0], k]), vb, ...o });
const va = (stride, step, ...at) => ({ arrayStride: stride, stepMode: step, attributes: at.map(([shaderLocation, format, offset]) => ({ shaderLocation, format, offset })) });
export const RS = {
  back: R_('', MV + `struct BO { @builtin(position) pos:vec4f, @location(0) q:vec2f } @vertex fn vs(@builtin(vertex_index) v:u32)->BO{ var o:BO; let p=vec2f(f32((v<<1u)&2u),f32(v&2u))*2.-1.; o.q=p; o.pos=vec4f(p,1.,1.); return o; }
@fragment fn fs(i:BO)->@location(0) vec4f{ let s=i.q*vec2f(U.screen.x/U.screen.y,1.); var c=mix(look[5].xyz,look[4].xyz,ss(-1.1,1.,s.y)); let h=s-vec2f(.10,.25); c+=exp(-dot(h,h)*1.7)*.16; for(var k=0;k<7;k++){ let f=f32(k); let p=vec2f(sin(f*2.4+.6)*.72,.15+.75*fract(f*.618)); let r=.05+.05*fract(f*.37); c+=vec3f(1.,.93,.82)*(1.-ss(r*.72,r,length(s-p)))*.045; } c*=1.-.12*dot(s,s); return vec4f(c+(fract(sin(dot(i.pos.xy,vec2f(12.98,78.23)))*43758.5)-.5)/160.,1.); }`, [], { depth: false }),
  mesh: R_('', LIT + MV + `struct MO { @builtin(position) pos:vec4f, @location(0) w:vec3f, @location(1) n:vec3f, @location(2) r:vec3f, @location(3) m:vec4f, @location(4) sh:f32 }
fn soft(p:vec3f)->f32{ let c=U.lvp*vec4f(p,1.); let q=c.xy*vec2f(.5,-.5)+.5; var d=array<vec2f,12>(vec2f(.20,0.),vec2f(-.26,.24),vec2f(.04,-.45),vec2f(.33,.43),vec2f(-.60,-.11),vec2f(.56,-.38),vec2f(-.19,.71),vec2f(-.32,-.73),vec2f(.74,.42),vec2f(-.83,.31),vec2f(.44,-.80),vec2f(.12,.97)); var a=0.; for(var i=0;i<12;i++){ a+=exp(-max((c.z-smd(q+d[i]*7./2048.))*90.-.2,0.)); } return a/12.; }
@vertex fn vs(@location(0) pos:vec4i,@location(1) nrm:vec4f,@location(2) rst:vec4i,@location(3) e:vec4f)->MO{ var o:MO; o.w=vec3f(pos.xyz)/U.phys.x; o.n=nrm.xyz; o.r=vec3f(rst.xyz)/U.phys.x; let ao=sat(.30+.42*sat(sdf(o.w+o.n*.9)/.9)+.30*sat(sdf(o.w+o.n*2.6)/2.6)); o.m=vec4f(e.y,e.z*255.,e.x*255./80.,ao); o.sh=soft(o.w+o.n*.22); o.pos=U.vp*vec4f(o.w,1.); return o; }
fn ex(a:f32)->f32{ return exp(-a*a); } fn hs(p:vec3f)->f32{ return fract(sin(dot(p,vec3f(12.98,78.23,37.7)))*43758.5); }
fn browAt(x:f32,y:f32)->f32{ let k=(x-1.25)/3.55; if(k< -.12||k>1.1){ return 0.; } let q=clamp(k,0.,1.)*8.; let a=min(i32(q),7); let m=mix(look[14+a].xy,look[15+a].xy,q-f32(a)); let e=(y-m.x)/max(m.y,.05); return (1.-ss(.25,1.35,e))*ss(-1.25,-.55,e)*ss(-.10,.30,k)*(1.-ss(.92,1.06,k)); }
@fragment fn fs(i:MO)->@location(0) vec4f{ var N=normalize(i.n); let w=i.w; let V=normalize(U.cam.xyz-w); let Lg=U.light.xyz; var p=w; let sh=i.sh; let ao=i.m.w; var x=abs(p.x); let nv=sat(dot(N,V)); let key=vec3f(1.,.95,.88)*2.5; let rim=vec3f(.80,.88,1.); let H=normalize(Lg+V); let L2=normalize(vec3f(-.75,.35,-.75)); let amb=mix(vec3f(.50,.42,.38),vec3f(.78,.80,.86),N.y*.5+.5); var o=vec3f(0);
  if(i.m.y>.5){ var c=look[2].xyz; let band=(1.-ss(.6,.75,abs(p.y+13.2)))*step(length(p.xz-vec2f(0.,-3.4)),7.3); c=mix(c,look[2].xyz*.55,band); let wn=nz(p*vec3f(9.,3.,9.)); N=normalize(N+(wn.yzw-N*dot(wn.yzw,N))*.10); let dl=sat(dot(N,Lg)*.8+.2);
    o=c*(.95+.08*wn.x)*(key*dl*sh*.42+amb*.62*mix(.35,1.,ao))+pow(1.-nv,3.)*rim*.12+studio(reflect(-V,N),.85)*.05*ao+pow(sat(dot(N,H)),24.)*.06*sh; return vec4f(tone(o),1.); }
  p=i.r; x=abs(p.x); var c=look[0].xyz; let fe=look[6]; let dk=1.-ss(.10,.45,c.x); let face=ss(1.,4.,p.z);
  let cheek=ex((x-4.1)/1.9)*ex((p.y+2.3)/1.7)*face; let nose=exp(-x*x/1.2)*ex(p.y+2.6)*face; let chin=exp(-x*x/3.)*ex((p.y+8.9)/1.2)*face; c=mix(c,c*vec3f(1.06,.72,.68),sat(cheek*fe.w+nose*.22+chin*.14));
  let lid=ex((x-3.)/1.7)*ex((p.y-.45)/.75)*face; c=mix(c,c*vec3f(.93,.72,.66),lid*.45);
  c=mix(c,look[7].xyz,look[7].w*sat(ex((x-3.05)/1.75)*ex((p.y-.75)/.85)*1.3)*face*step(-.55+.10*(x-3.)*(x-3.),p.y));
  if(fe.x>0.){ let fq=p.xy*4.2; let ic=floor(fq); let hh=hs(vec3f(ic,3.)); let ce=vec2f(hs(vec3f(ic,5.)),hs(vec3f(ic,7.)))*.6+.2; let dd=length(fract(fq)-ce); let reg=ex((x-2.6)/2.4)*ex((p.y+1.7)/1.6)*face; c*=1.-fe.x*.5*step(1.-reg*.75,hh)*(1.-ss(.10,.26,dd))*vec3f(.45,.8,1.); }
  if(look[8].z>.5){ let md=length(p.xy-look[8].xy); c=mix(c,vec3f(.05,.025,.018),(1.-ss(.09,.15,md))*.85*face); }
  let my=-5.52+.035*x*x+.05*exp(-x*x/.12); let lip=ss(.42,.72,i.m.z)*step(2.,p.z); if(lip>0.){ c=mix(c,look[1].xyz*(1.-.07*sin(p.x*17.+nz(p*3.).x*3.)),lip*.72); } c*=1.-.55*ex((p.y-my)/.075)*(1.-ss(1.45,1.95,x))*step(3.,p.z);
  let ly=-.50+.10*(x-3.)*(x-3.); let ll=ex((p.y-ly)/.06)*(1.-ss(1.35,1.62,abs(x-3.)))*(1.-ss(3.05,3.75,x))*step(4.,p.z); c*=1.-.75*ll; let cy=.95-.17*(x-2.95)*(x-2.95); c*=1.-look[10].x*ex((p.y-cy)/(.06+.02*look[10].y))*(1.-ss(1.1,1.6,abs(x-3.)))*step(4.,p.z);
  c=mix(c,c*.18+look[13].xyz*.75,browAt(x,p.y)*.72*step(2.,p.z));
  let sc=i.m.x; if(sc>.15){ let e=w-vec3f(.6,10.5,-5.); c=mix(c,mix(c*vec3f(.97,.93,.90),look[3].xyz*1.25+.008,.84+.14*nz(p*9.).x),ss(.15,.8,sc)*.96)*(1.-.6*exp(-dot(e,e)/7.)*ss(.15,.8,sc)); }
  let n1=nz(p*26.); let n2=nz(p*5.); c*=.975+.05*n2.x; var bp=n1.yzw*.055*(1.-lip); if(lip>0.){ bp+=nz(vec3f(p.x*13.,p.y*2.5,p.z*3.)).yzw*.10*lip; } N=normalize(N+bp-N*dot(bp,N));
  let zone=exp(-x*x/2.2)*face; var rough=mix(.50,.40,zone)+(n1.x-.5)*.16; rough=mix(rough,.27,lip); rough=mix(rough,.75,sc);
  let wr=sat((dot(N,Lg)+.35)/1.35); var sss=mix(vec3f(1.,.42,.30),vec3f(1.),ss(0.,.55,wr)); let shc=mix(mix(vec3f(.42,.25,.21),vec3f(.42,.34,.31),dk),vec3f(1.),sh); let pen=sh*(1.-sh)*4.; sss*=mix(vec3f(1.),vec3f(1.2,.9,.84),pen*.8);
  o=c*(key*wr*wr*sss*shc*.50+amb*.62*mix(.62,1.,sh)*mix(vec3f(.52,.36,.32),vec3f(1.),ao)); o+=c*vec3f(1.,.28,.16)*pow(sat(dot(V,-Lg)*.5+.5),3.)*ss(6.,7.5,abs(w.x))*.5;
  let fr=pow(1.-nv,4.); let a2=rough*rough; let xx=2./(a2*a2+1e-3); let sp=pow(sat(dot(N,H)),xx)*(xx+8.)*.0033; o+=key*sp*mix(.55,.80,lip)*sh*(1.-ll)*(1.-sc*.95); o+=studio(reflect(-V,N),rough)*(.026+.20*fr)*ao*(1.-ll)*(1.-sc*.7)*mix(1.,1.8,lip); o+=rim*fr*.22+c*vec3f(1.,.55,.45)*pow(1.-nv,2.5)*.10; o+=rim*c*pow(sat(dot(N,L2)),2.)*.35;
  return vec4f(tone(o),1.); }`, [va(8, 'vertex', [0, 'sint16x4', 0]), va(4, 'vertex', [1, 'snorm8x4', 0]), va(8, 'vertex', [2, 'sint16x4', 0]), va(4, 'vertex', [3, 'unorm8x4', 0])], { list: true }),
  meshS: R_('', '@vertex fn vs(@location(0) pos:vec4i)->@builtin(position) vec4f{ return U.vp*vec4f(vec3f(pos.xyz)/U.phys.x,1.); }', [va(8, 'vertex', [0, 'sint16x4', 0])], { list: true, shadow: true }),
  hair: R_('S O C L W', HV + `@vertex fn vs(@builtin(vertex_index) v:u32,@builtin(instance_index) ii:u32)->HO{ let s=U.n.w+1u; let i=L[U.n.w*U.n.x+ii]; let k=min((v>>1u)*s,R-1u); let o=i*R; let p=O[o+k].xyz; if(((W[i]>>(k>>1u))&1u)==0u){ var z:HO; let q=min(k,R-1u); z.pos=vec4f(bitcast<f32>(U.n.y),0.,0.,1.); return z; }
  let t=normalize(O[o+min(k+1u,R-1u)].xyz-O[o+max(k,1u)-1u].xyz+1e-6); let c=i*LN; let a=C[c+(k>>1u)]; var col=vec3f(unpack2x16float(a.x),unpack2x16float(a.y).x); if((k&1u)==1u){ let b=C[c+(k>>1u)+1u]; let cb=vec3f(unpack2x16float(b.x),unpack2x16float(b.y).x); col=select((col+cb)*.5,cb,k==R-1u); }
  return hairV(p,t,select(-1.,1.,(v&1u)==1u),f32(k)/f32(R-1u),col,U.screen.w*mix(.7,1.2,h1(u32(S[i].st.w)+40u))); }` + HFS, []),
  hairS: R_('O', HV + `@vertex fn vs(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32)->@builtin(position) vec4f{ let k=min((v>>1u)*2u,R-1u); let o=i*3u*R; let p=O[o+k].xyz; let t=normalize(O[o+min(k+1u,R-1u)].xyz-O[o+max(k,1u)-1u].xyz+1e-6); return hairV(p,t,select(-1.,1.,(v&1u)==1u),f32(k)/f32(R-1u),vec3f(0.),U.screen.w).pos; }`, [], { shadow: true }),
  lash: R_('', LIT + HV + `@vertex fn vs(@builtin(vertex_index) v:u32,@location(0) a:vec4i,@location(1) b:vec4i,@location(2) c:vec4i,@location(3) d:vec4i,@location(4) e:vec4i,@location(5) col:vec4f)->HO{ let k=v>>1u; var q=array<vec4f,5>(vec4f(a),vec4f(b),vec4f(c),vec4f(d),vec4f(e)); let p=q[k].xyz/U.phys.x; let t=normalize(q[min(k+1u,4u)].xyz-q[max(k,1u)-1u].xyz+1e-3); let wd=q[k].w/8000.; let V=U.cam.xyz-p; let px=length(V)*U.screen.z/U.screen.y; var h:HO; h.side=0.; h.col=hairLit(p,t,col.xyz*col.xyz); h.pos=U.vp*vec4f(p+normalize(cross(t,V)+1e-6)*select(-1.,1.,(v&1u)==1u)*max(.009*wd,px*.42*wd),1.); return h; }` + HFS, [va(40, 'instance', ...[0, 1, 2, 3, 4].map(k => [k, 'sint16x4', k * 8])), va(4, 'instance', [5, 'unorm8x4', 0])]),
  piece: R_('F', LIT + HV + `@vertex fn vs(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32)->HO{ let q=F[i]; if(q.v.w<.5){ var z:HO; z.pos=vec4f(0.,0.,-9.,1.); return z; } let f=f32(v>>1u)/5.; let x=f*2.-1.; let a=q.a.xyz; var n=perp(a); n=n*cos(q.c.w*6.28)+cross(a,n)*sin(q.c.w*6.28); let p=q.p.xyz+a*x*.5*q.p.w+n*q.a.w*q.p.w*(1.-x*x-.5); let t=normalize(a-n*q.a.w*4.*x); return hairV(p,t,select(-1.,1.,(v&1u)==1u),f,hairLit(p,t,q.c.xyz),U.screen.w); }` + HFS, []),
  prop: R_('', LIT + MV + `struct PO { @builtin(position) pos:vec4f, @location(0) w:vec3f, @location(1) n:vec3f, @location(2) c:vec4f }
@vertex fn vs(@builtin(vertex_index) v:u32,@location(0) a:vec4f,@location(1) b:vec4f,@location(2) c:vec4f)->PO{ var o:PO; let qd=v/6u; var ofs=array<vec2u,6>(vec2u(0,0),vec2u(1,0),vec2u(1,1),vec2u(0,0),vec2u(1,1),vec2u(0,1)); let g=vec2u(qd%14u,qd/14u)+ofs[v%6u]; let th=6.28318*f32(g.x)/14.; let T=normalize(b.xyz-a.xyz+1e-5); let X=perp(T); let Y=cross(T,X); let top=g.y>5u; let ph=(f32(select(g.y,g.y-1u,top))/9.-.5)*3.14159; o.n=(X*cos(th)+Y*sin(th))*cos(ph)+T*sin(ph); o.w=select(a.xyz,b.xyz,top)+o.n*select(a.w,b.w,top); o.c=c; o.pos=U.vp*vec4f(o.w,1.); return o; }
@fragment fn fs(i:PO)->@location(0) vec4f{ let N=normalize(i.n); let V=normalize(U.cam.xyz-i.w); let H=normalize(U.light.xyz+V); let mt=i.c.w; let er=studio(reflect(-V,N),mix(.55,.12,mt)); let nl=sat(dot(N,U.light.xyz)*.7+.3); let o=mix(i.c.xyz*(nl*1.25+.42)+er*.05,i.c.xyz*(er*1.25+.10),mt)+pow(sat(dot(N,H)),70.)*mix(.25,1.2,mt)+pow(1.-sat(dot(N,V)),4.)*.12; return vec4f(tone(o),1.); }`, [va(48, 'instance', [0, 'float32x4', 0], [1, 'float32x4', 16], [2, 'float32x4', 32])], { list: true }),
};
