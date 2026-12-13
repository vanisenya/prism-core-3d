import quad from './wgsl/quad.wgsl';
import shaders from './wgsl/bake.wgsl';

// Attachment helpers are shared by the one-time bake and the frame graph.
// Calling these lazily lets the GL build run on machines without WebGPU.
export function target(
  d: GPUDevice,
  width: number,
  height: number,
  format: GPUTextureFormat,
  layers = 1,
  mipLevelCount = 1,
  sampleCount = 1,
  sampled = true,
) {
  return d.createTexture({
    size: [width, height, layers],
    format,
    mipLevelCount,
    sampleCount,
    usage: GPUTextureUsage.RENDER_ATTACHMENT | (sampled ? GPUTextureUsage.TEXTURE_BINDING : 0),
  });
}

export function group(d: GPUDevice, p: GPURenderPipeline, resources: Record<number, GPUBindingResource>) {
  return d.createBindGroup({
    layout: p.getBindGroupLayout(0),
    entries: Object.entries(resources).map(([i, resource]) => ({ binding: +i, resource })),
  });
}

export const trilinear: GPUSamplerDescriptor = {
  magFilter: 'linear',
  minFilter: 'linear',
  mipmapFilter: 'linear',
};
export async function bake(d: GPUDevice, size: number) {
  const module = d.createShaderModule({ label: 'Procedural PBR', code: quad + '\n' + shaders });
  const cmd = d.createCommandEncoder({ label: 'Boot bake' });
  const render = (entryPoint: string, ...formats: GPUTextureFormat[]) =>
    d.createRenderPipelineAsync({
      layout: 'auto',
      label: entryPoint,
      vertex: { module, entryPoint: 'quad' },
      fragment: { module, entryPoint, targets: formats.map(format => ({ format })) },
    });
  const srgb = 'rgba8unorm-srgb',
    rgba = 'rgba8unorm',
    hdr = 'rgba16float';
  const [fields, maps, mips, env, envMips, filter, harmonics, brdf] = await Promise.all([
    render('fields', rgba),
    render('maps', srgb, rgba),
    render('reduceMaps', srgb, rgba),
    render('studio', hdr),
    render('reduceStudio', hdr),
    render('prefilter', hdr),
    render('harmonics', hdr),
    render('brdf', 'rg16float'),
  ]);
  const begin = performance.now();
  const layers = 6,
    levels = Math.log2(size) + 1;
  const albedo = target(d, size, size, srgb, layers, levels);
  const detail = target(d, size, size, rgba, layers, levels);
  const source = target(d, size, size, rgba);
  const studio = target(d, 128, 128, hdr, 6, 4);
  const reflection = target(d, 128, 128, hdr, 6, 6);
  const sh = target(d, 3, 3, hdr);
  const lut = target(d, 256, 256, 'rg16float');
  const sampler = d.createSampler(trilinear);
  const draw = (
    p: GPURenderPipeline,
    textures: GPUTexture[],
    bindings?: GPUBindGroup,
    slice = 0,
    mip = 0,
    instance = slice,
  ) => {
    const pass = cmd.beginRenderPass({
      colorAttachments: textures.map(t => ({
        view: t.createView({
          dimension: '2d',
          baseMipLevel: mip,
          mipLevelCount: 1,
          baseArrayLayer: slice,
          arrayLayerCount: 1,
        }),
        loadOp: 'clear',
        storeOp: 'store',
      })),
    });
    pass.setPipeline(p);
    if (bindings) pass.setBindGroup(0, bindings);
    pass.draw(3, 1, 0, instance);
    pass.end();
  };
  function reduce(p: GPURenderPipeline, textures: GPUTexture[]) {
    for (let mip = 1; mip < textures[0].mipLevelCount; mip++) {
      const views: Record<number, GPUBindingResource> = { 0: sampler };
      textures.forEach(
        (t, i) =>
          (views[i + 3] = t.createView({ dimension: '2d-array', baseMipLevel: mip - 1, mipLevelCount: 1 })),
      );
      const bind = group(d, p, views);
      for (let k = 0; k < layers; k++) draw(p, textures, bind, k, mip);
    }
  }
  for (let k = 0; k < layers; k++) draw(env, [studio], undefined, k);
  reduce(envMips, [studio]);
  const resources = { 0: sampler, 2: studio.createView({ dimension: 'cube' }) };
  const ggx = group(d, filter, resources);
  for (let mip = 0; mip < 6; mip++)
    for (let face = 0; face < 6; face++) draw(filter, [reflection], ggx, face, mip, 6 * mip + face);
  draw(harmonics, [sh], group(d, harmonics, resources));
  draw(brdf, [lut]);
  draw(fields, [source]);
  const fieldsBind = group(d, maps, { 1: source.createView() });
  for (let k = 0; k < layers; k++) draw(maps, [albedo, detail], fieldsBind, k);
  reduce(mips, [albedo, detail]);
  d.queue.submit([cmd.finish()]);
  const ready = d.queue.onSubmittedWorkDone();
  source.destroy();
  studio.destroy();
  return {
    ready,
    begin,
    sampler,
    albedo: albedo.createView(),
    detail: detail.createView(),
    lut: lut.createView(),
    sh: sh.createView(),
    studio: reflection.createView({ dimension: 'cube' }),
  };
}
