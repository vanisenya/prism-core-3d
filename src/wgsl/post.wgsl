struct Params {
  px: vec2f,
  rect: vec2f,
  halfPx: vec2f,
  halfRect: vec2f,
  gain: f32,
  upscale: f32,
  ssao: f32,
  ratio: f32,
}
@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var linear: sampler;
@group(0) @binding(2) var src: texture_2d<f32>;
@group(0) @binding(3) var depth: DEPTH_TEXTURE;
@group(0) @binding(4) var bloom: texture_2d<f32>;
@group(0) @binding(5) var occlusion: texture_2d<f32>;

@fragment fn sky(q:Quad)->@location(0) vec4f {
  let r=length((q.uv-.5)*vec2f(p.ratio,1.));
  return vec4f(mix(vec3f(.013,.035,.096),vec3f(.001,.0025,.011),smoothstep(.19,.86,r)),1.);
}

fn tap(st:vec2f)->vec3f {
  return textureSampleLevel(src,linear,clamp(st,p.px*.5,p.rect-.5*p.px),0.).rgb;
}
@fragment fn down(q:Quad)->@location(0) vec4f {
  let uv=q.uv*p.rect;
  let o=p.px*.78;
  var c=(tap(uv)*4.+tap(uv+o)+tap(uv-o)+tap(uv+vec2f(o.x,-o.y))+tap(uv+vec2f(-o.x,o.y)))*.125;
  if(p.gain>0.){
    let v=max(max(c.r,c.g),c.b);
    let k=clamp(v-.54,0.,.92);
    c*=max(v-1.,k*k/1.84)/max(.0001,v);
  }
  return vec4f(c,1.);
}
@fragment fn up(q:Quad)->@location(0) vec4f {
  let st=q.uv*p.rect;
  let u=vec2f(p.px.x,0.);
  let v=vec2f(0.,p.px.y);
  let a=(tap(st-u)+tap(st+u)+tap(st-v)+tap(st+v))*2.;
  let b=tap(st+u+v)+tap(st-u-v)+tap(st+u-v)+tap(st-u+v);
  return vec4f((a+b+tap(st)*4.)*(.77/16.),0.);
}

fn z(st:vec2f)->f32 {
  let pixel=vec2i(clamp(st,p.px*.5,p.rect-.5*p.px)/p.px);
  return 120./(60.-58.*textureLoad(depth,pixel,0));
}
fn occ(st:vec2f,d:f32,s:vec2f)->f32 {
  let v=d-z(st+s);
  return smoothstep(.024,.26,v)*(1.-smoothstep(.39,1.12,v));
}
@fragment fn ao(q:Quad)->@location(0) vec4f {
  let st=q.uv*p.rect;
  let d=z(st);
  let a=p.px*vec2f(4.5,2.6)*p.rect.y/p.px.y/850.;
  let b=vec2f(-a.y*p.px.x/p.px.y,a.x*p.px.y/p.px.x);
  let v=occ(st,d,a)+occ(st,d,-a)+occ(st,d,b)+occ(st,d,-b);
  return vec4f(1.-v*.126,d/32.,0.,1.);
}

fn luma(a:vec3f)->f32 {return dot(a,vec3f(.2126,.7152,.0722));}
fn lanczos(r:f32)->f32 {
  let x=min(r,3.99);
  let a=.4*x-1.;
  let b=.25*x-1.;
  return (1.5625*a*a-.5625)*b*b;
}
fn reconstruct(st:vec2f)->vec3f {
  let px=p.px;
  let grid=st/px-.5;
  let f=fract(grid);
  let b=(floor(grid)+.5)*px;
  let l=tap(st-vec2f(px.x,0.));
  let r=tap(st+vec2f(px.x,0.));
  let t=tap(st-vec2f(0.,px.y));
  let d=tap(st+vec2f(0.,px.y));
  let g=vec2f(luma(r-l),luma(d-t));
  let mag=length(g);
  let edge=saturate(mag/(.03+luma(l+r+d+t)*.5));
  let dir=g/(mag+.00001);
  let tanDir=vec2f(-dir.y,dir.x);
  var sum=vec3f(0.);
  var w=0.;
  for(var j = -1; j<=2; j++){
    for(var i = -1; i<=2; i++){
      if((i == -1||i==2)&&(j == -1||j==2)){continue;}
      let o=vec2f(vec2i(i,j));
      let v=o-f;
      let axis=vec2f(dot(v,dir)*(1.+edge*.62),dot(v,tanDir)*(1.-edge*.2));
      let weight=lanczos(mix(dot(v,v),dot(axis,axis),edge));
      sum+=weight*tap(b+o*px); w+=weight;
    }
  }
  let lo=min(min(l,r),min(t,d));
  let hi=max(max(l,r),max(t,d));
  let mid=tap(st);
  let c=sum/max(.03,w);
  let k=.24/(1.+luma(hi-lo)*4.);
  return clamp(c+(c-(l+r+t+d)*.25)*k,min(lo,mid),max(hi,mid));
}
fn aces(x:vec3f)->vec3f {
  return saturate(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14));
}
@fragment fn resolve(q:Quad)->@location(0) vec4f {
  let st=q.uv*p.rect;
  var hdr=tap(st);
  if(p.upscale>.5){hdr=reconstruct(st);}
  let b=clamp(q.uv*p.halfRect,p.halfPx*.5,p.halfRect-.5*p.halfPx);
  if(p.ssao>.5){
    let dark=textureSampleLevel(occlusion,linear,b,0.).rg;
    hdr*=mix(1.,dark.x,1.-smoothstep(.18,1.65,abs(dark.y*32.-z(st))));
  }
  let aura=textureSampleLevel(bloom,linear,b,0.).rgb;
  hdr+=aura*p.gain;
  let pos=(q.uv-.5)*2.;
  hdr*=1.-.54*smoothstep(.32,1.85,dot(pos,pos));
  let c=pow(aces(hdr*.65),vec3f(.478));
  let g=q.point.xy;
  let a=fract(52.982*fract(dot(g,vec2f(.06711056,.00583715))));
  let d=fract(52.982*fract(dot(g.yx+7.,vec2f(.06711056,.00583715))));
  return vec4f(c+(a-d)*(.5/255.),1.);
}
