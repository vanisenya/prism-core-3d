import { header, fullscreen } from './gpu';

const attributes = `
layout(location=0)in vec3 pos;
layout(location=1)in vec4 nor;
layout(location=2)in vec4 tanU;
layout(location=3)in vec2 tex;
layout(location=4)in vec4 row0;
layout(location=5)in vec4 row1;
layout(location=6)in vec4 row2;
layout(location=7)in vec4 tint;
layout(location=8)in vec2 mat;
layout(location=9)in vec2 params;
uniform mat4 vp;
mat3 basis(){return transpose(mat3(row0.xyz,row1.xyz,row2.xyz));}
vec3 world(){return basis()*pos+vec3(row0.w,row1.w,row2.w);}
`;
export const depthVert =
  header +
  attributes +
  `
void main(){gl_Position=vp*vec4(world(),1.);}
`;
export const depthFrag = header + 'void main(){}';
export const sceneVert =
  header +
  attributes +
  `
uniform sampler2D harmonics;
out vec3 wp;
out vec4 normalAO;
out vec3 tangent;
out vec2 uv;
out vec3 ambient;
flat out vec4 info;
flat out vec3 color;
vec3 sh(int i){return (texelFetch(harmonics,ivec2(i%3,i/3),0).rgb-.5)*4.;}
vec3 irradiance(vec3 n) {
  float x=n.x,y=n.y,z=n.z;
  return max(vec3(.035),sh(0)+sh(1)*y+sh(2)*z+sh(3)*x+sh(4)*x*y+sh(5)*y*z+
    sh(6)*(3.*z*z-1.)+sh(7)*x*z+sh(8)*(x*x-y*y));
}
void main(){
  mat3 m=basis();
  vec3 inv=1./max(vec3(.00000001),vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])));
  vec3 n=normalize(m*(nor.xyz*inv));
  normalAO=vec4(n,nor.w);tangent=normalize(m*tanU.xyz);
  wp=world();uv=tex;info=vec4(mat,params);color=tint.rgb*tint.rgb;
  ambient=irradiance(n);
  gl_Position=vp*vec4(wp,1.);
}`;

