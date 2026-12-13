import { Graphics, Instances } from './graphics';
import type { Frame, Stats } from './graphics';
import type { Mesh } from './geo_bake';
import { max } from './math';
import { bake, group, target, trilinear } from './webgpu_bake';
import quad from './wgsl/quad.wgsl';
import surfaces from './wgsl/scene.wgsl';
import fx from './wgsl/post.wgsl';

const formats: GPUVertexBufferLayout[] = [
  {
    arrayStride: 32,
    attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x3' },
      { shaderLocation: 1, offset: 12, format: 'snorm16x4' },
      { shaderLocation: 2, offset: 20, format: 'snorm16x4' },
      { shaderLocation: 3, offset: 28, format: 'unorm16x2' },
    ],
  },
  {
    arrayStride: 64,
    stepMode: 'instance',
    attributes: [
      { shaderLocation: 4, offset: 0, format: 'float32x4' },
      { shaderLocation: 5, offset: 16, format: 'float32x4' },
      { shaderLocation: 6, offset: 32, format: 'float32x4' },
      { shaderLocation: 7, offset: 48, format: 'unorm8x4' },
      { shaderLocation: 8, offset: 52, format: 'uint16x2' },
      { shaderLocation: 9, offset: 56, format: 'float32x2' },
    ],
  },
];
const additive: GPUBlendState = {
  color: { srcFactor: 'one', dstFactor: 'one' },
  alpha: { srcFactor: 'one', dstFactor: 'one' },
};
const depthFormat = 'depth24plus';
class Geometry extends Instances {
  buffer: GPUBuffer;
  indexStart: number;
  firstInstance = 0;
  constructor(d: GPUDevice, mesh: Mesh, cast: boolean) {
    super(cast);
    const { data, idx, lines } = mesh.pack();
    this.indexStart = data.byteLength;
    this.elements = idx.length;
    const bytes = data.byteLength + idx.byteLength + lines.byteLength;
    this.buffer = d.createBuffer({
      size: (bytes + 3) & ~3,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.INDEX,
      mappedAtCreation: true,
    });
    const memory = this.buffer.getMappedRange();
    new Uint8Array(memory).set(new Uint8Array(data));
    const indices = new Uint16Array(memory, this.indexStart);
    indices.set(idx);
    indices.set(lines, idx.length);
    this.buffer.unmap();
    this.grow(4);
  }
  draw(pass: GPURenderPassEncoder, wire: boolean, stats: Stats) {
    if (!this.count) return;
    pass.setVertexBuffer(0, this.buffer, 0, this.indexStart);
    pass.setIndexBuffer(this.buffer, 'uint16', this.indexStart);
    pass.drawIndexed(
      this.elements * (wire ? 2 : 1),
      this.count,
      wire ? this.elements : 0,
      0,
      this.firstInstance,
    );
    this.tally(wire, stats);
  }
}

// Each post pass reads an immutable 256-byte aligned slice of a single
// upload. Only changes to the output size recreate the views and groups.
class Surface {
  view: GPUTextureView;
  w = 0;
  h = 0;
  constructor(public texture: GPUTexture) {
    this.view = texture.createView();
    this.fit(texture.width, texture.height);
  }
  fit(w: number, h: number) {
    this.w = max(1, w);
    this.h = max(1, h);
  }
}
type Stage = { pipeline: GPURenderPipeline; bindings: GPUBindGroup };
type Filter = Stage & { input: Surface; output?: Surface; add: boolean };
type Lighting = Awaited<ReturnType<typeof bake>>;

