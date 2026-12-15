import * as THREE from 'three/webgpu';
import {
  Fn,
  dot,
  float,
  max,
  mix,
  normalView,
  normalWorld,
  normalize,
  positionViewDirection,
  pow,
  saturate,
  smoothstep,
  vec3,
} from 'three/tsl';

export interface PorcelainOptions {
  /** Base albedo TSL node or static color */
  albedoNode: THREE.Node<'vec3'>;
  /** Warm subsurface transmission tint (e.g. crimson-coral or amber-gold) */
  sssColor: THREE.Color;
  /** Subsurface glow intensity (0.35 - 1.4) */
  sssStrength?: number;
  /** Wet cuticle tightness (0..1; higher = sharper glossy wet highlight) */
  wetness?: number;
  /** Optional local thickness / thin-edge factor (0..1, higher = brighter backlit SSS) */
  thicknessNode?: THREE.Node<'float'>;
  /** Optional cavity ambient occlusion factor (0..1, 1 = open, 0 = deep crevice) */
  aoNode?: THREE.Node<'float'>;
  /** Fresnel grazing rim tint */
  rimColor?: THREE.Color;
  rimStrength?: number;
  /** Roughness base (overridden slightly by wetness) */
  roughness?: number;
  metalness?: number;
  side?: THREE.Side;
}

/**
 * Shoal-inspired Dual-Lobe Wet Porcelain + Subsurface Scattering (SSS) material factory
 * built on Three.js r187 MeshPhysicalNodeMaterial + TSL.
 *
 * Combines:
 *  - Physical studio PMREM reflections & clearcoat
 *  - Dual specular lobes: razor-wet cuticle highlight (pow 76) + broad satin ceramic sheen (pow 32)
 *  - Analytical wrap diffuse + back-lit thickness Subsurface Scattering (SSS) glow
 *  - Grazing Fresnel organic membrane rim + micro-cavity AO darkening
 */
export function createPorcelainMaterial(options: PorcelainOptions): THREE.MeshPhysicalNodeMaterial {
  const sssCol = vec3(options.sssColor.r, options.sssColor.g, options.sssColor.b);
  const rimCol = options.rimColor
    ? vec3(options.rimColor.r, options.rimColor.g, options.rimColor.b)
    : vec3(0.92, 0.96, 1.0);
  const sssStrength = float(options.sssStrength ?? 0.68);
  const wetness = float(options.wetness ?? 0.82);
  const rimStrength = float(options.rimStrength ?? 0.28);

  const mat = new THREE.MeshPhysicalNodeMaterial({
    roughness: options.roughness ?? 0.24,
    metalness: options.metalness ?? 0.04,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.35,
    side: options.side ?? THREE.FrontSide,
  });

  const ao = options.aoNode ?? float(1.0);
  const thickness = options.thicknessNode ?? float(0.65);

  mat.colorNode = options.albedoNode.mul(mix(float(0.32), float(1.0), ao));

  mat.emissiveNode = Fn(() => {
    const N = normalize(normalWorld);
    const V = normalize(positionViewDirection);
    const Nv = normalize(normalView);

    // Key studio directional vector & opposite warm rim vector in world space
    const Lkey = normalize(vec3(0.58, 0.72, 0.64));
    const Lback = normalize(vec3(-0.62, -0.25, -0.74));

    // Wrapped terminator subsurface bleed (warm fleshy glow across light/shadow boundary)
    const ndl = dot(N, Lkey);
    const wrapBand = smoothstep(float(-0.55), float(0.42), ndl).mul(
      smoothstep(float(0.95), float(-0.15), ndl)
    );

    // Backlit transmission (view-aligned forward scatter through thin lobes / vesicles)
    const backH = normalize(Lback.add(N.mul(0.45)));
    const backScatter = pow(saturate(dot(V, backH.negate())), float(3.2));

    const keyBackH = normalize(Lkey.add(N.mul(0.38)));
    const keyScatter = pow(saturate(dot(V, keyBackH.negate())), float(4.0));

    const sssTerm = sssCol
      .mul(wrapBand.mul(0.32).add(backScatter.mul(0.75)).add(keyScatter.mul(0.55)))
      .mul(thickness)
      .mul(sssStrength)
      .mul(mix(float(0.45), float(1.0), ao));

    // Dual-lobe wet porcelain specular (shoal/porcelain-inspired sharp + broad lobes)
    const Hkey = normalize(Lkey.add(V));
    const ndh = max(dot(N, Hkey), float(0.0));
    const sharpSpec = pow(ndh, float(88.0)).mul(0.72).mul(wetness);
    const broadSpec = pow(ndh, float(28.0)).mul(0.18).mul(wetness);

    // Fresnel grazing cuticle sheen
    const fres = pow(saturate(float(1.0).sub(max(dot(Nv, V), float(0.0)))), float(3.4));
    const rimTerm = rimCol.mul(fres).mul(rimStrength).mul(mix(float(0.35), float(1.0), ao));

    return sssTerm
      .add(vec3(1.0, 0.97, 0.93).mul(sharpSpec.add(broadSpec)))
      .add(rimTerm);
  })();

  return mat;
}
