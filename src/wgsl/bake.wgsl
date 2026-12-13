// The fullscreen instance number selects an array slice or a cube face.
// Each entry point has its own auto layout. A bake uses no uniform uploads.
@group(0) @binding(0) var linear: sampler;
@group(0) @binding(1) var field: texture_2d<f32>;
@group(0) @binding(2) var environment: texture_cube<f32>;
@group(0) @binding(3) var color: texture_2d_array<f32>;
@group(0) @binding(4) var properties: texture_2d_array<f32>;

fn hash(p: vec2f) -> vec2f {
  var q = fract(p.xyx * vec3f(.1031,.1030,.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
fn wrap(p: vec2f, n: f32) -> vec2f { return p - n * floor(p / n); }
fn grad(i: vec2f, f: vec2f, n: f32) -> f32 { return dot(hash(wrap(i,n))*2.-1.,f); }
fn tile(p: vec2f, n: f32) -> f32 {
  let i = floor(p*n);
  let f = fract(p*n);
  let u = f*f*(3.-2.*f);
  let a = vec2f(1,0);
  return mix(mix(grad(i,f,n),grad(i+a,f-a,n),u.x),
    mix(grad(i+a.yx,f-a.yx,n),grad(i+1.,f-1.,n),u.x),u.y);
}
fn worley(p: vec2f, s: f32) -> f32 {
  let b = floor(p*s);
  let f = fract(p*s);
  var h = vec2f(8.);
  for(var y = -1; y<=1; y++) {
    for(var x = -1; x<=1; x++) {
      let g = vec2f(vec2i(x,y));
      let r = g+.09+.82*hash(wrap(b+g,s))-f;
      let d = dot(r,r);
      h = vec2f(min(h.x,d),min(h.y,max(h.x,d)));
    }
  }
  return sqrt(h.y)-sqrt(h.x);
}
@fragment fn fields(v: Quad) -> @location(0) vec4f {
  let p = v.uv;
  let grain = hash(floor(v.point.xy)).x-.5;
  let wide = tile(p,5.);
  let fine = tile(p,37.);
  let q = p+.055*vec2f(wide,tile(p+.43,6.))+.012*fine;
  let vein = tile(q,10.)+wide*.78+fine*.21;
  let fiber = sin(201.06193*p.y+wide*3.)*.3+sin(804.24772*p.y+fine*.9)*.17;
  return vec4f(.5+grain*.72+fine*.16,.5+vein*.65,saturate(worley(q,6.)*3.3),.5+fiber*.6+grain*.31);
}
fn heightAt(v: Quad, x: i32, y: i32) -> f32 {
  let off = (vec2i(v.point.xy)+vec2i(x,y)) & (vec2i(textureDimensions(field))-1);
  let a = textureLoad(field,off,0);
  switch v.layer {
    case 0u: {return a.r*.025+a.g*.15;}
    case 1u: {return a.r*.012+min(a.b,.25)*.28+a.g*.12;}
    case 2u: {return a.a*.06+a.r*.013;}
    case 3u: {return a.r*.095+min(.5,a.b)*.17+a.g*.27;}
    case 4u: {return a.g*.56+min(.33,a.b)*.41;}
    default: {return a.r*.067+a.a*.036;}
  }
}

struct Maps {
  @location(0) surface: vec4f,
  @location(1) detail: vec4f,
}

@fragment fn maps(v: Quad) -> Maps {
  let f = textureLoad(field, vec2i(v.point.xy),0);
  let grain = f.r-.5;
  let vein = f.g-.5;
  let gap = smoothstep(0.,.085,f.b);
  var r = .3;
  var metal = 0.;
  var base = 1.;
  var cavity = 1.;
  switch v.layer {
    case 0u: {base=.91+.054*vein+.045*grain; r=.41+vein*.1+grain*.11;}
    case 1u: {base=.8+.2*f.g+.05*gap; r=.075+.045*f.r+.1*(1.-gap); metal=.11;}
    case 2u: {base=.81+.26*(f.a-.5)+.065*grain; r=.17+f.a*.17; metal=.94;}
    case 3u: {base=.59+.3*vein+.12*grain; r=.19+.23*f.g; metal=.46; cavity=gap;}
    case 4u: {base=.83+.3*vein; r=.12+.17*f.g; metal=.35; cavity=gap;}
    default: {base=.74+.14*grain+.08*f.a; r=.36+.13*grain; metal=.66;}
  }
  let a = heightAt(v,-1,1);
  let b = heightAt(v,0,1);
  let c = heightAt(v,1,1);
  let d = heightAt(v,-1,0);
  let e = heightAt(v,1,0);
  let g = heightAt(v,-1,-1);
  let h = heightAt(v,0,-1);
  let i = heightAt(v,1,-1);
  let slope = vec2f(a+2.*d+g-c-2.*e-i,g+2.*h+i-a-2.*b-c)*.24;
  return Maps(vec4f(vec3f(base),cavity*(.96+.04*f.g)),
    vec4f(normalize(vec3f(slope,1.)).xy*.5+.5,r,metal));
}

@fragment fn reduceMaps(v: Quad) -> Maps {
  return Maps(textureSampleLevel(color,linear,v.uv,v.layer,0.),
              textureSampleLevel(properties,linear,v.uv,v.layer,0.));
}
@fragment fn reduceStudio(v: Quad) -> @location(0) vec4f {
  return textureSampleLevel(color,linear,v.uv,v.layer,0.);
}

fn dir(v: Quad) -> vec3f {
  let p = v.uv*2.-1.;
  switch v.layer%6u {
    case 0u: {return normalize(vec3f(1.,-p.y,-p.x));}
    case 1u: {return normalize(vec3f(-1.,-p.y,p.x));}
    case 2u: {return normalize(vec3f(p.x,1.,p.y));}
    case 3u: {return normalize(vec3f(p.x,-1.,-p.y));}
    case 4u: {return normalize(vec3f(p.x,-p.y,1.));}
    default: {return normalize(vec3f(-p.x,-p.y,-1.));}
  }
}
fn panel(d:vec3f, aim:vec3f, extent:vec2f, softness:f32)->f32 {
  let n = normalize(aim);
  let right = normalize(cross(n,vec3f(0.,1.,0.)));
  let up = cross(right,n);
  let v = abs(vec2f(dot(d,right),dot(d,up)))/max(.0001,dot(d,n))-extent;
  return (1.-smoothstep(-softness,softness,max(v.x,v.y)))*step(0.,dot(d,n));
}
@fragment fn studio(v: Quad) -> @location(0) vec4f {
  let d = dir(v);
  var s = mix(vec3f(.035,.058,.13),vec3f(.29,.41,.65),smoothstep(-.33,1.,d.y));
  s+=vec3f(.04,.12,.25)*exp(-abs(d.y+.21)*14.);
  s+=vec3f(4.5,5.,6.5)*panel(d,vec3f(-.7,1.,.33),vec2f(.68,.46),.1);
  s+=vec3f(6.,2.5,.69)*panel(d,vec3f(1.,.35,-.57),vec2f(.10,.65),.045);
  s+=vec3f(4.,6.2,7.)*panel(d,vec3f(-1.,.05,-.46),vec2f(.082,.74),.014);
  s+=vec3f(1.6,4.1,7.9)*panel(d,vec3f(.63,.25,.85),vec2f(.41,.055),.012);
  s+=vec3f(.95,.24,1.9)*panel(d,vec3f(.14,-.12,-1.),vec2f(.82,.16),.065);
  s+=vec3f(1.2,1.6,2.15)*panel(d,vec3f(0.,.32,1.),vec2f(.075,.52),.035);
  return vec4f(s,1.);
}
fn halfVector(i: i32, size: i32, rough: f32) -> vec3f {
  let t=(f32(i)+.5)/f32(size);
  let angle=6.2831853*fract(f32(i)*.61803398875);
  let a=rough*rough;
  let z=sqrt((1.-t)/(1.+(a*a-1.)*t));
  return vec3f(vec2f(cos(angle),sin(angle))*sqrt(max(0.,1.-z*z)),z);
}
@fragment fn prefilter(v: Quad) -> @location(0) vec4f {
  let n = dir(v);
  let rough = f32(v.layer/6u)*.2;
  if(rough<.01){return textureSampleLevel(environment,linear,n,0.);}
  let t = normalize(cross(n,select(vec3f(1,0,0),vec3f(0,1,0),abs(n.y)<.98)));
  let basis = mat3x3f(t,cross(n,t),n);
  var sum = vec3f(0.);
  var w = 0.;
  for(var i=0; i<40; i++) {
    let h=basis*halfVector(i,40,rough);
    let l=reflect(-n,h);
    let a=max(0.,dot(l,n));
    sum+=a*textureSampleLevel(environment,linear,l,rough*3.).rgb;
    w+=a;
  }
  return vec4f(sum/max(w,.001),1.);
}
@fragment fn brdf(q: Quad) -> @location(0) vec4f {
  let nv = max(.001,q.uv.x);
  let r = q.uv.y;
  let k = r*r*.5;
  let v = vec3f(sqrt(1.-nv*nv),0.,nv);
  var ab = vec2f(0.);
  for(var i=0; i<64; i++){
    let h = halfVector(i,64,r);
    let l = reflect(-v,h);
    let nl = max(l.z,0.);
    let vh = max(0.,dot(v,h));
    let vis = nl*vh/max(.0001,h.z*(nv*(1.-k)+k)*(nl*(1.-k)+k));
    let f = pow(1.-min(vh,1.),5.);
    ab+=vec2f(1.-f,f)*vis;
  }
  return vec4f(ab/64.,0.,1.);
}
@fragment fn harmonics(q: Quad) -> @location(0) vec4f {
  let k = i32(q.point.y)*3+i32(q.point.x);
  var sum = vec3f(0.);
  for(var j=0; j<384; j++){
    let y = (f32(j)+.5)/192.-1.;
    let a = 2.39996323*f32(j);
    let d = vec3f(cos(a)*sqrt(1.-y*y),y,sin(a)*sqrt(1.-y*y));
    let x = d.x;
    let z = d.z;
    let b = array<f32,9>(1.,2.*y,2.*z,2.*x,3.75*x*y,3.75*y*z,.3125*(3.*z*z-1.),3.75*x*z,.9375*(x*x-y*y));
    sum+=b[k]*textureSampleLevel(environment,linear,d,2.).rgb;
  }
  return vec4f(sum/384.*.25+.5,1.);
}
