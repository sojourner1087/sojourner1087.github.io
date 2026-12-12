'use strict';

// A perspective camera looks down the Z axis. The disk lies in XY before
// its local tilt, so each vortex can have a different axis of rotation.
const TAU = Math.PI * 2;
const CAMERA_DISTANCE = 4.8;
const CORE_RADIUS = .158;
const clamp = (n, low, high) => Math.max(low, Math.min(n, high));

const palettes = {
  Eclipse:        ['#173ea6', '#132dff', '#006eff', '#14cbff', '#ff3204', '#ff982b'],
  Bioluminescence:['#082255', '#166eff', '#08f1cf', '#b1ffe3', '#1977ff', '#5dfaff'],
  Aurora:         ['#141944', '#8231ff', '#08ffbc', '#b1fffa', '#c114ff', '#ff85d8'],
  Solar:          ['#36071b', '#ed2327', '#ff6914', '#ffe974', '#ff4016', '#ffde84'],
  Nebula:         ['#190d59', '#6b23ff', '#ff4ccf', '#ffc2ff', '#246dff', '#73dfff'],
  Monochrome:     ['#17191e', '#737881', '#babec6', '#ffffff', '#9cabbc', '#ffffff'],
  Copper:         ['#2d1512', '#9d3d21', '#ec9557', '#ffdfac', '#ff7229', '#ffe7c7']
};

function generator(seed) {
  return function random() {
    seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
    return seed / 4294967296;
  };
}

function rotation(yaw, pitch, roll) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const a = Math.cos(pitch), b = Math.sin(pitch);
  const u = Math.cos(roll), v = Math.sin(roll);
  return [
    u*c - v*a*s, -u*s - v*a*c, v*b,
    v*c + u*a*s, -v*s + u*a*c, -u*b,
    b*s, b*c, a
  ];
}

function compose(camera, local) {
  const basis = [];
  for (let row = 0; row < 9; row += 3) {
    for (let col = 0; col < 3; col++) {
      basis.push(camera[row] * local[col] + camera[row + 1] * local[col + 3] + camera[row + 2] * local[col + 6]);
    }
  }
  return basis;
}

class Camera {
  constructor(width, height) {
    this.resize(width, height);
    this.reset();
  }
  resize(width, height) {
    this.width = width;
    this.height = height;
    this.cx = width * .5;
    this.cy = height * .48;
  }
  reset() {
    this.yaw = 0;
    this.pitch = 1.07;
    this.zoom = 1;
    this.update();
  }
  update() {
    this.scale = Math.min(this.width * .54, this.height * .685) * this.zoom;
    const roll = this.width < this.height ? -1.01 : -.40;
    this.basis = rotation(this.yaw, this.pitch, roll);
  }
  project({ x, y, z }) {
    const m = this.basis;
    const depth = x*m[6] + y*m[7] + z*m[8];
    const scale = this.scale * CAMERA_DISTANCE / (CAMERA_DISTANCE - depth);
    return {
      x: this.cx + scale * (x*m[0] + y*m[1] + z*m[2]),
      y: this.cy + scale * (x*m[3] + y*m[4] + z*m[5]),
      depth, scale
    };
  }
  // Inverse projection onto a camera-facing plane. Dragging a core keeps
  // its depth even when another core passes behind it.
  unproject(x, y, depth = 0) {
    const m = this.basis;
    const scale = this.scale * CAMERA_DISTANCE / (CAMERA_DISTANCE - depth);
    const u = (x - this.cx) / scale;
    const v = (y - this.cy) / scale;
    return {
      x: m[0]*u + m[3]*v + m[6]*depth,
      y: m[1]*u + m[4]*v + m[7]*depth,
      z: m[2]*u + m[5]*v + m[8]*depth
    };
  }
}

