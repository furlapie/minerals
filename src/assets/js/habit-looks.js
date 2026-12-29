/* How the solid habits look, after the way mineralogy describes them. A model in /habits gives the shape. What its triangles
   are too coarse for is added while it is drawn: the grain of a stone, the sheen of fibres, the gloss of bubbles.
   scripts/habits (for massiccio scripts/stone) makes the models and the pictures, and explains what they hold. */
import * as THREE from 'three';

const PICTURES = '/assets/textures/';

/* In a fragment shader vFrom is the place on the model, 1 being its radius, as seen from where its surface was recorded, and
   vSide the way the face looks. The three numbers of a picture, or of a face in a model file, are always: shadow (1 = none),
   lighter and darker spots (0.5 = the plain color) and the place among the colors of the specimen, or the part of the model. */
const SHARED = `
  vec3 tintAt(float place, float soft) {
    vec3 tint = tints[0];
    for (int i = 1; i < TINTS; i++) tint = mix(tint, tints[i], smoothstep(-soft, soft, place * float(TINTS) - float(i)));
    return tint;
  }
  float lamp(vec3 dir, vec3 at, vec2 size, float soft) {      // a rectangular lamp, as a shiny surface shows it
    vec3 x = normalize(cross(vec3(0., 1., 0.), at)), y = cross(at, x);
    float ahead = dot(dir, at);
    vec2 d = abs(vec2(dot(dir, x), dot(dir, y)) / max(ahead, .001)) - size;
    return ahead > 0. ? smoothstep(soft, 0., d.x) * smoothstep(soft, 0., d.y) : 0.;
  }
  vec3 studio(vec3 dir, float soft) {                         // the room around the model: a large lamp, a small one, a bright ceiling
    return vec3(1., .97, .92) * 8. / soft * lamp(dir, normalize(vec3(-5., 6.5, 5.5)), vec2(.27, .20), .17 * soft)
      + vec3(.86, .93, 1.) * 2.2 * lamp(dir, normalize(vec3(7., 1.5, 2.)), vec2(.16, .7), .25)
      + vec3(.75, .8, .9) * .55 * smoothstep(-.3, 1., dir.y) + vec3(.10, .09, .08);
  }`;

/* Rough rock: a picture that repeats, laid on from three sides, each where the surface faces it */
const ROCK = `
  uniform sampler2D rock;
  vec3 rockAt(vec3 at, vec3 side, out float grain) {
    vec3 w = pow(abs(side), vec3(4.));
    w /= w.x + w.y + w.z;
    vec3 x = texture2D(rock, at.zy).xyz * 2. - 1., y = texture2D(rock, at.xz).xyz * 2. - 1., z = texture2D(rock, at.xy).xyz * 2. - 1.;
    grain = dot(w, vec3(x.z, y.z, z.z));
    return normalize(side + w.x * vec3(0., x.y, x.x) + w.y * vec3(y.x, 0., y.y) + w.z * vec3(z.x, z.y, 0.));
  }`;

