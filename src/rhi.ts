import { max } from './math';
import type { Mesh } from './geo_bake';
import { Graphics, Instances } from './graphics';
import type { Frame, Stats } from './graphics';
import { program, texture, attach, complete, triangle } from './gpu';
import type { GL, Program } from './gpu';
import { prepareBake } from './pbr_bake';
import * as shader from './shaders';

class Batch extends Instances {
  vao: WebGLVertexArrayObject;
  instances: WebGLBuffer;
  constructor(
    public gl: GL,
    mesh: Mesh,
    cast = true,
  ) {
    super(cast);
    const { data, idx, lines } = mesh.pack();
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    this.elements = idx.length;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const pointer = (i: number, size: number, type: number, norm: boolean, offset: number) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, type, norm, i < 4 ? 32 : 64, offset);
      if (i >= 4) gl.vertexAttribDivisor(i, 1);
    };
    pointer(0, 3, gl.FLOAT, false, 0);
    pointer(1, 4, gl.SHORT, true, 12);
    pointer(2, 4, gl.SHORT, true, 20);
    pointer(3, 2, gl.UNSIGNED_SHORT, true, 28);
    const indices = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, (idx.length + lines.length) * 2, gl.STATIC_DRAW);
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, idx);
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, idx.byteLength, lines);
    this.instances = gl.createBuffer()!;
    this.grow(4);
    pointer(4, 4, gl.FLOAT, false, 0);
    pointer(5, 4, gl.FLOAT, false, 16);
    pointer(6, 4, gl.FLOAT, false, 32);
    pointer(7, 4, gl.UNSIGNED_BYTE, true, 48);
    pointer(8, 2, gl.UNSIGNED_SHORT, false, 52);
    pointer(9, 2, gl.FLOAT, false, 56);
    gl.bindVertexArray(null);
  }
  override grow(cap: number) {
    super.grow(cap);
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, this.bytes.byteLength, gl.DYNAMIC_DRAW);
  }
  upload() {
    if (!this.count) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.bytes, 0, this.count * 64);
  }
  render(wire: boolean, stats: Stats) {
    if (!this.count) return;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    if (wire) {
      gl.drawElementsInstanced(
        gl.LINES,
        this.elements * 2,
        gl.UNSIGNED_SHORT,
        this.elements * 2,
        this.count,
      );
    } else {
      gl.drawElementsInstanced(gl.TRIANGLES, this.elements, gl.UNSIGNED_SHORT, 0, this.count);
    }
    this.tally(wire, stats);
  }
}

class Target {
  tex: WebGLTexture;
  depth?: WebGLTexture;
  fb: WebGLFramebuffer;
  w = 0;
  h = 0;
  constructor(
    public gl: GL,
    public width: number,
    public height: number,
    format: number,
    depth = false,
  ) {
    this.fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    this.tex = texture(gl, width, height, format);
    attach(gl, this.tex);
    if (depth) {
      this.depth = texture(gl, width, height, gl.DEPTH_COMPONENT24, 1, gl.TEXTURE_2D, 1, false);
      attach(gl, this.depth, gl.DEPTH_ATTACHMENT);
    }
    complete(gl);
  }
  use(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.fb);
    this.gl.viewport(0, 0, w, h);
  }
  release() {
    const gl = this.gl;
    gl.deleteFramebuffer(this.fb);
    gl.deleteTexture(this.tex);
    if (this.depth) gl.deleteTexture(this.depth);
  }
}

class Multisample {
  fb: WebGLFramebuffer;
  colors: WebGLRenderbuffer;
  depth: WebGLRenderbuffer;
  samples = 1;
  constructor(
    public gl: GL,
    t: Target,
    format: number,
  ) {
    this.fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    const valid = (format: number) =>
      Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array);
    const supported = valid(gl.DEPTH_COMPONENT24);
    const count = valid(format).find(x => x <= 4 && x > 1 && supported.includes(x)) || 0;
    const buf = (attachment: number, fmt: number) => {
      const buffer = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      if (count) {
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, count, fmt, t.width, t.height);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, buffer);
      }
      return buffer;
    };
    this.colors = buf(gl.COLOR_ATTACHMENT0, format);
    this.depth = buf(gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24);
    if (count && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE)
      this.samples = count;
  }
  resolve(t: Target) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.fb);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fb);
    gl.blitFramebuffer(
      0,
      0,
      t.w,
      t.h,
      0,
      0,
      t.w,
      t.h,
      gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT,
      gl.NEAREST,
    );
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
  }
  release() {
    this.gl.deleteFramebuffer(this.fb);
    this.gl.deleteRenderbuffer(this.colors);
    this.gl.deleteRenderbuffer(this.depth);
  }
}