// Filaments are sampled in 3D once, then particles move continuously
// along the curves. Denser samples near the horizon keep the tight turns smooth.
const SAMPLES = 256;
function makeFilaments() {
  const random = generator(7351);
  const scatter = () => random() + random() + random() - 1.5;
  const filaments = [];
  for (let i = 0; i < 640; i++) {
    const points = new Float32Array((SAMPLES + 1) * 3);
    const arm = i % 4;
    const dust = i % 5 < 2;
    const ember = i % 11 === 0;
    const spread = dust ? .6 : .126;
    const offset = scatter() * spread;
    const phase = arm * TAU / 4 + offset;
    const height = scatter() * spread;
    const twist = scatter() * (dust ? .65 : .22);
    const frequency = 2 + random() * 3;
    const wave = random() * TAU;
    const energy = .10 + random() ** 5 * 1.85;
    for (let j = 0; j <= SAMPLES; j++) {
      const t = j / SAMPLES;
      const r = .158 + 1.82 * t * t;
      const angle = phase + 3.17 * Math.log(r) + twist * t + .105 * Math.sin(5 * r + arm)
        + .018 * Math.sin(frequency * r * 3 + wave);
      const fold = .077 * Math.sin(2 * angle + .9 * r) + .025 * Math.sin(3 * angle - r);
      const ripple = Math.sin(8 * r + wave) * .016 + .014 * Math.sin(angle * 3 + offset * 6);
      const lift = Math.min(1, (r - .14) * 4);
      points[j*3] = Math.cos(angle) * r;
      points[j*3 + 1] = Math.sin(angle) * r;
      points[j*3 + 2] = r * (fold * lift + height + ripple) + .047 * lift;
    }
    filaments.push({ points, dust, ember, energy, offset: random(), rate: .025 + .03 * random() });
  }
  return filaments;
}

const streams = makeFilaments();

function rgb(hex) {
  return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
}

// Linear additive light and a depth channel. Subpixel splats keep moving
// stars stable when their projected size is smaller than one pixel.
class LightField {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Float32Array(width * height * 4);
  }
  add(x, y, depth, color, power) {
    if (x < 0 || y < 0 || x >= this.width - 1 || y >= this.height - 1) return;
    const col = x | 0, row = y | 0;
    const base = 4 * (row * this.width + col);
    const light = this.data;
    if (depth < light[base + 3]) return;
    const dx = x - col, dy = y - row;
    const red = power * color[0], green = power * color[1], blue = power * color[2];
    for (let k = 0; k < 2; k++) {
      const p = base + k * this.width * 4;
      const weight = k ? dy : 1 - dy;
      const left = (1 - dx) * weight;
      const right = dx * weight;
      light[p] += red * left;
      light[p+1] += green * left;
      light[p+2] += blue * left;
      light[p+4] += red * right;
      light[p+5] += green * right;
      light[p+6] += blue * right;
    }
  }
  core(x, y, radius, depth, scale, tint) {
    const light = this.data;
    const span = radius * 1.6;
    const left = Math.max(0, Math.floor(x - span)), right = Math.min(this.width, x + span);
    const top = Math.max(0, Math.floor(y - span)), bottom = Math.min(this.height, y + span);
    for (let j = top; j < bottom; j++) {
      for (let i = left; i < right; i++) {
        const p = 4 * (j * this.width + i);
        const dx = (i - x) / radius, dy = (j - y) / radius;
        const r = Math.sqrt(dx*dx + dy*dy);
        const front = depth + Math.sqrt(Math.max(0, 1 - r*r)) * radius / scale;
        if (front < light[p+3]) continue;
        if (r < 1) {
          light[p] = light[p+1] = light[p+2] = 0;
          light[p+3] = front;
        }
        const edge = Math.abs(r - 1);
        const flare = Math.max(0, (-dx * .94 - dy * .34) / (r || 1)) ** 40;
        const intensity = (5 * Math.exp(-edge * 100) + .5 * Math.exp(-edge * 14)
          + .32 * Math.exp(-Math.abs(r - 1.07) * 170)) * (1 - .52 * dy - .4 * dx + flare * 5);
        light[p] += intensity * tint[0];
        light[p+1] += intensity * tint[1];
        light[p+2] += intensity * tint[2];
      }
    }
  }
}