const LOOKS = {
  /* Massive: no shape of its own, a piece of rock. The colors meet in ragged borders */
  massiccio: {
    surface: 'massiccio.jpg', roughness: 0.82, sun: 3, sky: 0.75,
    color: `
      vec3 tone = textureCube(tones, vFrom).rgb;
      vec3 tint = tintAt(tone.b, .05);
      float light = tone.g * 2. - 1.;
      diffuseColor.rgb = mix(tint * (light < 0. ? 1. + light * .65 : 1. + light * .8), vec3(1.), max(light, 0.) * (.04 + .5 * luminance(tint)));
      float glow = tone.r * tone.r;`,
    normal: `
      vec3 fine = textureCube(relief, vFrom).xyz * 2. - 1., broad = textureCube(relief, vFrom, 3.).xyz * 2. - 1.;
      normal = normalize(normalMatrix * fine);`,
    light: `
      vec3 facet = normalize(normalMatrix * (broad + (fine - broad) * 2.2));     // single grains glint while the stone turns
      float glint = pow(saturate(dot(facet, normalize(directionalLights[0].direction + geometryViewDir))), 260.);
      reflectedLight.directSpecular = (reflectedLight.directSpecular + directionalLights[0].color * glint * .15) * tone.r;
      reflectedLight.directDiffuse *= mix(1., tone.r, .7);
      reflectedLight.indirectDiffuse *= tone.r;`
  },

  /* Botryoidal, "like a bunch of grapes": a crust of glossy balls on a rock. Its broken front shows how they grew: needles that
     spread from one point, in layers. RIGHT and UP are the directions of the picture of that break, see scripts/habits/botroidale.py */
  botroidale: {
    faces: part => part > 0.5 ? 0.96 : 2, surface: 'botroidale.jpg', slice: 'botroidale-cut.jpg', rock: true, ownFirst: true, roughness: 0.5,
    shared: `${ROCK}
      uniform sampler2D slice;
      const vec3 RIGHT = vec3(.766, 0., -.6428), UP = vec3(-.1336, .9781, -.1593);`,
    color: `
      bool cut = vColor.b > .5;
      vec2 spot = vec2(dot(vFrom, RIGHT), dot(vFrom, UP)) * reach / 176. + .5;
      vec3 tone = cut ? texture2D(slice, spot).rgb : textureCube(tones, vFrom).rgb, side = cut ? vSide : textureCube(relief, vFrom).xyz * 2. - 1.;
      float crust = smoothstep(.05, .13, tone.b), grain = 0., light = tone.g * 2. - 1.;
      if (cut) {
        vec2 d = vec2(1. / 800., 0.);                                                    // what is lighter stands out a little
        vec2 slope = vec2(texture2D(slice, spot + d).g - texture2D(slice, spot - d).g, texture2D(slice, spot + d.yx).g - texture2D(slice, spot - d.yx).g);
        side = normalize(normalize(side) - RIGHT * (slope.x * .8 - (tone.r - .5) * 1.1) - UP * slope.y * .8);
      }
      vec3 bare = crust < 1. ? rockAt(vFrom * 1.4, side, grain) : side;
      vec3 ground = mix(vec3(.105, .091, .075), tints[TINTS - 1], TINTS > 1 ? .3 : .15);
      vec3 tint = tintAt((tone.b - .2) / .8, cut ? .25 : .12);
      tint = mix(tint * (1. + light * (cut ? .95 : .8)), vec3(1.), max(light, 0.) * (cut ? .30 : .12));
      diffuseColor.rgb = mix(ground * (1. + grain * 1.3 + light * .5), tint, crust);
      side = normalize(mix(bare, side, crust));
      float shadow = cut ? 1. : tone.r, glow = shadow * mix(.8 + .2 * smoothstep(-.6, .3, grain), 1., crust);`,
    normal: 'normal = normalize(normalMatrix * side);',
    light: `
      float facing = saturate(dot(normal, geometryViewDir));
      reflectedLight.directDiffuse *= mix(1., glow, .8);
      reflectedLight.indirectDiffuse *= glow;
      if (!cut) reflectedLight.indirectDiffuse += diffuseColor.rgb * pow(1. - facing, 2.5) * .35 * glow * crust;      // light that passes through the rim
      vec3 mirror = studio(reflect(-geometryViewDir, normal), cut ? 2.5 : 1.) * ((cut ? .10 : .034) + .375 * pow(1. - facing, 5.)) * smoothstep(.1, .8, glow);
      reflectedLight.directSpecular = mix(reflectedLight.directSpecular * .4 * glow, reflectedLight.directSpecular * glow * (cut ? .6 : 1.2) + mirror, crust);`
  },

  /* Fibrous: very fine parallel fibres, packed into one mass with a silky sheen. The third number is how the fibres lean */
  fibroso: {
    surface: 'fibroso.jpg', stretch: 3, thin: true, roughness: 0.55,
    color: `
      vec3 tone = textureCube(tones, vFrom).rgb;
      vec3 tint = tintAt(.5 + vFrom.x * .55, .3), sheen = pow(tint / max(max(tint.r, tint.g), tint.b), vec3(.45, .5, .75));     // brown shines like gold
      float light = tone.g * 2. - 1.;
      diffuseColor.rgb = tint * .85 * (1. + min(light, 0.) * 1.4) + sheen * max(light, 0.) * (.10 + .5 * luminance(tint));
      float glow = tone.r;`,
    normal: `
      vec3 fine = textureCube(relief, vFrom).xyz * 2. - 1., broad = textureCube(relief, vFrom, 4.).xyz * 2. - 1.;
      normal = normalize(normalMatrix * (fine + (fine - broad) * .7));`,
    light: `
      vec3 fibre = normalize(normalMatrix * vec3((tone.b * 2. - 1.) * 1.2, 1., 0.));
      vec3 spot = normalize(modelViewMatrix[3].xyz + vec3(-1.73, 1.73, 1.6) * size + vViewPosition);     // a lamp close by: its sheen is a band across the fibres
      float along = dot(fibre, normalize(spot + geometryViewDir)) - .6 + light * .09 + dot(fibre, normal) * .12;
      float silk = (exp(-along * along * 170.) + .16 * exp(-along * along * 18.)) * (.3 + .7 * saturate(dot(normal, spot)));
      reflectedLight.directDiffuse *= mix(1., tone.r, .8);
      reflectedLight.indirectDiffuse *= tone.r;
      reflectedLight.directSpecular = (reflectedLight.directSpecular * .5 + silk * sheen * .55 * (1. - .35 * luminance(tint))) * tone.r;`
  },

  /* Lamellar: thin plates, one behind the other like the pages of a book (mica), or loose leaves (gold) */
  lamellare: {
    faces: () => 0.88, roughness: 0.4,
    color: `
      bool edge = vColor.b > .5;
      vec3 tint = tintAt(fract(vColor.b * 2.), .09);
      diffuseColor.rgb = tint * (1. + (vColor.g * 2. - 1.) * .8);
      float glow = vColor.r;`,
    normal: `
      vec3 at = vFrom * 1.5, wavy = vec3(sin(at.x * 5.1 + at.z * 3.3 + 1.), sin(at.y * 4.3 - at.x * 2.7), sin(at.z * 5.9 + at.y * 3.1 + 2.)) + .6 * sin(at.zxy * 11.3 + at.yzx * 7.1);
      normal = normalize(normal + normalMatrix * wavy * .045);`,
    light: `
      float facing = saturate(dot(normal, geometryViewDir));
      reflectedLight.directDiffuse *= mix(1., vColor.r, .8);
      if (!edge) reflectedLight.directDiffuse += diffuseColor.rgb * .55 * saturate(dot(-normal, directionalLights[0].direction)) * (.4 + .6 * vColor.r);     // light that comes through a leaf
      reflectedLight.indirectDiffuse = (reflectedLight.indirectDiffuse + diffuseColor.rgb * .10) * vColor.r;
      vec3 mirror = studio(reflect(-geometryViewDir, normal), 3.) * (.28 + .6 * pow(1. - facing, 4.));
      reflectedLight.directSpecular = (reflectedLight.directSpecular * .6 + mirror * mix(vec3(1.), tint / max(max(tint.r, tint.g), tint.b), .7)) * (edge ? .35 : 1.) * vColor.r;`
  },

  /* Acicular, "like needles": stiff, pointed crystals as thin as hair that grow out of one spot, here on a piece of rock */
  aciculare: {
    faces: part => part < 0.2 ? 0.4 : 0.75, rock: true, ownFirst: true, roughness: 0.45,
    shared: ROCK,
    color: `
      bool stone = vColor.b < .2;
      float grain = 0.;
      vec3 side = stone ? rockAt(vFrom * 1.4, normalize(vSide), grain) : normalize(vSide);
      vec3 ground = TINTS > 1 ? mix(tints[TINTS - 1], vec3(.069, .061, .051), .35) : mix(vec3(.105, .091, .075), tints[0], .22);
      diffuseColor.rgb = stone ? ground * (1. + grain * 1.3) : tints[0] * mix(.55, 1.12, vColor.g);
      float glow = stone ? vColor.r * (.8 + .2 * smoothstep(-.6, .3, grain)) : mix(.5, 1., vColor.r) * mix(.28, 1., smoothstep(.02, .5, length(vFrom)));`,
    normal: 'if (stone) normal = normalize(normalMatrix * side);',
    light: `
      reflectedLight.directDiffuse *= mix(1., glow, .85);
      reflectedLight.indirectDiffuse *= glow;
      if (stone) reflectedLight.directSpecular *= .4 * glow;
      else {
        vec3 along = normalize(normalMatrix * vFrom), sun = directionalLights[0].direction;
        float slant = dot(along, normalize(sun + geometryViewDir)), facing = saturate(dot(normal, geometryViewDir));
        reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, BRDF_Lambert(diffuseColor.rgb) * directionalLights[0].color * (.45 + .55 * dot(along, sun)) * glow, .55);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * .22 * glow;                  // light passes through the thin glass
        reflectedLight.directSpecular = (reflectedLight.directSpecular * .5 + mix(tints[0], vec3(1.), .6) * pow(max(1. - slant * slant, 0.), 30.) * .4      // a thin rod shines where it lies across the light
          + studio(reflect(-geometryViewDir, normal), 2.) * (.05 + .5 * pow(1. - facing, 4.))) * glow;
      }`
  },

  /* Dendritic, "like a tree": arms that carry smaller arms at the same angle, all made of small crystals, on a stone. With two
     colors the stone has the first and the branches the last */
  dendritico: {
    faces: part => part < 0.2 ? 0.4 : 2, rock: true, roughness: 0.4,
    shared: ROCK,
    color: `
      bool stone = vColor.b < .2;
      float grain = 0.;
      vec3 side = stone ? rockAt(vFrom * 1.4, normalize(vSide), grain) : normalize(vSide), tint = tints[TINTS - 1];
      vec3 ground = TINTS > 1 ? tints[0] * .75 : mix(vec3(.105, .091, .075), tint, .15);
      diffuseColor.rgb = stone ? ground * (1. + grain * 1.3) : tint * (.6 + .8 * vColor.g);
      float glow = vColor.r * (stone ? .8 + .2 * smoothstep(-.6, .3, grain) : 1.);`,
    normal: 'if (stone) normal = normalize(normalMatrix * side);',
    light: `
      reflectedLight.directDiffuse *= mix(1., glow, .85);
      reflectedLight.indirectDiffuse *= glow;
      if (stone) reflectedLight.directSpecular *= .4 * glow;
      else {
        float facing = saturate(dot(normal, geometryViewDir));
        vec3 metal = mix(vec3(1.), tint / max(max(tint.r, tint.g), tint.b), .6);
        reflectedLight.directSpecular = (reflectedLight.directSpecular * .6 + studio(reflect(-geometryViewDir, normal), 2.) * (.34 + .5 * pow(1. - facing, 4.)) * metal) * glow;
      }`
  },

  /* Geode: a rough shell, bands of agate, and crystals that point to the hollow in the middle. The specimen's colors go from the outside in */
  geodico: {
    faces: part => part < 0.2 ? 0.4 : 2, rock: true, slice: 'geodico.jpg', roughness: 0.45,
    shared: `${ROCK}
      uniform sampler2D slice;`,
    color: `
      bool shell = vColor.b < .2, cut = !shell && vColor.b < .8;
      float grain = 0.;
      vec3 side = shell ? rockAt(vFrom * 1.2, normalize(vSide), grain) : normalize(vSide);
      vec3 tone = cut ? texture2D(slice, vFrom.xy * reach / 192. + .5).rgb : vec3(vColor.rg, 1.);
      vec3 tint = shell ? mix(tints[0], vec3(.19, .15, .115), .5) : tintAt(tone.b, .2);
      float light = tone.g * 2. - 1., deep = smoothstep(.34, .66, length(vFrom));
      diffuseColor.rgb = shell ? tint * .95 * (1. + grain)
        : cut ? mix(tint * (1. + light * .8), vec3(1.), max(light, 0.) * .22)
        : mix(tint, vec3(.62), deep * .35) * (.85 + .3 * vColor.g);                    // the crystals are paler at the foot
      float glow = shell ? vColor.r * (.75 + .25 * smoothstep(-.6, .3, grain)) : cut ? tone.r : vColor.r * mix(1., .62, deep);`,
    normal: 'if (shell) normal = normalize(normalMatrix * side);',
    light: `
      reflectedLight.directDiffuse *= mix(1., glow, .8);
      reflectedLight.indirectDiffuse *= glow;
      if (shell) reflectedLight.directSpecular *= .35 * glow;
      else {
        float facing = saturate(dot(normal, geometryViewDir)), gloss = .05 + .8 * pow(1. - facing, 5.);
        reflectedLight.directSpecular = (reflectedLight.directSpecular * .5 + studio(reflect(-geometryViewDir, normal), cut ? 1. : 1.6) * gloss * (cut ? .8 : 1.6)) * glow;
        if (!cut) {                                                                      // a crystal also shows the room through itself, in its own color
          vec3 inside = reflect(refract(-geometryViewDir, normal, .65), normalize(normalMatrix * -vFrom));
          reflectedLight.indirectDiffuse += diffuseColor.rgb * (.16 + .30 * studio(inside, 2.)) * glow;
        }
      }`
  }
};

