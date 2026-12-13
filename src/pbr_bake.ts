import { header, fullscreen, texture, program, complete, attach, triangle } from './gpu';
import type { GL } from './gpu';

export const enum Material {
  Porcelain,
  Crystal,
  Titanium,
  Obsidian,
  Plasma,
  Graphite,
}
const noise = `
vec2 hash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.xx+q.yz)*q.zy);
}
float grad(vec2 i,vec2 f,float n){return dot(hash(mod(i,n))*2.-1.,f);}
float tile(vec2 p,float n){
  vec2 i=floor(p*n),f=fract(p*n),u=f*f*(3.-2.*f);
  vec2 a=vec2(1.,0.);
  return mix(mix(grad(i,f,n),grad(i+a,f-a,n),u.x),
    mix(grad(i+a.yx,f-a.yx,n),grad(i+1.,f-1.,n),u.x),u.y);
}
vec2 worley(vec2 p,float s){
  vec2 b=floor(p*s),f=fract(p*s),h=vec2(8.);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 g=vec2(x,y);
    vec2 r=g+.09+.82*hash(mod(b+g,s))-f;
    float d=dot(r,r);
    h=vec2(min(h.x,d),min(h.y,max(h.x,d)));
  }
  h=sqrt(h);
  return vec2(h.x,h.y-h.x);
}`;
const fields =
  fullscreen +
  noise +
  `
void main(){
  vec2 p=uv;
  float grain=hash(floor(gl_FragCoord.xy)).x-.5;
  float wide=tile(p,5.),fine=tile(p,37.);
  vec2 q=p+.055*vec2(wide,tile(p+.43,6.))+.012*fine;
  vec2 cells=worley(q,6.);
  float vein=tile(q,10.)+wide*.78+fine*.21;
  float fiber=sin(201.06193*p.y+wide*3.)*.3+sin(804.24772*p.y+fine*.9)*.17;
  frag=vec4(.5+grain*.72+fine*.16,.5+vein*.65,clamp(cells.y*3.3,0.,1.),.5+fiber*.6+grain*.31);
}`;

const maps =
  header +
  `
in vec2 uv;
layout(location=0)out vec4 surface;
layout(location=1)out vec4 detail;
uniform sampler2D src;
uniform int layer;
float heightAt(ivec2 off) {
  vec4 a=texelFetch(src,(ivec2(gl_FragCoord.xy)+off)&(textureSize(src,0)-1),0);
  if(layer==0)return a.r*.025+a.g*.15;
  if(layer==1)return a.r*.012+min(a.b,.25)*.28+a.g*.12;
  if(layer==2)return a.a*.06+a.r*.013;
  if(layer==3)return a.r*.095+min(.5,a.b)*.17+a.g*.27;
  if(layer==4)return a.g*.56+min(.33,a.b)*.41;
  return a.r*.067+a.a*.036;
}
void main(){
  vec4 f=texture(src,uv);
  float grain=f.r-.5, vein=f.g-.5, gap=smoothstep(.0,.085,f.b);
  float r=.3, metal=0., base=1.,cavity=1.;
  if(layer==0){base=.91+.054*vein+.045*grain;r=.41+vein*.1+grain*.11;}
  if(layer==1){base=.8+.2*f.g+.05*gap;r=.075+.045*f.r+.1*(1.-gap);metal=.11;}
  if(layer==2){base=.81+.26*(f.a-.5)+.065*grain;r=.17+f.a*.17;metal=.94;}
  if(layer==3){base=.59+.3*vein+.12*grain;r=.19+.23*f.g;metal=.46;cavity=gap;}
  if(layer==4){base=.83+.3*vein;r=.12+.17*f.g;metal=.35;cavity=gap;}
  if(layer==5){base=.74+.14*grain+.08*f.a;r=.36+.13*grain;metal=.66;}
  float a=heightAt(ivec2(-1,1)),b=heightAt(ivec2(0,1)),c=heightAt(ivec2(1,1));
  float d=heightAt(ivec2(-1,0)),e=heightAt(ivec2(1,0));
  float g=heightAt(ivec2(-1,-1)),h=heightAt(ivec2(0,-1)),i=heightAt(ivec2(1,-1));
  vec2 slope=vec2(a+2.*d+g-c-2.*e-i,g+2.*h+i-a-2.*b-c)*.24;
  surface=vec4(vec3(base),cavity*(.96+.04*f.g));
  detail=vec4(normalize(vec3(slope,1.)).xy*.5+.5,r,metal);
}`;