// A very low frequency cloud layer behind the stars. Noise is cached until
// the size or palette changes, independent of the live particle budget.
function makeSky(w, h, color, sky) {
  const random = generator(2177);
  const noise = Float32Array.from({ length: 65536 }, random);
  function sample(x, y) {
    const col = Math.floor(x), row = Math.floor(y);
    const u = x - col, v = y - row;
    const start = col + row * 256;
    const a = noise[start & 65535] * (1-u) + noise[(start+1) & 65535] * u;
    const b = noise[(start+256) & 65535] * (1-u) + noise[(start+257) & 65535] * u;
    return a * (1-v) + b * v;
  }
  const size = Math.max(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x - w/2) / size, v = (y - h/2) / size;
      let cloud = 0, frequency = 6;
      for (let octave = 0; octave < 7; octave++) {
        cloud += (sample(u * frequency + 17, v * frequency + 45) - .46) / (1 << octave);
        frequency *= 2.2;
      }
      const band = v + u * .45 + .11 * Math.sin(u * 9 + cloud * 2);
      const haze = (.025 + .44 * Math.max(0, cloud + .25) ** 2 / (1 + 55 * band * band))
        * Math.max(.12, 1 - 1.8 * (u*u + v*v));
      const p = 4 * (y*w + x);
      const grain = random() * .005;
      sky[p] = .004 + color[0] * haze + grain;
      sky[p+1] = .007 + color[1] * haze + grain;
      sky[p+2] = .019 + color[2] * haze + grain;
    }
  }
  return sky;
}

// Downsample the radiance before softening it. This creates broad atmospheric
// light without losing individual hot particles in the full-size image.
function bloom(source, width, height, stride) {
  const cols = Math.ceil(width / stride), rows = Math.ceil(height / stride);
  const data = new Float32Array(cols * rows * 3);
  const temp = new Float32Array(data.length);
  let p = 0;
  for (let y = 0; y < height; y++) {
    let k = Math.floor(y / stride) * cols * 3;
    for (let x = 0; x < width; x += stride) {
      const end = Math.min(width, x + stride);
      for (let i = x; i < end; i++) {
        data[k] += source[p];
        data[k+1] += source[p+1];
        data[k+2] += source[p+2];
        p += 4;
      }
      k += 3;
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const base = (y * cols + x) * 3;
        for (let channel = 0; channel < 3; channel++) {
          const i = base + channel;
          temp[i] = .25 * (data[x ? i-3 : i] + 2*data[i] + data[x < cols-1 ? i+3 : i]);
        }
      }
    }
    const line = cols * 3;
    for (let i = 0; i < temp.length; i++) {
      data[i] = .25 * (temp[i < line ? i : i-line] + 2*temp[i] + temp[i+line < temp.length ? i+line : i]);
    }
  }
  return { data, cols, rows, stride };
}

function lightRow(layer, y, row) {
  const { data, cols, rows, stride } = layer;
  const v = clamp((y + .5) / stride - .5, 0, rows - 1);
  const top = Math.floor(v), bottom = Math.min(rows - 1, top + 1);
  const dy = v - top;
  for (let i = 0; i < cols * 3; i++) {
    row[i] = (data[top * cols * 3 + i] * (1-dy) + data[bottom * cols * 3 + i] * dy) / (stride * stride);
  }
}

