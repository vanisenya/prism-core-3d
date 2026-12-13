struct Scene {
  vp: mat4x4f,
  light: mat4x4f,
  eye: vec3f, time: f32,
  drill: vec3f, flash: f32,
  accent: vec3f, shadowPx: f32,
  flare: vec3f, ratio: f32,
}
@group(0) @binding(0) var<uniform> frame: Scene;
@group(0) @binding(1) var harmonics: texture_2d<f32>;
@group(0) @binding(2) var tile: sampler;
@group(0) @binding(3) var linear: sampler;
@group(0) @binding(4) var cmp: sampler_comparison;
@group(0) @binding(5) var surfaces: texture_2d_array<f32>;
@group(0) @binding(6) var details: texture_2d_array<f32>;
@group(0) @binding(7) var studio: texture_cube<f32>;
@group(0) @binding(8) var lut: texture_2d<f32>;
@group(0) @binding(9) var shadow: texture_depth_2d;

struct Input {
  @location(0) pos: vec3f, @location(1) nor: vec4f,
  @location(2) tanU: vec4f, @location(3) tex: vec2f,
  @location(4) a: vec4f, @location(5) b: vec4f, @location(6) c: vec4f,
  @location(7) tint: vec4f, @location(8) material: vec2u,
  @location(9) params: vec2f,
}
struct Surface {
  @builtin(position) clip: vec4f,
  @location(0) wp: vec3f, @location(1) normalAO: vec4f,
  @location(2) tangent: vec3f, @location(3) uv: vec2f,
  @location(4) ambient: vec3f,
  @location(5) @interpolate(flat) info: vec4f,
  @location(6) @interpolate(flat) color: vec3f,
}

fn sh(i: i32) -> vec3f {
  return (textureLoad(harmonics,vec2i(i%3,i/3),0).rgb-.5)*4.;
}
fn irradiance(n: vec3f) -> vec3f {
  let x=n.x;
  let y=n.y;
  let z=n.z;
  return max(vec3f(.035),sh(0)+sh(1)*y+sh(2)*z+sh(3)*x+sh(4)*x*y+sh(5)*y*z+
    sh(6)*(3.*z*z-1.)+sh(7)*x*z+sh(8)*(x*x-y*y));
}
fn project(v: vec4f) -> vec4f {
  return vec4f(v.xy,(v.z+v.w)*.5,v.w);
}
fn basis(i: Input) -> mat3x3f {
  return transpose(mat3x3f(i.a.xyz,i.b.xyz,i.c.xyz));
}
fn world(i: Input) -> vec3f {
  return basis(i)*i.pos+vec3f(i.a.w,i.b.w,i.c.w);
}
@vertex fn depth(i: Input) -> @builtin(position) vec4f {
  return project(frame.light*vec4f(world(i),1.));
}
@vertex fn mesh(i: Input) -> Surface {
  let m = basis(i);
  let inv = 1./max(vec3f(.00000001),vec3f(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])));
  let n = normalize(m*(i.nor.xyz*inv));
  let p = world(i);
  return Surface(project(frame.vp*vec4f(p,1.)),p,vec4f(n,i.nor.w),normalize(m*i.tanU.xyz),
    i.tex,irradiance(n),vec4f(vec2f(i.material),i.params),i.tint.rgb*i.tint.rgb);
}