const envCommon = `
uniform int face;
vec3 dir(vec2 p) {
  p=p*2.-1.;
  vec3 d=face==0?vec3(1.,-p.y,-p.x):face==1?vec3(-1.,-p.y,p.x):
    face==2?vec3(p.x,1.,p.y):face==3?vec3(p.x,-1.,-p.y):
    face==4?vec3(p.x,-p.y,1.):vec3(-p.x,-p.y,-1.);
  return normalize(d);
}
vec3 encode(vec3 col){return col*HDR_WRITE;}
vec3 decode(vec3 col){return col/HDR_WRITE;}
`;
const studio = `
float box(vec3 d,vec3 aim,vec2 extent,float softness){
  vec3 n=normalize(aim),right=normalize(cross(n,vec3(.0,1.,.0))),up=cross(right,n);
  vec2 v=abs(vec2(dot(d,right),dot(d,up)))/max(.0001,dot(d,n))-extent;
  return (1.-smoothstep(-softness,softness,max(v.x,v.y)))*step(0.,dot(d,n));
}
void main(){
  vec3 d=dir(uv);
  vec3 s=mix(vec3(.035,.058,.13),vec3(.29,.41,.65),smoothstep(-.33,1.,d.y));
  s+=vec3(.04,.12,.25)*exp(-abs(d.y+.21)*14.);
  s+=vec3(4.5,5.,6.5)*box(d,vec3(-.7,1.,.33),vec2(.68,.46),.1);
  s+=vec3(6.,2.5,.69)*box(d,vec3(1.,.35,-.57),vec2(.10,.65),.045);
  s+=vec3(4.,6.2,7.)*box(d,vec3(-1.,.05,-.46),vec2(.082,.74),.014);
  s+=vec3(1.6,4.1,7.9)*box(d,vec3(.63,.25,.85),vec2(.41,.055),.012);
  s+=vec3(.95,.24,1.9)*box(d,vec3(.14,-.12,-1.),vec2(.82,.16),.065);
  s+=vec3(1.2,1.6,2.15)*box(d,vec3(0.,.32,1.),vec2(.075,.52),.035);
  frag=vec4(encode(s),1.);
}`;
const ggx = `
vec3 halfVector(int i,int size,float rough) {
  float t=(float(i)+.5)/float(size);
  float angle=6.2831853*fract(float(i)*.61803398875);
  float a=rough*rough;
  float z=sqrt((1.-t)/(1.+(a*a-1.)*t));
  return vec3(vec2(cos(angle),sin(angle))*sqrt(max(0.,1.-z*z)),z);
}`;
const prefilter =
  ggx +
  `
uniform samplerCube studio;
uniform float rough;
void main(){
  vec3 n=dir(uv);
  vec3 t=normalize(cross(n,abs(n.y)<.98?vec3(0.,1.,0.):vec3(1.,0.,0.)));
  mat3 basis=mat3(t,cross(n,t),n);
  if(rough<.01){frag=textureLod(studio,n,0.);return;}
  vec3 sum=vec3(0.);float w=0.;
  for(int i=0;i<40;i++) {
    vec3 h=basis*halfVector(i,40,rough);
    vec3 l=reflect(-n,h); float a=max(0.,dot(l,n));
    sum+=a*textureLod(studio,l,rough*3.).rgb;w+=a;
  }
  frag=vec4(sum/max(w,.001),1.);
}`;