async function pipelines(d: GPUDevice, hdr: GPUTextureFormat, canvas: GPUTextureFormat, samples: number) {
  const module = d.createShaderModule({ label: 'Scene', code: surfaces });
  const post = d.createShaderModule({
    label: 'Post',
    code:
      quad +
      '\n' +
      fx.replace('DEPTH_TEXTURE', samples > 1 ? 'texture_depth_multisampled_2d' : 'texture_depth_2d'),
  });
  const shadow = d.createRenderPipelineAsync({
    label: 'Shadow',
    layout: 'auto',
    vertex: { module, entryPoint: 'depth', buffers: formats },
    primitive: { cullMode: 'back' },
    depthStencil: {
      format: depthFormat,
      depthCompare: 'less',
      depthWriteEnabled: true,
      depthBias: 2,
      depthBiasSlopeScale: 1.25,
    },
  });
  const material = (name: string) => {
    const line = name === 'wireLine',
      fill = name === 'wireFill',
      glow = name === 'glow';
    return d.createRenderPipelineAsync({
      layout: 'auto',
      label: name,
      vertex: { module, entryPoint: 'mesh', buffers: formats },
      fragment: {
        module,
        entryPoint: name,
        targets: [{ format: hdr, blend: glow ? additive : undefined }],
      },
      primitive: {
        topology: line ? 'line-list' : 'triangle-list',
        cullMode: line || glow ? 'none' : 'back',
      },
      depthStencil: {
        format: depthFormat,
        depthCompare: line ? 'less-equal' : 'less',
        depthWriteEnabled: !glow,
        depthBias: fill ? 2 : 0,
        depthBiasSlopeScale: fill ? 1.15 : 0,
      },
      multisample: { count: samples },
    });
  };
  const screen = (entryPoint: string, format: GPUTextureFormat = hdr) =>
    d.createRenderPipelineAsync({
      label: entryPoint,
      layout: 'auto',
      vertex: { module: post, entryPoint: 'quad' },
      fragment: {
        module: post,
        entryPoint,
        targets: [{ format, blend: entryPoint === 'up' ? additive : undefined }],
      },
      depthStencil:
        entryPoint === 'sky'
          ? { format: depthFormat, depthWriteEnabled: false, depthCompare: 'always' }
          : undefined,
      multisample: { count: entryPoint === 'sky' ? samples : 1 },
    });
  const [depth, main, glow, fill, line, sky, ao, down, up, resolve] = await Promise.all([
    shadow,
    material('solid'),
    material('glow'),
    material('wireFill'),
    material('wireLine'),
    screen('sky'),
    screen('ao', 'rg8unorm'),
    screen('down'),
    screen('up'),
    screen('resolve', canvas),
  ]);
  return { depth, main, glow, fill, line, sky, ao, down, up, resolve };
}

// Take a periodic timestamp across all passes. A pending read never blocks
// the next submission. The loop can also work without this extension.
class Timestamps {
  querySet: GPUQuerySet;
  resolve: GPUBuffer;
  read: GPUBuffer;
  busy = false;
  constructor(d: GPUDevice) {
    this.querySet = d.createQuerySet({ type: 'timestamp', count: 2 });
    this.resolve = d.createBuffer({
      size: 16,
      usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
    });
    this.read = d.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  }
  copy(cmd: GPUCommandEncoder) {
    cmd.resolveQuerySet(this.querySet, 0, 2, this.resolve, 0);
    cmd.copyBufferToBuffer(this.resolve, 0, this.read, 0, 16);
  }
  collect(stats: Stats) {
    this.busy = true;
    void this.read
      .mapAsync(GPUMapMode.READ)
      .then(() => {
        const pair = new BigUint64Array(this.read.getMappedRange());
        const ms = Number(pair[1] - pair[0]) / 1e6;
        if (ms > 0 && ms < 150) stats.gpu = ms;
        this.read.unmap();
        this.busy = false;
      })
      .catch(() => {
        this.busy = true;
      });
  }
}