class VortexRenderer {
  constructor({ snapshot = false } = {}) {
    this.snapshot = snapshot;
    const random = generator(271);
    this.stars = Array.from({length: 5400}, () => ({
      x: random() * 2 - 1, y: random() * 2 - 1, z: random(),
      light: .034 + 4.5 * random() ** 12, phase: random() * TAU
    }));
    this.exposure = new Uint8ClampedArray(8192);
    for (let i = 0; i < this.exposure.length; i++) {
      this.exposure[i] = 255 * (1 - Math.exp(-i / 920));
    }
  }
  prepare(context, width, height, palette) {
    if (width === this.width && height === this.height && palette === this.palette) return;
    this.width = width;
    this.height = height;
    this.palette = palette;
    this.colors = palettes[palette].map(rgb);
    this.field = new LightField(width, height);
    // Print only needs one frame. Reuse the depth buffer for the sky instead
    // of keeping another full-resolution copy of the background in memory.
    const sky = this.snapshot ? this.field.data : new Float32Array(this.field.data.length);
    this.sky = makeSky(width, height, this.colors[0], sky);
    this.frame = context.createImageData(width, height);
  }
  starfield(camera, time) {
    const { width, height, field } = this;
    const size = Math.max(width, height);
    const unit = Math.max(.7, size / 1400);
    const white = [.68, .84, 1];
    for (const star of this.stars) {
      const distance = .05 + star.z * .19;
      const x = width/2 + size * (star.x + distance * Math.sin(camera.yaw + time * .009));
      const y = height/2 + size * (star.y + distance * Math.sin(camera.pitch));
      const intensity = star.light * unit * (.83 + .24 * Math.sin(star.phase + time * .64));
      field.add(x, y, 0, white, intensity);
      if (star.light > 4.24) {
        for (let j = 1; j <= 4 * unit; j++) {
          const power = intensity * .26 / j;
          field.add(x-j, y, 0, white, power);
          field.add(x+j, y, 0, white, power);
          field.add(x, y-j, 0, white, power);
          field.add(x, y+j, 0, white, power);
        }
      }
    }
  }
  // Use the strongest neighbour for each set of streamlines. This bounds
  // per-particle work even when the field contains all 24 cores.
  attraction(center, centers, camera) {
    let neighbour = null, strongest = 0;
    for (const other of centers) {
      if (other === center) continue;
      const dx = other.vortex.x - center.vortex.x;
      const dy = other.vortex.y - center.vortex.y;
      const dz = other.vortex.z - center.vortex.z;
      const strength = other.vortex.size / (.08 + dx*dx + dy*dy + dz*dz);
      if (strength > strongest) {
        strongest = strength;
        neighbour = other;
      }
    }
    if (!neighbour) return null;
    const { vortex } = neighbour;
    const axis = compose(camera.basis, rotation(0, vortex.tilt, vortex.turn));
    const spin = vortex.direction * 1.5;
    return {
      x: (neighbour.x - camera.cx) / neighbour.scale - (center.x - camera.cx) / center.scale,
      y: (neighbour.y - camera.cy) / neighbour.scale - (center.y - camera.cy) / center.scale,
      z: neighbour.depth - center.depth,
      a: axis[2]*spin, b: axis[5]*spin, c: axis[8]*spin,
      mass: .37 * vortex.size
    };
  }
  drawDisk(center, vortex, camera, time, count, quality) {
    const { field, colors, width, height } = this;
    const angle = vortex.phase + vortex.direction * time * .053;
    const m = compose(camera.basis, rotation(angle, vortex.tilt, vortex.turn));
    const tide = center.tide;
    const focal = camera.scale * CAMERA_DISTANCE;
    const size = vortex.size;
    const radius = center.scale * size;
    const strength = clamp(radius / 510, .56, 2);
    const gain = Math.min(2, 1 / quality) * Math.min(1.8, count ** .22);
    const distance = CAMERA_DISTANCE - center.depth;
    const cx = center.x - camera.cx, cy = center.y - camera.cy;
    const budget = Math.floor(streams.length * quality / count ** .79);
    const dustPower = 2.7 * strength ** 1.6;
    const linePower = .29 * strength ** .7;
    for (let index = 0; index < budget; index++) {
      const path = streams[index];
      const { points, dust, ember } = path;
      const phase = path.offset + path.rate * time;
      // Inward travel decreases the polar angle. Reflect Y for clockwise spin.
      const handedness = -vortex.direction;
      const span = dust ? 1 : 2;
      const travel = phase * SAMPLES / span;
      const drift = 1 - (travel % 1);
      const length = SAMPLES / span;
      const heatRadius = .345 + .083 * Math.sin(index * 5.2);
      const brightness = gain * path.energy * (dust ? dustPower : linePower);
      let lastX = 0, lastY = 0;
      for (let j = 0; j < length; j++) {
        const jitter = dust ? Math.sin((j + Math.floor(travel)) * 7241.7 + index * 31) * .49 : 0;
        const sample = span * (j + drift + jitter);
        if (sample < 0) continue;
        const n = Math.floor(sample);
        if (n >= SAMPLES) break;
        const k = n * 3;
        const u = sample - n;
        const x = size * (points[k] + (points[k+3] - points[k]) * u);
        const y = size * (points[k+1] + (points[k+4] - points[k+1]) * u) * handedness;
        const z = size * (points[k+2] + (points[k+5] - points[k+2]) * u);
        let horizontal = m[0]*x + m[1]*y + m[2]*z;
        let vertical = m[3]*x + m[4]*y + m[5]*z;
        let depth = m[6]*x + m[7]*y + m[8]*z;
        const t = sample / SAMPLES;
        if (tide) {
          // Bend the outer arms toward the other core and curl around its axis.
          const dx = tide.x - horizontal, dy = tide.y - vertical, dz = tide.z - depth;
          const pull = t * t * tide.mass / (.15 + dx*dx + dy*dy + dz*dz);
          horizontal += pull * (dx + tide.b*dz - tide.c*dy);
          vertical += pull * (dy + tide.c*dx - tide.a*dz);
          depth += pull * (dz + tide.a*dy - tide.b*dx);
        }
        const range = distance - depth;
        const px = camera.cx + (cx * distance + focal * horizontal) / range;
        const py = camera.cy + (cy * distance + focal * vertical) / range;
        if (range > .3 && px > -60 && py > -60 && px < width+60 && py < height+60) {
          const falloff = (1 - t ** 4) * Math.min(1, t * 11) * Math.max(.2, 1 + .36 * depth) * (.42 + 2.7*t);
          const pulse = Math.sin(phase * TAU + t * 27);
          const hot = ember || t < heatRadius;
          const color = hot ? colors[index % 2 ? 4 : 5] : colors[1 + (index % 3)];
          const power = brightness * falloff * (.68 + .32 * pulse) * (.43 + .57 * Math.min(1, t * 5));
          const cameraZ = CAMERA_DISTANCE + center.depth + depth;
          if (dust) {
            field.add(px, py, cameraZ, color, power);
          } else if (j && pulse > -.85) {
            const dx = lastX - px, dy = lastY - py;
            const steps = Math.min(90, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
            for (let step = 0; step < steps; step++) {
              field.add(px + dx * step / steps, py + dy * step / steps, cameraZ, color, power);
            }
          }
        }
        lastX = px;
        lastY = py;
      }
    }
  }
  develop() {
    const { width, height, field, frame, exposure } = this;
    const light = field.data;
    const output = frame.data;
    const stride = Math.max(3, Math.round(Math.max(width, height) / 240));
    const soft = bloom(light, width, height, stride);
    const wide = bloom(light, width, height, stride * 5);
    const nearRow = new Float32Array((soft.cols + 1) * 3);
    const farRow = new Float32Array((wide.cols + 1) * 3);
    let p = 0;
    const nearMax = Math.max(0, soft.cols - 1.001), farMax = Math.max(0, wide.cols - 1.001);
    const nearScale = 1 / stride, farScale = nearScale / 5;
    for (let y = 0; y < height; y++) {
      lightRow(soft, y, nearRow);
      lightRow(wide, y, farRow);
      for (let x = 0; x < width; x++) {
        const a = clamp((x+.5) * nearScale - .5, 0, nearMax);
        const b = clamp((x+.5) * farScale - .5, 0, farMax);
        const i = a | 0, j = b | 0;
        const u = a-i, v = b-j;
        const shade = light[p+3] ? .18 : 1;
        for (let c = 0; c < 3; c++) {
          const near = nearRow[i*3+c] * (1-u) + nearRow[i*3+c+3] * u;
          const far = farRow[j*3+c] * (1-v) + farRow[j*3+c+3] * v;
          const value = light[p+c] + (near * .99 + far * 1.04) * shade;
          output[p+c] = exposure[Math.min(8191, (value * 1024) | 0)];
        }
        output[p+3] = 255;
        p += 4;
      }
    }
  }
  render(context, camera, vortices, palette, time, quality = 1) {
    this.prepare(context, camera.width, camera.height, palette);
    if (!this.snapshot) this.field.data.set(this.sky);
    this.starfield(camera, time);
    const centers = vortices.map(v => ({ vortex: v, ...camera.project(v) }));
    centers.sort((a, b) => a.depth - b.depth);
    for (const center of centers) {
      const r = center.scale * center.vortex.size * CORE_RADIUS;
      this.field.core(center.x, center.y, r, center.depth + CAMERA_DISTANCE, center.scale, this.colors[5]);
    }
    for (const center of centers) {
      center.tide = this.attraction(center, centers, camera);
      this.drawDisk(center, center.vortex, camera, center.vortex.clock, centers.length, quality);
    }
    this.develop();
    context.putImageData(this.frame, 0, 0);
  }
}
