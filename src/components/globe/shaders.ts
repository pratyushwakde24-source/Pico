import * as THREE from 'three';

/**
 * Custom Earth surface shader blending Day map, Night city-lights map,
 * ocean specular highlights, atmospheric rim scattering, and real-time UTC sun terminator.
 */
export function createEarthShaderMaterial(
  dayMap: THREE.Texture,
  nightMap: THREE.Texture,
  specularMap: THREE.Texture,
  sunDirection: THREE.Vector3
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      dayMap: { value: dayMap },
      nightMap: { value: nightMap },
      specularMap: { value: specularMap },
      sunDirection: { value: sunDirection.clone().normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D dayMap;
      uniform sampler2D nightMap;
      uniform sampler2D specularMap;
      uniform vec3 sunDirection;

      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(sunDirection);
        vec3 V = normalize(cameraPosition - vWorldPos);

        float ndl = dot(N, L);
        // Smooth terminator band around ndl = 0
        float dayFactor = smoothstep(-0.22, 0.28, ndl);
        // Keep dark side slightly lifted so continents stay legible in mission control
        vec3 dayColor = texture2D(dayMap, vUv).rgb * (0.45 + 0.95 * max(0.0, ndl));
        vec3 nightColor = texture2D(nightMap, vUv).rgb * 1.45;
        vec3 surface = mix(nightColor + texture2D(dayMap, vUv).rgb * 0.26, dayColor, dayFactor);

        // Specular glint on oceans
        float specMask = texture2D(specularMap, vUv).r;
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 42.0) * specMask * max(0.0, ndl);
        surface += vec3(0.45, 0.72, 1.0) * spec * 0.48;

        // Warm-to-blue twilight atmospheric scattering right along the terminator
        float twilight = exp(-pow((ndl - 0.02) * 5.2, 2.0));
        surface += vec3(0.14, 0.34, 0.65) * twilight * 0.22;

        // Subtle Rayleigh Fresnel limb glow
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
        vec3 limbColor = mix(vec3(0.14, 0.42, 0.95), vec3(0.32, 0.78, 1.0), smoothstep(-0.35, 0.45, ndl));
        surface += limbColor * fresnel * 0.92;

        gl_FragColor = vec4(surface, 1.0);
      }
    `,
  });
}

/**
 * Outer Fresnel atmosphere halo shell rendered on BackSide with additive blending.
 */
export function createAtmosphereMaterial(sunDirection: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      sunDirection: { value: sunDirection.clone().normalize() },
      glowColor: { value: new THREE.Color('#38bdf8') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 sunDirection;
      uniform vec3 glowColor;
      varying vec3 vNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        // BackSide normals point outward; dot with viewDir approaches 0 at rim
        float intensity = pow(0.66 - dot(vNormal, viewDir), 2.75);
        intensity = clamp(intensity, 0.0, 1.0);
        float sunBoost = 0.55 + 0.45 * smoothstep(-0.4, 0.6, dot(vNormal, normalize(sunDirection)));
        vec3 tinted = mix(vec3(0.36, 0.32, 0.95), glowColor, 0.68);
        gl_FragColor = vec4(tinted * (intensity * 1.45 * sunBoost), intensity * 0.92 * sunBoost);
      }
    `,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Custom starfield shader with 10,000+ stars, spectral color variation, and subtle twinkle.
 */
export function createStarfield(count = 10000): {
  points: THREE.Points;
  update: (timeSec: number) => void;
  dispose: () => void;
} {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);

  let s = 13379001;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    const r = 38 + rnd() * 55;
    const u = rnd() * 2 - 1;
    const phi = rnd() * Math.PI * 2;
    const sinTheta = Math.sqrt(1 - u * u);
    positions[i * 3] = r * sinTheta * Math.cos(phi);
    positions[i * 3 + 1] = r * u;
    positions[i * 3 + 2] = r * sinTheta * Math.sin(phi);

    // Subtle spectral palette: mostly cool white, hints of pale blue and warm amber
    const tint = rnd();
    if (tint < 0.25) {
      colors[i * 3] = 0.72;
      colors[i * 3 + 1] = 0.84;
      colors[i * 3 + 2] = 1.0;
    } else if (tint > 0.88) {
      colors[i * 3] = 1.0;
      colors[i * 3 + 1] = 0.88;
      colors[i * 3 + 2] = 0.72;
    } else {
      const b = 0.78 + rnd() * 0.22;
      colors[i * 3] = b;
      colors[i * 3 + 1] = b;
      colors[i * 3 + 2] = b;
    }

    sizes[i] = 0.7 + Math.pow(rnd(), 3.0) * 2.6;
    phases[i] = rnd() * Math.PI * 2;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      varying vec3 vColor;
      varying float vTwinkle;
      uniform float uTime;

      void main() {
        vColor = color;
        vTwinkle = 0.72 + 0.28 * sin(uTime * 1.4 + aPhase);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (1.25);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vTwinkle;

      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c);
        if (d > 0.5) discard;
        float alpha = smoothstep(0.5, 0.08, d) * vTwinkle;
        gl_FragColor = vec4(vColor, alpha * 0.9);
      }
    `,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  return {
    points,
    update: (timeSec: number) => {
      material.uniforms.uTime.value = timeSec;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * Generates a soft glowing radial sprite texture for satellites & beacons.
 */
export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.22, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.52, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