fn fresnel(f: vec3f,c:f32) -> vec3f {
  return f+(1.-f)*pow(1.-saturate(c),5.);
}
fn pcf(p:vec3f,n:vec3f) -> f32 {
  let q = (frame.light*vec4f(p+n*(frame.shadowPx*12.),1.)).xyz*vec3f(.5,-.5,.5)+.5;
  let s = vec2f(.64,.32)*frame.shadowPx;
  let d = q.z-.00052;
  return .25*(textureSampleCompareLevel(shadow,cmp,q.xy+s,d)+textureSampleCompareLevel(shadow,cmp,q.xy-s,d)
    +textureSampleCompareLevel(shadow,cmp,q.xy+vec2f(-s.y,s.x),d)+textureSampleCompareLevel(shadow,cmp,q.xy+vec2f(s.y,-s.x),d));
}
fn direct(l:vec3f,v:vec3f,n:vec3f,albedo:vec3f,f0:vec3f,r:f32,power:vec3f) -> vec3f {
  let h=normalize(l+v);
  let nv=max(.001,dot(n,v));
  let nl=max(0.,dot(n,l));
  let nh=max(0.,dot(n,h));
  let a2=max(.00032,r*r*r*r);
  let d=nh*nh*(a2-1.)+1.;
  let k=(r+1.)*(r+1.)*.125;
  let f=fresnel(f0,dot(h,v));
  let D=a2/(3.14159265*d*d);
  let vis=.25/((nv*(1.-k)+k)*(nl*(1.-k)+k));
  return ((1.-f)*albedo/3.14159265+f*min(22.,D*vis))*nl*power;
}
@diagnostic(off, derivative_uniformity)
fn line(d:f32,w:f32) -> f32 {
  return 1.-smoothstep(w,w+max(.002,fwidth(d)),abs(d));
}
fn vortex(uv:vec2f) -> vec3f {
  let p=uv*2.-1.;
  let r=length(p);
  let a=atan2(p.y,p.x);
  let flow=a*3.+log(max(.03,r))*10.5+frame.time*3.;
  let s=pow(.5+.5*sin(flow+sin(r*21.-frame.time*2.)*.64),5.);
  let t=pow(.5+.5*sin(flow*2.+sin(a*4.+frame.time)*1.4+r*15.),10.);
  let core=exp(-r*r*29.);
  let crest=.3+.7*smoothstep(.04,.42,r);
  let c=mix(frame.accent*frame.accent,frame.flare*frame.flare,1.-smoothstep(.21,.79,r));
  return c*(.048+1.9*s+1.1*t)*crest+frame.flare*core*4.8+vec3f(3.6,3.5,3.4)*exp(-r*r*155.)+
    (frame.flare+.26)*line(r-.42-.04*sin(flow),.014)*1.4;
}
@fragment fn wireFill(s: Surface) -> @location(0) vec4f {
  return vec4f(vec3f(.003,.014,.033)+s.color*.028,1.);
}
@fragment fn wireLine(s: Surface) -> @location(0) vec4f {
  let falloff=1.-.86*smoothstep(3.7,7.,length(s.wp.xz));
  let trace=select(mix(vec3f(.015,.35,.73),s.color,.53),vec3f(.97,.39,.047),s.color.r>s.color.g*1.4);
  return vec4f(trace*falloff,1.);
}
@fragment fn glow(s: Surface) -> @location(0) vec4f {
  let style=i32(s.info.y+.5);
  let p=s.uv*2.-1.;
  let d=dot(p,p);
  var intensity=exp(-6.*d)*max(0.,1.-d);
  if(style==9){
    let axes=abs(p);
    let a=exp(-41.*axes.x-4.*axes.y)+exp(-77.*axes.y-3.*axes.x);
    intensity=intensity*.32+a*.72+exp(-d*128.);
  }
  if(style==10){intensity=pow(max(0.,1.-d),3.)*exp(-abs(p.x)*8.);}
  if(style==11){intensity=exp(-abs(sqrt(d)-.72)*31.)*max(.0,.43+.57*sin(atan2(p.y,p.x)*7.+s.info.w));}
  return vec4f(s.color*(s.info.z*intensity),0.);
}

