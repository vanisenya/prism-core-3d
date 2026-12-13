export type GL = WebGL2RenderingContext;
export type Program = ReturnType<typeof program>;
export const screenVertex = `#version 300 es
precision highp float;
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
export const header = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
precision highp samplerCube;
precision highp sampler2DShadow;
`;
export function program(gl: GL, label: string, fragment: string, vertex = screenVertex) {
  const id = gl.createProgram()!;
  const shaders = [vertex, fragment].map((s, i) => {
    const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!;
    gl.shaderSource(shader, s);
    gl.compileShader(shader);
    gl.attachShader(id, shader);
    return shader;
  });
  gl.linkProgram(id);
  let checked = false;
  const names: Record<string, WebGLUniformLocation | null> = {};
  function loc(k: string) {
    return names[k] ?? (names[k] = gl.getUniformLocation(id, k));
  }
  return {
    id,
    loc,
    use() {
      if (!checked) {
        if (!gl.getProgramParameter(id, gl.LINK_STATUS))
          throw Error(
            label +
              ' ' +
              shaders.map(s => gl.getShaderInfoLog(s)).join(' ') +
              ' ' +
              gl.getProgramInfoLog(id),
          );
        checked = true;
        shaders.forEach(s => gl.deleteShader(s));
      }
      gl.useProgram(id);
    },
    set(k: string, ...a: number[]) {
      const l = loc(k);
      if (a.length === 1) gl.uniform1f(l, a[0]);
      if (a.length === 2) gl.uniform2f(l, a[0], a[1]);
      if (a.length === 3) gl.uniform3f(l, a[0], a[1], a[2]);
      if (a.length === 4) gl.uniform4f(l, a[0], a[1], a[2], a[3]);
    },
    int(k: string, a: number) {
      gl.uniform1i(loc(k), a);
    },
    mat(k: string, a: Float32Array) {
      gl.uniformMatrix4fv(loc(k), false, a);
    },
    bind(k: string, tex: WebGLTexture, slot: number, target: number = gl.TEXTURE_2D) {
      gl.activeTexture(gl.TEXTURE0 + slot);
      gl.bindTexture(target, tex);
      gl.uniform1i(loc(k), slot);
    },
    dispose() {
      gl.deleteProgram(id);
    },
  };
}
export function texture(
  gl: GL,
  w: number,
  h: number,
  format: number,
  levels = 1,
  target: number = gl.TEXTURE_2D,
  layers = 1,
  linear = true,
  repeat = false,
) {
  const t = gl.createTexture()!;
  gl.bindTexture(target, t);
  if (target === gl.TEXTURE_2D_ARRAY) gl.texStorage3D(target, levels, format, w, h, layers);
  else gl.texStorage2D(target, levels, format, w, h);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(
    target,
    gl.TEXTURE_MIN_FILTER,
    levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : linear ? gl.LINEAR : gl.NEAREST,
  );
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  return t;
}
export function complete(gl: GL) {
  const code = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (code !== gl.FRAMEBUFFER_COMPLETE) throw Error('Framebuffer ' + code.toString(16));
}
export function attach(
  gl: GL,
  t: WebGLTexture,
  slot: number = gl.COLOR_ATTACHMENT0,
  level = 0,
  target: number = gl.TEXTURE_2D,
) {
  gl.framebufferTexture2D(gl.FRAMEBUFFER, slot, target, t, level);
}
export const triangle = (gl: GL) => gl.drawArrays(gl.TRIANGLES, 0, 3);
export const fullscreen = header + 'in vec2 uv;out vec4 frag;\n';