const brdf =
  fullscreen +
  ggx +
  `
void main(){
  float nv=max(.001,uv.x),r=uv.y,k=r*r*.5;
  vec3 v=vec3(sqrt(1.-nv*nv),0.,nv);
  vec2 ab=vec2(0.);
  for(int i=0;i<64;i++){
    vec3 h=halfVector(i,64,r),l=reflect(-v,h);
    float nl=max(l.z,0.),vh=max(0.,dot(v,h));
    float vis=nl*vh/max(.0001,h.z*(nv*(1.-k)+k)*(nl*(1.-k)+k));
    float f=pow(1.-min(vh,1.),5.);
    ab+=vec2(1.-f,f)*vis;
  }
  frag=vec4(ab/64.,0.,1.);
}`;
const harmonics = `
uniform samplerCube studio;
void main(){
  int k=int(gl_FragCoord.y)*3+int(gl_FragCoord.x);
  vec3 sum=vec3(0.);
  for(int j=0;j<384;j++){
    float y=(float(j)+.5)/192.-1.,a=2.39996323*float(j);
    vec3 d=vec3(cos(a)*sqrt(1.-y*y),y,sin(a)*sqrt(1.-y*y));
    float x=d.x,z=d.z;
    float b=float[9](1.,2.*y,2.*z,2.*x,3.75*x*y,3.75*y*z,.3125*(3.*z*z-1.),3.75*x*z,.9375*(x*x-y*y))[k];
    sum+=b*decode(textureLod(studio,d,2.).rgb);
  }
  frag=vec4(sum/384.*.25+.5,1.);
}`;

export type Lighting = ReturnType<ReturnType<typeof prepareBake>>;
export function prepareBake(gl: GL, size: number, hdr: boolean) {
  const env = fullscreen + '#define HDR_WRITE ' + (hdr ? '1.0' : '.086') + '\n' + envCommon;
  const noisePass = program(gl, 'fields', fields),
    mapPass = program(gl, 'material maps', maps),
    envPass = program(gl, 'studio', env + studio),
    specPass = program(gl, 'prefilter', env + prefilter),
    diffusePass = program(gl, 'SH', env + harmonics),
    lutPass = program(gl, 'BRDF', brdf);
  return () => {
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    const cube = gl.TEXTURE_CUBE_MAP,
      arr = gl.TEXTURE_2D_ARRAY,
      layers = 6,
      levels = Math.log2(size) + 1;
    const makeCube = (n: number) => texture(gl, 128, 128, hdr ? gl.RGBA16F : gl.RGBA8, n, cube);
    const source = makeCube(8),
      reflection = makeCube(6);
    const sh = texture(gl, 3, 3, hdr ? gl.RGBA16F : gl.RGBA8);
    const lut = texture(gl, 256, 256, hdr ? gl.RG16F : gl.RGBA8);
    const field = texture(gl, size, size, gl.RGBA8, 1, gl.TEXTURE_2D, 1, true, true);
    const albedo = texture(gl, size, size, gl.SRGB8_ALPHA8, levels, arr, layers, true, true);
    const data = texture(gl, size, size, gl.RGBA8, levels, arr, layers, true, true);
    envPass.use();
    gl.viewport(0, 0, 128, 128);
    for (let i = 0; i < 6; i++) {
      attach(gl, source, gl.COLOR_ATTACHMENT0, 0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i);
      envPass.int('face', i);
      triangle(gl);
    }
    gl.bindTexture(cube, source);
    gl.generateMipmap(cube);
    specPass.use();
    specPass.bind('studio', source, 0, cube);
    for (let level = 0; level <= 5; level++) {
      gl.viewport(0, 0, 128 >> level, 128 >> level);
      specPass.set('rough', level / 5);
      for (let i = 0; i < 6; i++) {
        attach(gl, reflection, gl.COLOR_ATTACHMENT0, level, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i);
        specPass.int('face', i);
        triangle(gl);
      }
    }
    diffusePass.use();
    diffusePass.bind('studio', source, 0, cube);
    attach(gl, sh);
    gl.viewport(0, 0, 3, 3);
    triangle(gl);
    lutPass.use();
    attach(gl, lut);
    gl.viewport(0, 0, 256, 256);
    complete(gl);
    triangle(gl);
    noisePass.use();
    attach(gl, field);
    gl.viewport(0, 0, size, size);
    triangle(gl);
    mapPass.use();
    mapPass.bind('src', field, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    for (let i = 0; i < layers; i++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, albedo, 0, i);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, data, 0, i);
      if (i === 0) complete(gl);
      mapPass.int('layer', i);
      triangle(gl);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const t of [albedo, data]) {
      gl.bindTexture(arr, t);
      gl.generateMipmap(arr);
    }
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(field);
    gl.deleteTexture(source);
    [noisePass, mapPass, envPass, specPass, diffusePass, lutPass].forEach(p => p.dispose());
    // Fence includes the offscreen draws and mip generation. Poll without a GPU stall.
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
    gl.flush();
    return { albedo, data, reflection, lut, sh, fence };
  };
}