// The branches surrounding derivatives and texture reads depend exclusively
// on per-instance material and style, constant across each triangle.
@fragment @diagnostic(off, derivative_uniformity)
fn solid(s: Surface) -> @location(0) vec4f {
  let m=i32(s.info.x+.5);
  let style=i32(s.info.y+.5);
  let heat=s.info.z;
  let fx=s.info.w;
  let color=s.color;
  let uv=s.uv;
  let wp=s.wp;
  let accent=frame.accent;
  let flare=frame.flare;
  if(style==2){return vec4f(vortex(uv),1.);}
  if(style==3){return vec4f(color*heat,1.);}
  let normal=normalize(s.normalAO.xyz);
  let v=normalize(frame.eye-wp);
  let u=normalize(s.tangent);
  let b=normalize(cross(normal,u));
  let base=textureSample(surfaces,tile,uv,m);
  let mat=textureSample(details,tile,uv,m);
  let slope=mat.xy*2.-1.;
  var n=normalize(normal+u*slope.x+b*slope.y);
  let margin=.5-abs(uv-.5);
  let edge=min(margin.x,margin.y);
  let top=smoothstep(.82,.995,normal.y);
  if(style==1){
    let lip=sign(uv-.5)*exp(-margin*17.)*top;
    n=normalize(n+(u*lip.x-b*lip.y)*select(.42,.87,m==1));
  }
  var rough=mat.z;
  let metal=mat.w;
  let nv=clamp(dot(n,v),.001,1.);
  var alb=base.rgb*color;
  var ao=s.normalAO.w*(.74+.26*base.a);
  var emission=color*heat;
  if(style==1){
    let trace=line(edge-.086,.003)*top;
    let marker=line(abs(uv.x-.5)-.20,.006)*step(.815,uv.y)*step(uv.y,.943);
    let pin=line(length((uv-vec2f(.5,.807))*vec2f(.73,1.))-.022,.006)*.68;
    let stamp=(marker+pin)*top;
    alb*=1.-.25*trace-.42*stamp;
    rough=clamp(rough+.15*trace-.05*stamp,.04,1.);
    ao*=mix(.50,1.,smoothstep(.035,.21,edge)*top+1.-top);
    let cracks=(1.-textureSample(surfaces,tile,uv,3).a)*fx;
    emission+=flare*(cracks*3.+.04*trace)+accent*.21*stamp;
    alb*=1.-cracks*.68;
  }
  let f0=mix(vec3f(.042),alb,metal);
  let refl=reflect(-v,n);
  let studioDir=normalize(refl+wp*.126);
  let env=textureSampleLevel(studio,linear,studioDir,rough*5.).rgb;
  let ab=textureSampleLevel(lut,linear,vec2f(nv,rough),0.).rg;
  let spec=env*(f0*ab.x+ab.y);
  let diff=alb*(1.-metal);
  let sun=normalize(vec3f(-.48,.94,.36));
  let lit=pcf(wp,normal);
  var c=ao*(diff*s.ambient*.42+spec*(.59+.41*lit));
  let key=clamp(1.04-.109*wp.x-.081*wp.z,.31,1.42);
  c+=direct(sun,v,n,diff,f0,rough,vec3f(2.36,2.39,2.57))*lit*key;
  let softbox=vec3f(2.72,2.0,-3.72)-wp;
  let fill=1./(1.+.28*dot(softbox,softbox));
  c+=direct(normalize(softbox),v,n,diff,f0,max(rough,.22),vec3f(.94,2.05,6.6)*fill);
  let delta=frame.drill-wp;
  let nearDrill=1./(.35+dot(delta,delta));
  c+=direct(normalize(delta),v,n,diff,f0,rough,vec3f(1.,.38,.076)*nearDrill*(1.+frame.flash*3.2));
  let inside=vec3f(0.,-.54,0.)-wp;
  let atten=1./(1.5+dot(inside,inside));
  c+=(diff+.08)*accent*accent*(max(0.,dot(n,normalize(inside)))+.045)*atten*2.4;
  let radius=length(wp.xz);
  let fres=pow(1.-nv,3.);
  c+=accent*(.018+.045*metal)*pow(1.-nv,2.);
  if(m==1){
    let ray=refract(-v,n,.67);
    let inner=textureSampleLevel(studio,linear,reflect(ray,normalize(n+u*.49+b*.36)),1.6).rgb;
    let path=.26+.68*abs(dot(n,normalize(wp+vec3f(.01,.2,.01))));
    let p=uv-.5;
    let rotated=vec2f(.89*p.x+.46*p.y,-.46*p.x+.89*p.y);
    let bend=rotated.x+rotated.y*.38+dot(v,u)*.22;
    let stria=smoothstep(.014,.072,bend)-smoothstep(.075,.105,bend);
    let caustic=line(bend-.071,.005)+.6*line(bend+.225,.003);
    let under=exp(-max(0.,edge-.056)*21.);
    let reflection=.32*stria+.32*caustic;
    let insideColor=pow(color,vec3f(1.62))*(.14+path*.58+inner*.47);
    c=c*.19+env*(.054+.6*fres)+insideColor*ao+color*.14;
    c+=accent*(.16+fres*.43)*under+(accent+.22)*reflection*.41;
    c+=(vec3f(.12,.25,.35)+accent*.55)*pow(1.-nv,1.64);
    if(style==1){c+=top*(line(edge-.075,.006)*(.48*accent+.31)+color*.24*line(edge-.118,.002));}
    c+=max(vec3f(0.),env-.7)*(.12+.14*fres);
  }
  if(m==3){
    c*=.68;
    emission+=mix(color*3.8,accent,.24)*(1.-base.a)*(.68+heat*.65);
  }
  if(m==2&&style==1){
    let band=dot(wp.xz,vec2f(.53,.86))+.38*dot(u,v);
    let stripe=pow(.5+.5*sin(5.*band),6.);
    c*=mix(.49,1.24,stripe);
    c+=vec3f(.38,.60,.86)*pow(.5+.5*sin(band*5.-1.1),18.)*top;
  }
  if(m==4){emission+=color*(.35+fres*1.1+(1.-base.a)*1.9);}
  if(style==4){emission+=color*pow(1.-nv,1.5)*2.;}
  if(style==6){
    let facet=.18+.82*max(0.,dot(n,vec3f(-.7,.55,.41)));
    c=vec3f(1.22,.225,.015)*facet+vec3f(1.,.78,.23)*pow(facet,2.)+spec*1.24;
    emission=vec3f(.15,.025,.0);
  }
  if(style==7){c*=.72;emission*=.72;}
  if(style==5){c*=.55+.45*lit;}
  let fog=1.-exp(-.12*max(0.,-wp.y-.6));
  let haze=mix(vec3f(.006,.013,.047),accent*accent*.057,saturate(1.-radius*.21));
  if(radius<2.38&&wp.y<-.42){
    c*=.45+.5*smoothstep(-2.,-.21,wp.y);
    c+=flare*flare*.35*(1.-smoothstep(.48,1.45,radius))*(1.-smoothstep(-2.,-1.,wp.y));
  }
  c=mix(c+emission,haze,fog*.79)*(1.-.85*smoothstep(4.08,6.48,radius));
  return vec4f(max(c,vec3f(0.)),1.);
}