/* A surface as seen from a point inside the model, on the six sides of a cube: which way it faces, and its three numbers */
async function loadSurface(picture) {
  const image = await new THREE.ImageLoader().loadAsync(PICTURES + picture);
  const cube = (size, columns, top) => {
    const sides = Array.from({ length: 6 }, (_, i) => {
      const side = document.createElement('canvas');
      side.width = side.height = size;
      side.getContext('2d').drawImage(image, -(i % columns) * size, -top - Math.floor(i / columns) * size);
      return side;
    });
    return Object.assign(new THREE.CubeTexture(sides), { anisotropy: 8, needsUpdate: true });
  };
  const size = image.width / 3;
  return { relief: cube(size, 3, 0), tones: cube(size / 2, 6, size * 2) };
}

const pictures = new Map();
function loadPicture(name) {
  if (!pictures.has(name)) {
    pictures.set(name, new THREE.TextureLoader().loadAsync(PICTURES + name)
      .then(texture => Object.assign(texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 })));
  }
  return pictures.get(name);
}

/* The pictures that a model needs, or null if it has no look of its own */
export async function loadLook(url) {
  const name = url.split('/').pop().replace('.stl', ''), look = LOOKS[name];
  if (!look) return null;
  const [surface, rock, slice] = await Promise.all([look.surface && loadSurface(look.surface), look.rock && loadPicture('rock.jpg'), look.slice && loadPicture(look.slice)]);
  return { name, ...look, pictures: { ...surface, ...(rock && { rock }), ...(slice && { slice }) } };
}