// All surface textures are resident. No distance-field tracing or geometry
// construction in the fragment path. The vortex only runs on a small disk.
export const sceneFrag =
  header +
  `
in vec3 wp;
in vec4 normalAO;
in vec3 tangent;
in vec2 uv;
in vec3 ambient;
flat in vec4 info;
flat in vec3 color;
uniform vec3 eye,drill,accent,flare;
uniform mat4 light;
uniform sampler2DArray surfaces,details;
uniform samplerCube studio;
uniform sampler2D lut;
uniform sampler2DShadow shadow;
uniform float time,flash,shadowPx,wire,outputScale;
out vec4 frag;
const float pi=3.14159265;
vec3 fresnel(vec3 f,float c){return f+(1.-f)*pow(1.-clamp(c,0.,1.),5.);}
float pcf(vec3 p,vec3 n){
  vec3 q=(light*vec4(p+n*(shadowPx*12.),1.)).xyz*.5+.5;
  q.z-=.00052;
  vec2 s=vec2(.64,.32)*shadowPx;
  return .25*(texture(shadow,q+vec3(s,0.))+texture(shadow,q-vec3(s,0.))
    +texture(shadow,q+vec3(-s.y,s.x,0.))+texture(shadow,q+vec3(s.y,-s.x,0.)));
}
vec3 direct(vec3 l,vec3 v,vec3 n,vec3 albedo,vec3 f0,float r,vec3 power){
  vec3 h=normalize(l+v);
  float nv=max(.001,dot(n,v)),nl=max(.0,dot(n,l)),nh=max(.0,dot(n,h));
  float a2=max(.00032,r*r*r*r),d=nh*nh*(a2-1.)+1.,k=(r+1.)*(r+1.)*.125;
  vec3 f=fresnel(f0,dot(h,v));
  float D=a2/(pi*d*d);
  float vis=.25/((nv*(1.-k)+k)*(nl*(1.-k)+k));
  return ((1.-f)*albedo/pi+f*min(22.,D*vis))*nl*power;
}
float line(float d,float w) {
  return 1.-smoothstep(w,w+max(.002,fwidth(d)),abs(d));
}
vec3 vortex(){
  vec2 p=uv*2.-1.;float r=length(p),a=atan(p.y,p.x);
  float flow=a*3.+log(max(.03,r))*10.5+time*3.;
  float s=pow(.5+.5*sin(flow+sin(r*21.-time*2.)*.64),5.);
  float t=pow(.5+.5*sin(flow*2.+sin(a*4.+time)*1.4+r*15.),10.);
  float core=exp(-r*r*29.);
  float crest=.3+.7*smoothstep(.04,.42,r);
  vec3 c=mix(accent*accent,flare*flare,1.-smoothstep(.21,.79,r));
  return c*(.048+1.9*s+1.1*t)*crest+flare*core*4.8+vec3(3.6,3.5,3.4)*exp(-r*r*155.)+
    (flare+.26)*line(r-.42-.04*sin(flow),.014)*1.4;
}
void main(){
  int m=int(info.x+.5),style=int(info.y+.5);
  float glow=info.z,fx=info.w;
  if(wire>1.5){frag=vec4((vec3(.003,.014,.033)+color*.028)*outputScale,1.);return;}
  if(wire>.5){
    float falloff=1.-.86*smoothstep(3.7,7.,length(wp.xz));
    vec3 trace=mix(vec3(.015,.35,.73),color,.53);
    if(color.r>color.g*1.4)trace=vec3(.97,.39,.047);
    frag=vec4(trace*falloff*outputScale,1.);return;
  }
  if(style==2){frag=vec4(vortex()*outputScale,1.);return;}
  if(style==3){frag=vec4(color*glow*outputScale,1.);return;}
  if(style>=8){
    vec2 p=uv*2.-1.;float d=dot(p,p);
    float intensity=exp(-6.*d)*max(0.,1.-d);
    if(style==9) {
      vec2 axes=abs(p);
      float a=exp(-41.*axes.x-4.*axes.y)+exp(-77.*axes.y-3.*axes.x);
      intensity=intensity*.32+a*.72+exp(-d*128.);
    }
    if(style==10)intensity=pow(max(0.,1.-d),3.)*exp(-abs(p.x)*8.);
    if(style==11)intensity=exp(-abs(sqrt(d)-.72)*31.)*max(.0,.43+.57*sin(atan(p.y,p.x)*7.+fx));
    frag=vec4(color*(glow*intensity*outputScale),0.);return;
  }
  vec3 normal=normalize(normalAO.xyz),v=normalize(eye-wp);
  vec3 u=normalize(tangent),b=normalize(cross(normal,u));
  vec3 tc=vec3(uv,info.x);
  vec4 base=texture(surfaces,tc),mat=texture(details,tc);
  vec2 slope=mat.xy*2.-1.;
  vec3 n=normalize(normal+u*slope.x+b*slope.y);
  vec2 margin=.5-abs(uv-.5);
  float edge=min(margin.x,margin.y);
  float top=smoothstep(.82,.995,normal.y);
  if(style==1) {
    // Roll the normal into the bevel and vary the studio reflection across
    // the actual width of the arc. This also softens the polished shoulders.
    vec2 lip=sign(uv-.5)*exp(-margin*17.)*top;
    n=normalize(n+(u*lip.x-b*lip.y)*(m==1?.87:.42));
  }
  float rough=mat.z,metal=mat.w,nv=clamp(dot(n,v),.001,1.);
  vec3 alb=base.rgb*color;
  float ao=normalAO.w*(.74+.26*base.a);
  vec3 emission=color*glow;
  if(style==1) {
    // Face etching, inlaid perimeter, and hairline fracture emission.
    float trace=line(edge-.086,.003)*top;
    float marker=line(abs(uv.x-.5)-.20,.006)*step(.815,uv.y)*step(uv.y,.943);
    float pin=(line(length((uv-vec2(.5,.807))*vec2(.73,1.))-.022,.006))*.68;
    float stamp=(marker+pin)*top;
    alb*=1.-.25*trace-.42*stamp;
    rough=clamp(rough+.15*trace-.05*stamp,.04,1.);
    ao*=mix(.50,1.,smoothstep(.035,.21,edge)*top+1.-top);
    vec3 fs=texture(surfaces,vec3(uv,3.)).aaa;
    float cracks=(1.-fs.x)*fx;
    emission+=flare*(cracks*3.+.04*trace)+accent*.21*stamp;
    alb*=1.-cracks*.68;
  }
  vec3 f0=mix(vec3(.042),alb,metal);
  vec3 refl=reflect(-v,n);
  vec3 studioDir=normalize(refl+wp*.126);
  vec3 env=textureLod(studio,studioDir,rough*5.).rgb/outputScale;
  vec2 ab=texture(lut,vec2(nv,rough)).rg;
  vec3 spec=env*(f0*ab.x+ab.y);
  vec3 diff=alb*(1.-metal);
  vec3 sun=normalize(vec3(-.48,.94,.36));
  float lit=pcf(wp,normal);
  vec3 c=ao*(diff*ambient*.42+spec*(.59+.41*lit));
  float key=clamp(1.04-.109*wp.x-.081*wp.z,.31,1.42);
  c+=direct(sun,v,n,diff,f0,rough,vec3(2.36,2.39,2.57))*lit*key;
  vec3 softbox=vec3(2.72,2.0,-3.72)-wp;
  float fill=1./(1.+.28*dot(softbox,softbox));
  c+=direct(normalize(softbox),v,n,diff,f0,max(rough,.22),vec3(.94,2.05,6.6)*fill);
  vec3 delta=drill-wp;
  float dd=dot(delta,delta);
  float nearDrill=1./(.35+dd);
  c+=direct(normalize(delta),v,n,diff,f0,rough,vec3(1.,.38,.076)*nearDrill*(1.+flash*3.2));
  vec3 inside=vec3(0.,-.54,0.)-wp;
  float atten=1./(1.5+dot(inside,inside));
  c+=(diff+.08)*accent*accent*(max(0.,dot(n,normalize(inside)))+.045)*atten*2.4;
  float radius=length(wp.xz);
  float fres=pow(1.-nv,3.);
  c+=accent*(.018+.045*metal)*pow(1.-max(0.,dot(n,v)),2.);
  if(m==1) {
    // Bent internal studio reflections and a colored absorption path.
    vec3 ray=refract(-v,n,.67);
    vec3 inner=textureLod(studio,reflect(ray,normalize(n+u*.49+b*.36)),1.6).rgb/outputScale;
    float path=.26+.68*abs(dot(n,normalize(wp+vec3(.01,.2,.01))));
    vec2 p=uv-.5;
    vec2 rotated=vec2(.89*p.x+.46*p.y,-.46*p.x+.89*p.y);
    float bend=rotated.x+rotated.y*.38+dot(v,u)*.22;
    float stria=smoothstep(.014,.072,bend)-smoothstep(.075,.105,bend);
    float caustic=line(bend-.071,.005)+.6*line(bend+.225,.003);
    float under=exp(-max(0.,edge-.056)*21.);
    float reflection=.32*stria+.32*caustic;
    vec3 insideColor=pow(color,vec3(1.62))*(.14+path*.58+inner*.47);
    c=c*.19+env*(.054+.6*fres)+insideColor*ao+color*.14;
    c+=accent*(.16+fres*.43)*under+(accent+.22)*reflection*.41;
    c+=(vec3(.12,.25,.35)+accent*.55)*pow(1.-nv,1.64);
    if(style==1)c+=top*(line(edge-.075,.006)*(.48*accent+.31)+color*.24*line(edge-.118,.002));
    c+=max(vec3(0.),env-.7)*(.12+.14*fres);
  }
  if(m==3){
    c*=.68;
    emission+=mix(color*3.8,accent,.24)*(1.-base.a)*(.68+glow*.65);
  }
  if(m==2&&style==1){
    float band=dot(wp.xz,vec2(.53,.86))+.38*dot(u,v);
    float stripe=pow(.5+.5*sin(5.*band),6.);
    c*=mix(.49,1.24,stripe);
    c+=vec3(.38,.60,.86)*pow(.5+.5*sin(band*5.-1.1),18.)*top;
  }
  if(m==4)emission+=color*(.35+fres*1.1+(1.-base.a)*1.9);
  if(style==4)emission+=color*pow(1.-nv,1.5)*2.;
  if(style==6){
    float facet=.18+.82*max(0.,dot(n,vec3(-.7,.55,.41)));
    c=vec3(1.22,.225,.015)*facet+vec3(1.,.78,.23)*pow(facet,2.)+spec*1.24;
    emission=vec3(.15,.025,.0);
  }
  if(style==7) { c*=.72;emission*=.72; }
  if(style==5)c*=.55+.45*lit;
  float fog=1.-exp(-.12*max(0.,-wp.y-.6));
  vec3 haze=mix(vec3(.006,.013,.047),accent*accent*.057,clamp(1.-radius*.21,0.,1.));
  if(radius<2.38&&wp.y<-.42) {
    c*=.45+.5*smoothstep(-2.,-.21,wp.y);
    c+=flare*flare*.35*(1.-smoothstep(.48,1.45,radius))*(1.-smoothstep(-2.,-1.,wp.y));
  }
  c=mix(c+emission,haze,fog*.79)*(1.-.85*smoothstep(4.08,6.48,radius));
  frag=vec4(max(c,vec3(0.))*outputScale,1.);
}`;

