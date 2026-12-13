struct Quad {
  @builtin(position) point: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) layer: u32,
}

@vertex fn quad(@builtin(vertex_index) id: u32, @builtin(instance_index) layer: u32) -> Quad {
  let uv = vec2f(vec2u(id << 1u, id) & vec2u(2u));
  return Quad(vec4f(uv * vec2f(2, -2) + vec2f(-1, 1), 0, 1), uv, layer);
}