/* Rounds off the edges where faces meet at a small angle, and lets their shadows run into each other */
function smooth(geometry, most) {
  const { position, normal, color } = geometry.attributes, count = position.count;
  const shade = color.clone(), rounded = normal.clone(), around = new Map(), keys = new Float64Array(count);
  const step = v => Math.round(v * 5000) + 16384;
  for (let i = 0; i < count; i++) {
    const key = keys[i] = (step(position.getX(i)) * 32768 + step(position.getY(i))) * 32768 + step(position.getZ(i));
    if (around.has(key)) around.get(key).push(i); else around.set(key, [i]);
  }
  for (let i = 0; i < count; i++) {
    const nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i), least = most(color.getZ(i));
    let x = 0, y = 0, z = 0, light = 0, found = 0;
    for (const j of around.get(keys[i])) {
      const mx = normal.getX(j), my = normal.getY(j), mz = normal.getZ(j);
      if (j !== i && nx * mx + ny * my + nz * mz < least) continue;
      x += mx; y += my; z += mz; light += color.getX(j); found++;
    }
    const length = Math.hypot(x, y, z) || 1;
    rounded.setXYZ(i, x / length, y / length, z / length);
    shade.setX(i, light / found);
  }
  geometry.setAttribute('normal', rounded);
  geometry.setAttribute('color', shade);
}