export const skyFrag =
  fullscreen +
  `
uniform vec2 ratio;
uniform float outputScale;
void main(){
  vec2 p=(uv-.5)*ratio;
  float r=length(p);
  vec3 c=mix(vec3(.013,.035,.096),vec3(.001,.0025,.011),smoothstep(.19,.86,r));
  frag=vec4(c*outputScale,1.);
}`;

const sampleRect = `
uniform sampler2D src;
uniform vec2 rect,px;
vec3 tap(vec2 p){return texture(src,clamp(p,px*.5,rect-.5*px)).rgb;}
`;
export const downFrag =
  fullscreen +
  sampleRect +
  `
uniform float soft;
void main(){
  vec2 p=uv*rect,q=px*.78;
  vec3 c=(tap(p)*4.+tap(p+q)+tap(p-q)+tap(p+vec2(q.x,-q.y))+tap(p+vec2(-q.x,q.y)))*.125;
  if(soft>0.){
    float v=max(max(c.r,c.g),c.b)/soft;
    float k=clamp(v-.54,0.,.92);
    c*=max(v-1.,k*k/1.84)/max(.0001,v);
  }
  frag=vec4(c,1.);
}`;
export const upFrag =
  fullscreen +
  sampleRect +
  `
void main(){
  vec2 p=uv*rect,u=vec2(px.x,0.),v=vec2(0.,px.y);
  vec3 a=(tap(p-u)+tap(p+u)+tap(p-v)+tap(p+v))*2.;
  vec3 b=tap(p+u+v)+tap(p-u-v)+tap(p+u-v)+tap(p-u+v);
  frag=vec4((a+b+tap(p)*4.)*(.77/16.),0.);
}`;
export const aoFrag =
  fullscreen +
  `
uniform highp sampler2D depth;
uniform vec2 px,rect;
float z(vec2 p){return 120./(60.-58.*texture(depth,clamp(p,px*.5,rect-.5*px)).r);}
float occ(vec2 p,float d,vec2 s) {
  float v=d-z(p+s);
  return smoothstep(.024,.26,v)*(1.-smoothstep(.39,1.12,v));
}
void main(){
  vec2 p=uv*rect;float d=z(p);
  vec2 a=px*vec2(4.5,2.6)*rect.y/px.y/850.;
  vec2 b=vec2(-a.y*px.x/px.y,a.x*px.y/px.x);
  float v=occ(p,d,a)+occ(p,d,-a)+occ(p,d,b)+occ(p,d,-b);
  frag=vec4(1.-v*.126,d/32.,0.,1.);
}`;

