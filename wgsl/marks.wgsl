// Default lights: a disc and pale motes.
fn glass(u: vec2f) -> vec4f { let r = length(u); return vec4f(vec3f(1), step(r, .8)); }
fn mote(t: f32, seed: f32) -> Mote { let f = .5 + .5 * sin(t * (.6 + seed) + seed * 40.); return Mote(10., .016 + seed * .02, vec4f(1., 1., 1.1, f)); }
// Floor drawings of your own, kind 32 and up. u goes from -1 to 1 across the drawing, w is the spot in the world, t and e are numbers 6 and 7 of the drawing.
// Returns colour already multiplied by alpha, and alpha.
fn drawing(k: i32, u: vec2f, w: vec3f, t: f32, e: f32, C: vec4f) -> vec4f { return C * step(length(u), 1.); }