export class WebGPURenderer extends Graphics {
  backend = 'WebGPU';
  ready: Promise<void>;
  declare batches: Geometry[];
  gpu!: GPUDevice;
  output!: GPUCanvasContext;
  hdr: GPUTextureFormat = 'rgba16float';
  lighting!: Lighting;
  shaders!: Awaited<ReturnType<typeof pipelines>>;
  stages!: Record<string, Stage>;
  filters: Filter[] = [];
  targets: GPUTexture[] = [];
  scene!: Surface;
  depth!: GPUTextureView;
  shadow!: GPUTextureView;
  msaa?: GPUTextureView;
  frameUniform!: GPUBuffer;
  postUniform!: GPUBuffer;
  frameData = new Float32Array(48);
  postData = new Float32Array(64 * 12);
  stream!: GPUBuffer;
  packed = new Uint8Array(4096 * 64);
  timer?: Timestamps;
  compileMs = 0;
  constructor(
    canvas: HTMLCanvasElement,
    private failed: (message: string) => void,
  ) {
    super(canvas);
    this.ready = this.init();
  }
  private async init() {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw Error('WebGPU adapter unavailable');
    const features: GPUFeatureName[] = ['rg11b10ufloat-renderable', 'timestamp-query'];
    const requiredFeatures = features.filter(f => adapter.features.has(f));
    const d = (this.gpu = await adapter.requestDevice({ requiredFeatures }));
    void d.lost.then(info => {
      this.failed(info.message || 'Device lost');
    });
    d.addEventListener('uncapturederror', e => this.failed(e.error.message));
    const info = adapter.info;
    this.identify([info?.vendor, info?.architecture, info?.description].join(' '));
    if (d.features.has('rg11b10ufloat-renderable')) this.hdr = 'rg11b10ufloat';
    if (d.features.has('timestamp-query')) this.timer = new Timestamps(d);
    const samples = (this.stats.samples = this.device.tier && this.device.apple ? 4 : 1);
    const format = navigator.gpu.getPreferredCanvasFormat();
    d.pushErrorScope('validation');
    const start = performance.now();
    const [textures, programs] = await Promise.all([
      bake(d, this.device.tier < 2 ? 512 : 1024).then(async light => {
        this.compileMs = light.begin - start;
        await light.ready;
        this.stats.bake = performance.now() - light.begin;
        return light;
      }),
      pipelines(d, this.hdr, format, samples),
    ]);
    this.shaders = programs;
    this.lighting = textures;
    const uniform = (size: number) =>
      d.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const frame = (this.frameUniform = uniform(this.frameData.byteLength));
    this.postUniform = uniform(this.postData.byteLength);
    this.stream = d.createBuffer({
      size: this.packed.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    this.shadow = target(d, this.shadowSize, this.shadowSize, depthFormat).createView();
    const scene = { 0: { buffer: frame }, 1: textures.sh };
    const bind = (pipeline: GPURenderPipeline, resources: Record<number, GPUBindingResource>) => ({
      pipeline,
      bindings: group(d, pipeline, resources),
    });
    this.stages = {
      depth: bind(programs.depth, { 0: scene[0] }),
      glow: bind(programs.glow, scene),
      line: bind(programs.line, scene),
      fill: bind(programs.fill, scene),
      sky: bind(programs.sky, { 0: { buffer: this.postUniform, offset: 0, size: 48 } }),
      main: bind(programs.main, {
        ...scene,
        2: d.createSampler({ ...trilinear, addressModeU: 'repeat', addressModeV: 'repeat' }),
        3: textures.sampler,
        4: d.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' }),
        5: textures.albedo,
        6: textures.detail,
        7: textures.studio,
        8: textures.lut,
        9: this.shadow,
      }),
    };
    const issue = await d.popErrorScope();
    if (issue) throw Error(issue.message);
    const context = this.canvas.getContext('webgpu');
    if (!context) throw Error('WebGPU canvas unavailable');
    this.output = context;
    context.configure({ device: d, format, alphaMode: 'opaque' });
  }
  submitted() {
    return this.gpu.queue.onSubmittedWorkDone();
  }
  mesh(m: Mesh, shadow = true) {
    const b = new Geometry(this.gpu, m, shadow);
    this.batches.push(b);
    return b;
  }
  allocate(w: number, h: number) {
    const { gpu: d, hdr, shaders: p, stats, lighting } = this;
    for (const t of this.targets) t.destroy();
    this.targets.length = this.filters.length = 0;
    const make = (width: number, height: number, format: GPUTextureFormat, samples = 1, sampled = true) => {
      const t = target(d, max(1, width), max(1, height), format, 1, 1, samples, sampled);
      this.targets.push(t);
      return new Surface(t);
    };
    const scene = (this.scene = make(w, h, hdr));
    this.depth = make(w, h, depthFormat, stats.samples).view;
    this.msaa = stats.samples > 1 ? make(w, h, hdr, stats.samples, false).view : undefined;
    const ao = stats.tier ? make(w >> 1, h >> 1, 'rg8unorm') : undefined;
    const chain = Array.from({ length: 5 }, (_, k) => make(w >> (k + 1), h >> (k + 1), hdr));
    const append = (pipeline: GPURenderPipeline, input: Surface, output?: Surface, add = false) => {
      const uniform = { buffer: this.postUniform, offset: this.filters.length * 256, size: 48 };
      const color = { 0: uniform, 1: lighting.sampler, 2: input.view };
      const bindings = group(
        d,
        pipeline,
        pipeline === p.ao
          ? { 0: uniform, 3: this.depth }
          : pipeline === p.resolve
            ? { ...color, 3: this.depth, 4: chain[0].view, 5: ao?.view ?? chain[0].view }
            : color,
      );
      this.filters.push({ pipeline, input, output, bindings, add });
    };
    if (ao) append(p.ao, scene, ao);
    for (let i = 0; i < 5; i++) append(p.down, i ? chain[i - 1] : scene, chain[i]);
    for (let i = 3; i >= 0; i--) append(p.up, chain[i + 1], chain[i], true);
    append(p.resolve, scene);
  }
  private upload(f: Frame) {
    const { frameData: a, postData: p, stats, scene, filters, gpu: d } = this;
    a.set(f.vp, 0);
    a.set(this.light, 16);
    a.set(f.eye, 32);
    a[35] = f.time;
    a.set(f.drill, 36);
    a[39] = f.flash;
    a.set(f.accent, 40);
    a[43] = 1 / this.shadowSize;
    a.set(f.flare, 44);
    a[47] = stats.width / stats.height;
    d.queue.writeBuffer(this.frameUniform, 0, a);
    let count = 0;
    for (const b of this.batches) {
      if (!b.count) continue;
      b.firstInstance = count;
      this.packed.set(b.bytes.subarray(0, b.count * 64), count * 64);
      count += b.count;
    }
    d.queue.writeBuffer(this.stream, 0, this.packed, 0, count * 64);
    const width = scene.texture.width,
      height = scene.texture.height;
    scene.fit(Math.floor(width * this.governor.scale), Math.floor(height * this.governor.scale));
    stats.scale = scene.w / stats.width;
    for (const [i, { input, output, add }] of filters.entries()) {
      if (output && !add) output.fit(input.w >> 1, input.h >> 1);
      const j = i * 64;
      p[j] = 1 / input.texture.width;
      p[j + 1] = 1 / input.texture.height;
      p[j + 2] = input.w * p[j];
      p[j + 3] = input.h * p[j + 1];
      p[j + 4] = 1 / max(1, width >> 1);
      p[j + 5] = 1 / max(1, height >> 1);
      p[j + 6] = max(1, scene.w >> 1) * p[j + 4];
      p[j + 7] = max(1, scene.h >> 1) * p[j + 5];
      p[j + 8] = output ? Number(input === scene) : this.wire ? 0.09 : this.glow;
      p[j + 9] = Number(stats.scale < 0.99);
      p[j + 10] = Number(stats.tier > 0);
      p[j + 11] = a[47];
    }
    d.queue.writeBuffer(this.postUniform, 0, p);
  }
  private bind(pass: GPURenderPassEncoder, s: Stage) {
    pass.setPipeline(s.pipeline);
    pass.setBindGroup(0, s.bindings);
  }
  private fullscreen(pass: GPURenderPassEncoder, s: Stage) {
    this.bind(pass, s);
    pass.draw(3);
    this.stats.calls++;
    this.stats.triangles++;
  }
  render(f: Frame, seconds: number) {
    const { gpu: d, scene, msaa, stats, stages: s, batches, wire } = this;
    const timer = this.frame % 5 === 0 && !this.timer?.busy ? this.timer : undefined;
    this.startFrame(seconds);
    this.upload(f);
    const cmd = d.createCommandEncoder();
    const sun = cmd.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: {
        view: this.shadow,
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
      timestampWrites: timer ? { querySet: timer.querySet, beginningOfPassWriteIndex: 0 } : undefined,
    });
    this.bind(sun, s.depth);
    sun.setVertexBuffer(1, this.stream);
    for (const b of batches) if (b.shadow) b.draw(sun, false, stats);
    sun.end();

    const pass = cmd.beginRenderPass({
      colorAttachments: [
        {
          view: msaa ?? scene.view,
          resolveTarget: msaa ? scene.view : undefined,
          loadOp: 'clear',
          storeOp: msaa ? 'discard' : 'store',
        },
      ],
      depthStencilAttachment: {
        view: this.depth,
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    });
    pass.setViewport(0, 0, scene.w, scene.h, 0, 1);
    this.fullscreen(pass, s.sky);
    pass.setVertexBuffer(1, this.stream);
    this.bind(pass, wire ? s.fill : s.main);
    for (const b of batches) if (!b.additive) b.draw(pass, false, stats);
    this.bind(pass, wire ? s.line : s.glow);
    for (const b of batches) if (b.additive !== wire) b.draw(pass, wire, stats);
    pass.end();
    const screen = this.output.getCurrentTexture().createView();
    for (const stage of this.filters) {
      const { output, add } = stage;
      const filter = cmd.beginRenderPass({
        colorAttachments: [
          { view: output?.view ?? screen, loadOp: add ? 'load' : 'clear', storeOp: 'store' },
        ],
        timestampWrites:
          timer && !output ? { querySet: timer.querySet, endOfPassWriteIndex: 1 } : undefined,
      });
      if (output) filter.setViewport(0, 0, output.w, output.h, 0, 1);
      this.fullscreen(filter, stage);
      filter.end();
    }
    timer?.copy(cmd);
    d.queue.submit([cmd.finish()]);
    timer?.collect(stats);
  }
}
