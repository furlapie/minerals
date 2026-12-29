/* How the older models in /habits/old were drawn, each as it was at its time. They are only shown for fun, next to the one of
   today: see _data/oldModels.json. What these entries mean is explained in habit-looks.js. This file is fetched with the first of them.
   An older model that is not in this list had no look of its own, and is drawn with black lines like a crystal. */
import { LOOKS, ROCK } from './habit-looks.js';

export const OLD_LOOKS = {
  'aciculare-2': {
    faces: part => part < 0.2 ? 0.4 : 0.75, rock: true, thin: true, ownFirst: true, roughness: 0.45,
    shared: ROCK,
    color: `
      bool stone = vColor.b < .2;
      float far = saturate(length(vFrom)), grain = 0.;
      vec3 side = stone ? rockAt(vFrom * 1.4, normalize(vSide), grain) : normalize(vSide);
      vec3 ground = TINTS > 1 ? mix(tints[TINTS - 1], vec3(.069, .061, .051), .35) : mix(vec3(.105, .091, .075), tints[0], .22);
      diffuseColor.rgb = stone ? ground * (1. + grain * 1.3) : tints[0] * mix(.55, 1.12, vColor.g);
      float glow = stone ? vColor.r * (.8 + .2 * smoothstep(-.6, .3, grain)) : mix(.5, 1., vColor.r) * (vColor.b > .8 ? mix(.28, 1., smoothstep(.02, .5, far)) : .8);`,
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

  'aciculare-3': {
    faces: part => part < 0.2 ? 0.4 : 0.75, rock: true, thin: true, ownFirst: true, roughness: 0.45,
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

  'botroidale-2': {
    surface: 'old/botroidale.jpg', roughness: 0.5,
    color: `
      vec3 tone = textureCube(tones, vFrom).rgb;
      vec3 tint = tintAt(tone.b, .10);
      float light = tone.g * 2. - 1.;
      diffuseColor.rgb = mix(tint * (1. + light * .8), vec3(1.), max(light, 0.) * .12);
      float glow = tone.r;`,
    normal: 'normal = normalize(normalMatrix * (textureCube(relief, vFrom).xyz * 2. - 1.));',
    light: `
      float facing = saturate(dot(normal, geometryViewDir));
      reflectedLight.directDiffuse *= mix(1., tone.r, .8);
      reflectedLight.indirectDiffuse *= tone.r;
      reflectedLight.indirectDiffuse += diffuseColor.rgb * pow(1. - facing, 2.5) * .35 * tone.r;      // light that passes through the rim
      reflectedLight.directSpecular = reflectedLight.directSpecular * tone.r * 1.2
        + studio(reflect(-geometryViewDir, normal), 1.) * (.034 + .375 * pow(1. - facing, 5.)) * smoothstep(.1, .8, tone.r);`
  },

  'dendritico-2': {
    faces: part => part < 0.2 ? 0.4 : 2, rock: true, thin: true, roughness: 0.4,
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

  'geodico-2': {
    faces: part => part < 0.2 ? 0.4 : 2, rock: true, slice: 'old/geodico.jpg', thin: true, roughness: 0.45,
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
  },

  'lamellare-4': {
    faces: () => 0.88, thin: true, roughness: 0.4,
    shared: `
      const vec3 AXIS = vec3(.211, .869, -.448);
      float chance(float i) { return fract(sin(i * 91.17) * 4375.85); }
      float layers(float x) { float i = floor(x), f = x - i; return mix(chance(i), chance(i + 1.), f * f * (3. - 2. * f)) * 2. - 1.; }`,
    color: `
      float height = dot(vFrom, AXIS), wall = smoothstep(.6, .4, abs(dot(normalize(vSide), AXIS)));
      float fine = (layers(height * 157.) * .6 + layers(height * 390.) * .5) * saturate(.008 / fwidth(height) - .4) * wall;     // the edges of the thinnest sheets
      if (vColor.b > .85) fine = 0.;                                                    // not on the pages that lift: AXIS is not across them
      vec3 tint = tintAt(vColor.b, .09);
      diffuseColor.rgb = tint * (1. + (vColor.g * 2. - 1. + fine * .22) * .8);
      float glow = vColor.r;`,
    normal: `
      vec3 at = vFrom * 1.5, wavy = vec3(sin(at.x * 5.1 + at.z * 3.3 + 1.), sin(at.y * 4.3 - at.x * 2.7), sin(at.z * 5.9 + at.y * 3.1 + 2.)) + .6 * sin(at.zxy * 11.3 + at.yzx * 7.1);
      normal = normalize(normal + normalMatrix * (AXIS * fine * .55 + wavy * .016));`,
    light: `
      float facing = saturate(dot(normal, geometryViewDir));
      reflectedLight.directDiffuse *= mix(1., vColor.r, .8);
      reflectedLight.directDiffuse += diffuseColor.rgb * .55 * saturate(dot(-normal, directionalLights[0].direction)) * (.4 + .6 * vColor.r) * (1. - wall);     // light that comes through a sheet
      reflectedLight.indirectDiffuse *= vColor.r;
      vec3 mirror = studio(reflect(-geometryViewDir, normal), 3.) * (.10 + .6 * pow(1. - facing, 4.));
      reflectedLight.directSpecular = (reflectedLight.directSpecular * .6 + mirror * mix(vec3(1.), tint / max(max(tint.r, tint.g), tint.b), .5)) * mix(1., .35, wall) * vColor.r;`
  },

  'lamellare-5': {
    faces: () => 0.88, thin: true, roughness: 0.4,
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

  'lamellare-6': LOOKS.lamellare
};