export const resolveFrag =
  fullscreen +
  sampleRect +
  `
uniform sampler2D bloom,occlusion,depth;
uniform vec2 bloomRect,bloomPx;
uniform float outputScale,gain,upsample,ssao;
float luma(vec3 a){return dot(a,vec3(.2126,.7152,.0722));}
float lanczos(float r) {
  float x=min(r,3.99);
  float a=.4*x-1.,b=.25*x-1.;
  return (1.5625*a*a-.5625)*b*b;
}
// Edge-directed, 12-sample reconstruction and contrast-adaptive sharpening.
vec3 reconstruct(vec2 p) {
  vec2 st=p/px-.5,f=fract(st),b=(floor(st)+.5)*px;
  vec3 l=tap(p-vec2(px.x,0.)),r=tap(p+vec2(px.x,0.)),t=tap(p-vec2(0.,px.y)),d=tap(p+vec2(0.,px.y));
  vec2 g=vec2(luma(r-l),luma(d-t));
  float mag=length(g),edge=clamp(mag/(.03+luma(l+r+d+t)*.5),0.,1.);
  vec2 dir=g/(mag+.00001),tanDir=vec2(-dir.y,dir.x);
  vec3 sum=vec3(0.);float w=0.;
  for(int j=-1;j<=2;j++)for(int i=-1;i<=2;i++){
    if((i==-1||i==2)&&(j==-1||j==2))continue;
    vec2 o=vec2(i,j),v=o-f;
    vec2 axis=vec2(dot(v,dir)*(1.+edge*.62),dot(v,tanDir)*(1.-edge*.2));
    float weight=lanczos(mix(dot(v,v),dot(axis,axis),edge));
    sum+=weight*tap(b+o*px);w+=weight;
  }
  vec3 lo=min(min(l,r),min(t,d)),hi=max(max(l,r),max(t,d)),mid=tap(p);
  vec3 c=sum/max(.03,w);
  float k=.24/(1.+luma(hi-lo)*4.);
  return clamp(c+(c-(l+r+t+d)*.25)*k,min(lo,mid),max(hi,mid));
}
vec3 aces(vec3 x){
  return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);
}
void main(){
  vec2 st=uv*rect;
  vec3 hdr=upsample>.5?reconstruct(st):tap(st);
  vec2 b=clamp(uv*bloomRect,bloomPx*.5,bloomRect-.5*bloomPx);
  if(ssao>.5){
    float z=120./(60.-58.*texture(depth,st).r);
    vec2 occ=texture(occlusion,b).rg;
    hdr*=mix(1.,occ.x,1.-smoothstep(.18,1.65,abs(occ.y*32.-z)));
  }
  vec3 aura=texture(bloom,b).rgb;
  hdr=(hdr+aura*gain)/outputScale;
  vec2 p=(uv-.5)*2.;
  hdr*=1.-.54*smoothstep(.32,1.85,dot(p,p));
  vec3 c=pow(aces(hdr*.65),vec3(.478));
  vec2 g=gl_FragCoord.xy;
  float a=fract(52.982*fract(dot(g,vec2(.06711056,.00583715))));
  float d=fract(52.982*fract(dot(g.yx+7.,vec2(.06711056,.00583715))));
  frag=vec4(c+(a-d)*(.5/255.),1.);
}`;