/* Adds the model with its look to the scene, in the colors of the specimen; `own` is which of them its mineral has.
   The lights stay with the viewer, so the relief is well lit from all sides. */
export function addLook(scene, camera, geometry, colors, own = 0) {
  const { look, from, reach } = geometry.userData, hsl = {};
  const tints = colors.map(value => {
    const color = new THREE.Color(value);
    color.getHSL(hsl, THREE.SRGBColorSpace);
    if (hsl.l > 0.9) return color.multiplyScalar(0.8);   // pure white would not be seen on a light page
    return color.setHSL(hsl.h, hsl.s, Math.max(hsl.l, 0.35), THREE.SRGBColorSpace);   // nor black on a dark one
  });
  if (look.ownFirst) tints.unshift(...tints.splice(own, 1));
  if (look.faces) smooth(geometry, look.faces);

  const material = new THREE.MeshStandardMaterial({ roughness: look.roughness, vertexColors: !!look.faces, side: look.thin || look.faces ? THREE.DoubleSide : THREE.FrontSide });
  material.defines.TINTS = tints.length;
  material.customProgramCacheKey = () => look.name;
  material.onBeforeCompile = shader => {
    for (const [name, picture] of Object.entries(look.pictures)) shader.uniforms[name] = { value: picture };
    Object.assign(shader.uniforms, {
      tints: { value: tints }, from: { value: from }, size: { value: geometry.boundingSphere.radius }, reach: { value: reach },
      stretch: { value: look.stretch || 1 }
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 from;\nuniform float size, stretch;\nvarying vec3 vFrom, vSide;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFrom = (position - from) / size * vec3(1., 1., stretch);\nvSide = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vFrom, vSide;
        uniform vec3 tints[TINTS];
        uniform float size, reach;
        uniform mat3 normalMatrix;
        uniform mat4 modelViewMatrix;
        ${look.surface ? 'uniform samplerCube relief, tones;' : ''}
        ${SHARED}
        ${look.shared || ''}`)
      .replace('#include <color_fragment>', look.color)
      .replace('#include <normal_fragment_maps>', look.normal)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= glow;')
      .replace('#include <aomap_fragment>', look.light)
      .replace('#include <opaque_fragment>', `
        outgoingLight = min(outgoingLight, .55) + .45 * (1. - exp(-max(outgoingLight - .55, 0.) / .45));     // bright stones keep their relief
        #include <opaque_fragment>`);
  };

  const distance = camera.position.length();
  const lamp = (color, strength, ...place) => {
    const light = new THREE.DirectionalLight(color, strength);
    light.position.set(...place);
    light.target.position.set(0, 0, -distance);   // always from the same side, also when the camera comes closer
    camera.add(light, light.target);
  };
  lamp(0xfff6ea, look.sun || 2.6, -5, 5.5, 0.5);     // the main light
  lamp(0xdfe9ff, 0.55, 6, -1, 1);                    // fills the shadows
  lamp(0xffffff, 1.1, 3, 4, -9);                     // along the rim
  scene.add(camera, new THREE.HemisphereLight(0xffffff, 0x8d8a86, look.sky || 0.85), new THREE.Mesh(geometry, material));
  return material;
}