export class WebGLRenderer extends Graphics {
  backend = 'WebGL2';
  ready: Promise<void>;
  gl: GL;
  declare batches: Batch[];
  scene!: Target;
  pyramid: Target[] = [];
  ao?: Target;
  msaa?: Multisample;
  programs: Record<string, Program>;
  shadowMap: WebGLTexture;
  shadowBuffer: WebGLFramebuffer;
  textures: ReturnType<ReturnType<typeof prepareBake>>;
  frameFormat: number;
  timer?: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };
  pending: WebGLQuery[] = [];
  constructor(canvas: HTMLCanvasElement) {
    super(canvas);
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) throw Error('WebGL2 unavailable');
    this.gl = gl;
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    this.identify(debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : '');
    const { tier } = this.device;
    const fullFloat = gl.getExtension('EXT_color_buffer_float');
    const hdr = !!(fullFloat || gl.getExtension('EXT_color_buffer_half_float'));
    // The runtime frame never needs alpha or a negative radiance. The packed
    // HDR buffer halves the bytes of both the MSAA attachment and bloom.
    this.frameFormat = fullFloat ? gl.R11F_G11F_B10F : hdr ? gl.RGBA16F : gl.RGBA8;
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') || undefined;
    this.stats.hdr = hdr;
    const start = performance.now();
    const bake = prepareBake(gl, tier < 2 ? 512 : 1024, hdr);
    this.textures = bake();
    this.ready = this.waitFor(this.textures.fence).then(() => {
      this.stats.bake = performance.now() - start;
    });
    this.programs = {
      scene: program(gl, 'scene', shader.sceneFrag, shader.sceneVert),
      depth: program(gl, 'shadow', shader.depthFrag, shader.depthVert),
      down: program(gl, 'Kawase down', shader.downFrag),
      up: program(gl, 'Kawase up', shader.upFrag),
      ao: program(gl, 'occlusion', shader.aoFrag),
      resolve: program(gl, 'tone map', shader.resolveFrag),
      sky: program(gl, 'backdrop', shader.skyFrag),
    };
    this.shadowMap = texture(gl, this.shadowSize, this.shadowSize, gl.DEPTH_COMPONENT24);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadowBuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowBuffer);
    attach(gl, this.shadowMap, gl.DEPTH_ATTACHMENT);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    complete(gl);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  mesh(mesh: Mesh, shadow = true) {
    const b = new Batch(this.gl, mesh, shadow);
    this.batches.push(b);
    return b;
  }
  private waitFor(fence: WebGLSync | null) {
    const { gl } = this;
    return new Promise<void>((done, fail) => {
      const probe = () => {
        if (!fence || gl.isContextLost()) return done();
        const state = gl.clientWaitSync(fence, 0, 0);
        if (state === gl.TIMEOUT_EXPIRED) {
          setTimeout(probe, 2);
          return;
        }
        gl.deleteSync(fence);
        if (state === gl.WAIT_FAILED) fail(Error('GPU fence failed'));
        else done();
      };
      setTimeout(probe, 0);
    });
  }
  submitted() {
    const pending = this.waitFor(this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0));
    this.gl.flush();
    return pending;
  }
  allocate(W: number, H: number) {
    const gl = this.gl,
      tier = this.device.tier;
    this.scene?.release();
    this.msaa?.release();
    this.ao?.release();
    this.pyramid.forEach(t => t.release());
    this.pyramid = [];
    this.msaa = undefined;
    const fmt = this.frameFormat;
    this.scene = new Target(gl, W, H, fmt, true);
    if (tier && this.device.apple && W * H <= (this.device.mobile ? 1600000 : 8700000)) {
      const samples = new Multisample(gl, this.scene, fmt);
      if (samples.samples > 1) this.msaa = samples;
      else samples.release();
    }
    this.stats.samples = this.msaa?.samples || 1;
    for (let i = 1; i <= 5; i++) this.pyramid.push(new Target(gl, max(1, W >> i), max(1, H >> i), fmt));
    if (tier > 0) this.ao = new Target(gl, max(1, W >> 1), max(1, H >> 1), gl.RG8);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  drawScreen() {
    triangle(this.gl);
    this.stats.calls++;
    this.stats.triangles++;
  }
  sample(p: Program, src: Target) {
    p.bind('src', src.tex, 0);
    p.set('px', 1 / src.width, 1 / src.height);
    p.set('rect', src.w / src.width, src.h / src.height);
  }
  profile() {
    const { timer, gl, pending, stats } = this;
    if (timer) {
      if (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = pending.shift()!;
        if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) {
          const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
          if (ms > 0 && ms < 150) stats.gpu = ms;
        }
        gl.deleteQuery(q);
      }
    }
    if (timer && this.frame % 5 === 0 && pending.length < 5) {
      const q = gl.createQuery()!;
      gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
      pending.push(q);
      return true;
    }
    return false;
  }
  render(f: Frame, seconds: number) {
    const { gl, stats, programs: p, scene, msaa, ao, pyramid, textures: t } = this;
    const query = this.profile();
    this.startFrame(seconds);
    const scale = this.governor.scale;
    const w = max(1, Math.floor(scene.width * scale)),
      h = max(1, Math.floor(scene.height * scale));
    stats.scale = w / stats.width;
    const output = stats.hdr ? 1 : 0.086;
    for (const b of this.batches) b.upload();
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowBuffer);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    p.depth.use();
    p.depth.mat('vp', this.light);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.25, 2);
    for (const b of this.batches) if (b.shadow) b.render(false, stats);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindVertexArray(null);
    scene.use(w, h);
    if (msaa) gl.bindFramebuffer(gl.FRAMEBUFFER, msaa.fb);
    gl.clearColor(0.001, 0.003, 0.009, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    p.sky.use();
    p.sky.set('ratio', stats.width / stats.height, 1);
    p.sky.set('outputScale', output);
    this.drawScreen();
    gl.enable(gl.DEPTH_TEST);
    const main = p.scene;
    main.use();
    main.bind('surfaces', t.albedo, 0, gl.TEXTURE_2D_ARRAY);
    main.bind('details', t.data, 1, gl.TEXTURE_2D_ARRAY);
    main.bind('studio', t.reflection, 2, gl.TEXTURE_CUBE_MAP);
    main.bind('lut', t.lut, 3);
    main.bind('harmonics', t.sh, 4);
    main.bind('shadow', this.shadowMap, 5);
    main.mat('vp', f.vp);
    main.mat('light', this.light);
    main.set('shadowPx', 1 / this.shadowSize);
    main.set('eye', ...f.eye);
    main.set('drill', ...f.drill);
    main.set('accent', ...f.accent);
    main.set('flare', ...f.flare);
    main.set('time', f.time);
    main.set('flash', f.flash);
    main.set('wire', Number(this.wire));
    main.set('outputScale', output);
    if (this.wire) {
      // Keep the front-facing triangles as a depth mask. Drawing every
      // occluded edge would turn the dense motor into a solid disk.
      main.set('wire', 2);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.15, 1.4);
      for (const b of this.batches) if (!b.additive) b.render(false, stats);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.depthFunc(gl.LEQUAL);
      main.set('wire', 1);
    }
    for (const b of this.batches) if (!b.additive) b.render(this.wire, stats);
    if (this.wire) gl.depthFunc(gl.LESS);
    if (!this.wire) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      for (const b of this.batches) if (b.additive) b.render(false, stats);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }
    gl.bindVertexArray(null);
    if (msaa) msaa.resolve(scene);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
    if (ao) {
      ao.use(max(1, w >> 1), max(1, h >> 1));
      p.ao.use();
      p.ao.bind('depth', scene.depth!, 0);
      p.ao.set('px', 1 / scene.width, 1 / scene.height);
      p.ao.set('rect', w / scene.width, h / scene.height);
      this.drawScreen();
    }
    let src = scene;
    p.down.use();
    for (const dst of pyramid) {
      dst.use(max(1, src.w >> 1), max(1, src.h >> 1));
      this.sample(p.down, src);
      p.down.set('soft', src === scene ? output : 0);
      this.drawScreen();
      src = dst;
    }
    p.up.use();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = 3; i >= 0; i--) {
      const dst = pyramid[i];
      dst.use(dst.w, dst.h);
      this.sample(p.up, src);
      this.drawScreen();
      src = dst;
    }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, stats.width, stats.height);
    const post = p.resolve;
    post.use();
    this.sample(post, scene);
    post.bind('bloom', src.tex, 1);
    post.bind('occlusion', ao?.tex || src.tex, 2);
    post.bind('depth', scene.depth!, 3);
    post.set('bloomPx', 1 / src.width, 1 / src.height);
    post.set('bloomRect', src.w / src.width, src.h / src.height);
    post.set('outputScale', output);
    post.set('gain', this.wire ? 0.09 : this.glow);
    post.set('ssao', ao ? 1 : 0);
    post.set('upsample', stats.scale < 0.99 ? 1 : 0);
    this.drawScreen();
    if (query) gl.endQuery(this.timer!.TIME_ELAPSED_EXT);
  }
}
