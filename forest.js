import * as THREE from "./vendor/three/three.module.js";

(() => {
  "use strict";

  const canvas = document.getElementById("forestCanvas");
  if (!canvas) return;

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = reducedMotionQuery.matches;
  let renderer;
  let camera;
  let frameId = 0;
  let lastFrame = 0;
  let elapsed = 0;
  let meteorAt = 0;
  let meteorStart = 0;
  let meteorActive = false;
  const animatedUniforms = [];
  const mistUniforms = [];
  const responsiveLayouts = [];
  const random = Math.random;

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: false,
      antialias: true,
      powerPreference: "high-performance",
      stencil: false,
      depth: true
    });
  } catch (error) {
    canvas.classList.add("forest-fallback");
    return;
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  renderer.setClearColor(0x06100c, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06100c);
  scene.fog = new THREE.FogExp2(0x091710, 0.0125);

  camera = new THREE.PerspectiveCamera(49, 1, 0.1, 240);
  camera.position.set(0, 5.2, 22);
  camera.lookAt(0, 1.7, -34);
  camera.aspect = Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();

  scene.add(new THREE.HemisphereLight(0xb7c9b0, 0x07100b, 0.78));

  const moonlight = new THREE.DirectionalLight(0xc5d5c5, 1.35);
  moonlight.position.set(-20, 34, -26);
  scene.add(moonlight);

  const clearingLight = new THREE.PointLight(0x3c7250, 21, 86, 2);
  clearingLight.position.set(0, 4.5, -17);
  scene.add(clearingLight);

  const distantLight = new THREE.PointLight(0x264f3a, 18, 110, 2);
  distantLight.position.set(15, 8, -56);
  scene.add(distantLight);

  function makeHalo(color, opacity, size) {
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: opacity }
      },
      vertexShader: [
        "varying vec2 vUv;",
        "void main() {",
        "  vUv = uv;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 uColor;",
        "uniform float uOpacity;",
        "varying vec2 vUv;",
        "void main() {",
        "  float d = length((vUv - 0.5) * 2.0);",
        "  float glow = pow(max(0.0, 1.0 - d), 3.2);",
        "  float inner = 1.0 - smoothstep(0.0, 0.42, d);",
        "  float alpha = (glow * 0.62 + inner * 0.18) * uOpacity;",
        "  gl_FragColor = vec4(uColor, alpha);",
        "}"
      ].join("\n")
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
    mesh.renderOrder = 1;
    return mesh;
  }

  const moonHalo = makeHalo(0x829c83, 0.32, 54);
  moonHalo.position.set(-22, 30, -101);
  moonHalo.quaternion.copy(camera.quaternion);
  scene.add(moonHalo);

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(3.2, 48, 32),
    new THREE.MeshStandardMaterial({
      color: 0xc6d4bb,
      emissive: 0xa2b99f,
      emissiveIntensity: 0.62,
      roughness: 1,
      metalness: 0
    })
  );
  moon.position.set(-22, 30, -99);
  scene.add(moon);

  const moonCraterMaterial = new THREE.MeshBasicMaterial({ color: 0x8c9d88, transparent: true, opacity: 0.26 });
  const moonCraterData = [
    [-0.9, 0.52, 0.43],
    [0.7, 0.95, 0.28],
    [0.98, -0.5, 0.34],
    [-0.25, -1.1, 0.22]
  ];
  moonCraterData.forEach((crater) => {
    const radius = crater[2];
    const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 18), moonCraterMaterial);
    disc.position.set(-22 + crater[0], 30 + crater[1], -95.78);
    scene.add(disc);
  });

  function hashNoise(x, z) {
    const value = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
    return (value - Math.floor(value)) * 2 - 1;
  }

  function groundHeight(x, z) {
    return -1.15
      + Math.sin(x * 0.095 + z * 0.028) * 0.72
      + Math.sin(z * 0.12 - x * 0.041) * 0.56
      + Math.cos(x * 0.043 + z * 0.074) * 0.38
      + hashNoise(x * 0.31, z * 0.27) * 0.2;
  }

  function viewHalfWidth(z) {
    const distance = Math.abs(camera.position.z - z);
    return distance * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * camera.aspect;
  }

  function createGround() {
    const columns = 120;
    const rows = 82;
    const minX = -120;
    const maxX = 120;
    const frontZ = 26;
    const backZ = -132;
    const positions = new Float32Array((columns + 1) * (rows + 1) * 3);
    const colors = new Float32Array((columns + 1) * (rows + 1) * 3);
    const indices = [];
    const low = new THREE.Color(0x07120b);
    const moss = new THREE.Color(0x14271a);
    const ridge = new THREE.Color(0x263a25);

    for (let row = 0; row <= rows; row += 1) {
      const z = frontZ + ((backZ - frontZ) * row) / rows;
      for (let column = 0; column <= columns; column += 1) {
        const x = minX + ((maxX - minX) * column) / columns;
        const y = groundHeight(x, z);
        const index = row * (columns + 1) + column;
        positions[index * 3] = x;
        positions[index * 3 + 1] = y;
        positions[index * 3 + 2] = z;

        const variation = THREE.MathUtils.clamp((y + 2.7) / 3.8, 0, 1) * 0.45
          + (hashNoise(x * 0.12, z * 0.13) + 1) * 0.09;
        const color = low.clone().lerp(moss, THREE.MathUtils.clamp(variation, 0, 0.68));
        if (y > -0.1) color.lerp(ridge, 0.18);
        colors[index * 3] = color.r;
        colors[index * 3 + 1] = color.g;
        colors[index * 3 + 2] = color.b;

        if (column < columns && row < rows) {
          const a = index;
          const b = index + 1;
          const c = index + columns + 1;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    const ground = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 1,
        metalness: 0,
        side: THREE.DoubleSide
      })
    );
    ground.receiveShadow = true;
    scene.add(ground);
  }

  createGround();

  const icosahedron = new THREE.IcosahedronGeometry(1, 0).toNonIndexed();
  const icoPositions = icosahedron.getAttribute("position").array;

  function createBuilder() {
    const positions = [];
    const colors = [];

    function addVertex(point, color, shade) {
      positions.push(point.x, point.y, point.z);
      colors.push(color.r * shade, color.g * shade, color.b * shade);
    }

    function addTriangle(a, b, c, color, shade) {
      addVertex(a, color, shade);
      addVertex(b, color, shade);
      addVertex(c, color, shade);
    }

    function addFrustum(start, end, radiusStart, radiusEnd, hex, segments, randomize) {
      const axis = end.clone().sub(start);
      if (axis.lengthSq() < 0.000001) return;
      axis.normalize();
      const helper = Math.abs(axis.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const u = new THREE.Vector3().crossVectors(axis, helper).normalize();
      const v = new THREE.Vector3().crossVectors(axis, u).normalize();
      const color = new THREE.Color(hex);
      const sides = segments || 6;

      for (let side = 0; side < sides; side += 1) {
        const a0 = (side / sides) * Math.PI * 2;
        const a1 = ((side + 1) / sides) * Math.PI * 2;
        const radial0 = u.clone().multiplyScalar(Math.cos(a0)).addScaledVector(v, Math.sin(a0));
        const radial1 = u.clone().multiplyScalar(Math.cos(a1)).addScaledVector(v, Math.sin(a1));
        const p0 = start.clone().addScaledVector(radial0, radiusStart);
        const p1 = start.clone().addScaledVector(radial1, radiusStart);
        const p2 = end.clone().addScaledVector(radial0, radiusEnd);
        const p3 = end.clone().addScaledVector(radial1, radiusEnd);
        const shade = randomize ? 0.8 + randomize() * 0.34 : 1;
        addTriangle(p0, p2, p1, color, shade);
        addTriangle(p1, p2, p3, color, shade);
      }
    }

    function addEllipsoid(center, scale, hex, rotationY, randomize) {
      const color = new THREE.Color(hex);
      const cosine = Math.cos(rotationY || 0);
      const sine = Math.sin(rotationY || 0);
      for (let i = 0; i < icoPositions.length; i += 9) {
        const points = [];
        for (let vertex = 0; vertex < 3; vertex += 1) {
          const offset = i + vertex * 3;
          const px = icoPositions[offset] * scale.x;
          const py = icoPositions[offset + 1] * scale.y;
          const pz = icoPositions[offset + 2] * scale.z;
          points.push(new THREE.Vector3(
            center.x + px * cosine + pz * sine,
            center.y + py,
            center.z - px * sine + pz * cosine
          ));
        }
        const shade = randomize ? 0.78 + randomize() * 0.38 : 1;
        addTriangle(points[0], points[1], points[2], color, shade);
      }
    }

    function finish() {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      return geometry;
    }

    return { addFrustum, addEllipsoid, finish };
  }

  function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  const foliage = {
    spruce: [0x14281b, 0x1b3322, 0x233d27, 0x304a2c, 0x3a5130],
    pine: [0x182b20, 0x203727, 0x2a422b, 0x365032, 0x465b38],
    birch: [0x263d29, 0x334a30, 0x405336, 0x4c603b, 0x627049],
    bark: [0x796f54, 0x8c927d, 0x67725f, 0x9aa18a],
    barkDark: [0x2a3027, 0x3d4032, 0x535543]
  };

  function buildTreeGeometry(species, variant) {
    const speciesSeed = species === "spruce" ? 1 : species === "pine" ? 2 : 3;
    const seed = seededRandom(841 + speciesSeed * 211 + variant * 47);
    const builder = createBuilder();
    const { addFrustum, addEllipsoid } = builder;
    const baseColor = foliage[species];
    const trunkColor = species === "birch" ? 0x9ba18b : 0x40382a;
    const levels = species === "spruce" ? 10 : species === "pine" ? 6 : 8;
    const trunkPoints = [];

    for (let i = 0; i <= 8; i += 1) {
      const y = i / 8;
      trunkPoints.push(new THREE.Vector3(
        Math.sin(y * 4.2 + variant) * 0.018,
        y,
        Math.cos(y * 3.7 + variant * 0.7) * 0.014
      ));
    }

    for (let i = 0; i < trunkPoints.length - 1; i += 1) {
      const y = i / 8;
      const r0 = species === "birch" ? 0.032 * (1 - y * 0.83) : 0.033 * (1 - y * 0.91);
      const r1 = species === "birch" ? 0.032 * (1 - (y + 0.125) * 0.83) : 0.033 * (1 - (y + 0.125) * 0.91);
      addFrustum(trunkPoints[i], trunkPoints[i + 1], r0, Math.max(0.003, r1), trunkColor, 7, seed);
    }

    if (species === "birch") {
      for (let mark = 0; mark < 26; mark += 1) {
        const y = 0.14 + seed() * 0.78;
        const x = Math.sin(y * 4.2 + variant) * 0.018;
        const z = Math.cos(y * 3.7 + variant * 0.7) * 0.014;
        const angle = seed() * Math.PI * 2;
        addEllipsoid(
          new THREE.Vector3(x + Math.cos(angle) * 0.026, y, z + Math.sin(angle) * 0.026),
          new THREE.Vector3(0.006 + seed() * 0.01, 0.003 + seed() * 0.004, 0.012 + seed() * 0.01),
          foliage.barkDark[Math.floor(seed() * foliage.barkDark.length)],
          angle,
          seed
        );
      }
      for (let root = 0; root < 5; root += 1) {
        const angle = (root / 5) * Math.PI * 2;
        const start = new THREE.Vector3(0, 0.08, 0);
        const end = new THREE.Vector3(Math.cos(angle) * 0.13, 0.015, Math.sin(angle) * 0.13);
        addFrustum(start, end, 0.018, 0.003, 0x706c52, 5, seed);
      }

      for (let level = 0; level < levels; level += 1) {
        const y = 0.32 + (level / levels) * 0.62;
        const branchCount = level < 3 ? 3 : 2;
        for (let branch = 0; branch < branchCount; branch += 1) {
          const angle = (branch / branchCount) * Math.PI * 2 + level * 1.71 + variant * 0.8 + seed() * 0.5;
          const reach = (0.16 + seed() * 0.13) * (1.08 - y * 0.35);
          const start = new THREE.Vector3(Math.sin(y * 4.2 + variant) * 0.018, y, Math.cos(y * 3.7 + variant * 0.7) * 0.014);
          const tip = new THREE.Vector3(Math.cos(angle) * reach, y + 0.1 + seed() * 0.09, Math.sin(angle) * reach);
          const mid = start.clone().lerp(tip, 0.53).add(new THREE.Vector3(0, 0.045, 0));
          addFrustum(start, mid, 0.011 * (1 - y * 0.55), 0.006, foliage.bark[Math.floor(seed() * foliage.bark.length)], 5, seed);
          addFrustum(mid, tip, 0.006, 0.002, foliage.bark[Math.floor(seed() * foliage.bark.length)], 4, seed);
          for (let cluster = 0; cluster < 4; cluster += 1) {
            const t = 0.36 + cluster * 0.17;
            const center = start.clone().lerp(tip, t);
            center.y += 0.025 + seed() * 0.025;
            const leafColor = baseColor[Math.floor(seed() * baseColor.length)];
            for (let leaf = 0; leaf < 5; leaf += 1) {
              const offsetAngle = angle + (leaf / 5) * Math.PI * 2;
              const centerLeaf = center.clone().add(new THREE.Vector3(Math.cos(offsetAngle) * 0.026, (seed() - 0.5) * 0.07, Math.sin(offsetAngle) * 0.026));
              addEllipsoid(
                centerLeaf,
                new THREE.Vector3(0.038 + seed() * 0.022, 0.045 + seed() * 0.035, 0.033 + seed() * 0.02),
                leafColor,
                offsetAngle,
                seed
              );
            }
          }
        }
      }
    } else {
      for (let root = 0; root < 6; root += 1) {
        const angle = (root / 6) * Math.PI * 2;
        const end = new THREE.Vector3(Math.cos(angle) * (0.12 + seed() * 0.035), 0.012, Math.sin(angle) * (0.12 + seed() * 0.035));
        addFrustum(new THREE.Vector3(0, 0.08, 0), end, 0.018, 0.002, 0x3d3829, 5, seed);
      }

      for (let level = 0; level < levels; level += 1) {
        const y = 0.12 + (level / levels) * 0.83;
        const crown = Math.pow(1 - y, species === "spruce" ? 0.72 : 0.48);
        const armCount = species === "spruce" ? 7 : 6;
        const branchLength = (species === "spruce" ? 0.32 : 0.42) * crown * (0.88 + seed() * 0.28);
        for (let arm = 0; arm < armCount; arm += 1) {
          const angle = (arm / armCount) * Math.PI * 2 + level * 0.62 + variant * 0.57 + seed() * 0.25;
          const start = new THREE.Vector3(Math.sin(y * 4.2 + variant) * 0.018, y, Math.cos(y * 3.7 + variant * 0.7) * 0.014);
          const rising = species === "pine" ? 0.035 : -0.012;
          const knee = new THREE.Vector3(Math.cos(angle) * branchLength * 0.57, y + rising + 0.028, Math.sin(angle) * branchLength * 0.57);
          const tip = new THREE.Vector3(Math.cos(angle) * branchLength, y + rising - branchLength * (species === "spruce" ? 0.23 : 0.1), Math.sin(angle) * branchLength);
          const branchColor = species === "spruce" ? 0x403a2c : 0x463c2d;
          addFrustum(start, knee, 0.013 * (1 - y * 0.52), 0.009, branchColor, 5, seed);
          addFrustum(knee, tip, 0.009, 0.002, branchColor, 4, seed);

          const bundleCount = species === "spruce" ? 4 : 5;
          for (let bundle = 0; bundle < bundleCount; bundle += 1) {
            const t = 0.32 + bundle * (0.58 / Math.max(1, bundleCount - 1));
            const anchor = knee.clone().lerp(tip, t);
            const leafColor = baseColor[Math.floor(seed() * baseColor.length)];
            const leafSize = species === "spruce" ? 0.065 : 0.075;
            for (let needle = 0; needle < 4; needle += 1) {
              const offsetAngle = angle + (needle / 4) * Math.PI * 2;
              const leafCenter = anchor.clone().add(new THREE.Vector3(
                Math.cos(offsetAngle) * (0.025 + seed() * 0.018),
                (seed() - 0.5) * 0.06,
                Math.sin(offsetAngle) * (0.025 + seed() * 0.018)
              ));
              addEllipsoid(
                leafCenter,
                new THREE.Vector3(leafSize * (0.85 + seed() * 0.6), leafSize * 0.72, leafSize * (0.65 + seed() * 0.55)),
                leafColor,
                offsetAngle,
                seed
              );
            }
          }
        }
      }
    }

    return builder.finish();
  }

  function makeWindMaterial(species) {
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: species === "birch" ? 0.92 : 1,
      metalness: 0,
      flatShading: true,
      side: THREE.DoubleSide,
      fog: true
    });
    const time = { value: 0 };
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uForestTime = time;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <common>",
        "#include <common>\nuniform float uForestTime;"
      );
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        [
          "#include <begin_vertex>",
          "#ifdef USE_INSTANCING",
          "  float treePhase = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.17;",
          "#else",
          "  float treePhase = 0.0;",
          "#endif",
          "  float crownWind = sin(uForestTime * 0.48 + treePhase + position.y * 5.4);",
          "  transformed.x += crownWind * pow(max(position.y, 0.0), 2.0) * 0.031;"
        ].join("\n")
      );
    };
    material.customProgramCacheKey = () => "night-forest-wind-" + species;
    animatedUniforms.push(time);
    return material;
  }

  const speciesNames = ["spruce", "pine", "birch"];
  const treeMaterials = Object.fromEntries(speciesNames.map((species) => [species, makeWindMaterial(species)]));
  const treeGeometries = speciesNames.map((species, speciesIndex) => [
    buildTreeGeometry(species, 0),
    buildTreeGeometry(species, 1),
    buildTreeGeometry(species, 2)
  ]);

  function createForestTrees() {
    const layers = [
      { z: -112, count: 28, height: [10, 15], tint: 0x85927c },
      { z: -91, count: 34, height: [12, 18], tint: 0x9aa68b },
      { z: -70, count: 38, height: [14, 21], tint: 0xb0b69a },
      { z: -49, count: 38, height: [16, 24], tint: 0xc2c3a0 },
      { z: -29, count: 32, height: [18, 26], tint: 0xd0cdb0 },
      { z: -11, count: 25, height: [19, 29], tint: 0xd4d0b6 },
      { z: 4, count: 15, height: [21, 30], tint: 0xc5c4aa }
    ];
    const records = speciesNames.map(() => [[], [], []]);
    const speciesWeights = ["spruce", "spruce", "pine", "pine", "birch"];

    layers.forEach((layer, layerIndex) => {
      for (let index = 0; index < layer.count; index += 1) {
        const species = speciesWeights[Math.floor(random() * speciesWeights.length)];
        const speciesIndex = speciesNames.indexOf(species);
        const variant = Math.floor(random() * 3);
        const side = random() < 0.5 ? -1 : 1;
        const edgeStart = layerIndex < 2 ? 0.44 : 0.68;
        const screenX = side * (edgeStart + random() * (1.23 - edgeStart));
        const z = layer.z + (random() - 0.5) * (layerIndex < 2 ? 24 : 9);
        const height = layer.height[0] + random() * (layer.height[1] - layer.height[0]);
        const widthFactor = species === "birch" ? 0.72 + random() * 0.22 : 0.86 + random() * 0.2;
        const yaw = random() * Math.PI * 2;
        const tint = new THREE.Color(layer.tint);
        const variation = 0.91 + random() * 0.2;
        tint.multiplyScalar(variation);

        records[speciesIndex][variant].push({ screenX, z, height, widthFactor, yaw, tint });
      }
    });

    records.forEach((speciesVariants, speciesIndex) => {
      speciesVariants.forEach((items, variant) => {
        if (!items.length) return;
        const mesh = new THREE.InstancedMesh(
          treeGeometries[speciesIndex][variant],
          treeMaterials[speciesNames[speciesIndex]],
          items.length
        );
        mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        mesh.frustumCulled = false;
        const dummy = new THREE.Object3D();
        items.forEach((tree, index) => mesh.setColorAt(index, tree.tint));
        const updateLayout = () => {
          items.forEach((tree, index) => {
            const x = tree.screenX * viewHalfWidth(tree.z);
            dummy.position.set(x, groundHeight(x, tree.z), tree.z);
            dummy.rotation.set(0, tree.yaw, 0);
            dummy.scale.set(tree.height * tree.widthFactor, tree.height, tree.height * tree.widthFactor);
            dummy.updateMatrix();
            mesh.setMatrixAt(index, dummy.matrix);
          });
          mesh.instanceMatrix.needsUpdate = true;
        };
        responsiveLayouts.push(updateLayout);
        updateLayout();
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        scene.add(mesh);
      });
    });
  }

  createForestTrees();

  function buildFernGeometry() {
    const builder = createBuilder();
    const { addFrustum, addEllipsoid } = builder;
    const palette = [0x1a3b26, 0x284b2e, 0x365535, 0x50603b];
    const fernRandom = seededRandom(2207);

    for (let frond = 0; frond < 9; frond += 1) {
      const angle = (frond / 9) * Math.PI * 2;
      const reach = 0.32 + fernRandom() * 0.13;
      const start = new THREE.Vector3(0, 0.04, 0);
      const tip = new THREE.Vector3(Math.cos(angle) * reach, 0.52 + fernRandom() * 0.2, Math.sin(angle) * reach);
      addFrustum(start, tip, 0.009, 0.002, 0x426044, 4, fernRandom);
      for (let pair = 1; pair <= 7; pair += 1) {
        const t = pair / 8;
        const stem = start.clone().lerp(tip, t);
        const leafLength = (0.08 + fernRandom() * 0.04) * (1 - t * 0.3);
        for (const side of [-1, 1]) {
          const leafAngle = angle + side * (0.72 + fernRandom() * 0.22);
          const leafTip = stem.clone().add(new THREE.Vector3(
            Math.cos(leafAngle) * leafLength,
            0.018 + fernRandom() * 0.02,
            Math.sin(leafAngle) * leafLength
          ));
          addEllipsoid(
            stem.clone().lerp(leafTip, 0.53),
            new THREE.Vector3(0.018, 0.026, leafLength * 0.58),
            palette[Math.floor(fernRandom() * palette.length)],
            leafAngle,
            fernRandom
          );
        }
      }
    }
    return builder.finish();
  }

  function createUnderstory() {
    const fernGeometry = buildFernGeometry();
    const fernMaterial = makeWindMaterial("fern");
    const fernCount = 104;
    const ferns = new THREE.InstancedMesh(fernGeometry, fernMaterial, fernCount);
    const fernRecords = [];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < fernCount; i += 1) {
      const side = random() < 0.5 ? -1 : 1;
      const screenX = side * (0.56 + random() * 0.48);
      const z = 10 - random() * 84;
      fernRecords.push({
        screenX,
        z,
        scale: 1.1 + random() * 2.5,
        yaw: random() * Math.PI * 2,
        tint: new THREE.Color(0xb5c09b).multiplyScalar(0.84 + random() * 0.32)
      });
    }
    const layoutFerns = () => {
      fernRecords.forEach((fern, index) => {
        const x = fern.screenX * viewHalfWidth(fern.z);
        dummy.position.set(x, groundHeight(x, fern.z) + 0.02, fern.z);
        dummy.rotation.set(0, fern.yaw, 0);
        dummy.scale.set(fern.scale, fern.scale, fern.scale);
        dummy.updateMatrix();
        ferns.setMatrixAt(index, dummy.matrix);
        ferns.setColorAt(index, fern.tint);
      });
      ferns.instanceMatrix.needsUpdate = true;
      if (ferns.instanceColor) ferns.instanceColor.needsUpdate = true;
    };
    responsiveLayouts.push(layoutFerns);
    layoutFerns();
    ferns.frustumCulled = false;
    scene.add(ferns);

    const rockGeometry = new THREE.DodecahedronGeometry(1, 1);
    const rockMaterial = new THREE.MeshStandardMaterial({
      color: 0x26352a,
      roughness: 1,
      flatShading: true
    });
    const rockCount = 72;
    const rocks = new THREE.InstancedMesh(rockGeometry, rockMaterial, rockCount);
    const rockRecords = [];
    for (let i = 0; i < rockCount; i += 1) {
      const side = random() < 0.5 ? -1 : 1;
      rockRecords.push({
        screenX: side * (0.58 + random() * 0.48),
        z: 8 - random() * 94,
        scale: 0.16 + random() * 0.66,
        rotation: new THREE.Euler(random() * 0.4, random() * Math.PI * 2, random() * 0.4),
        tint: new THREE.Color(0xa6b29f).multiplyScalar(0.65 + random() * 0.4),
        stretch: 0.8 + random() * 1.2
      });
    }
    const layoutRocks = () => {
      rockRecords.forEach((rock, index) => {
        const x = rock.screenX * viewHalfWidth(rock.z);
        dummy.position.set(x, groundHeight(x, rock.z) - rock.scale * 0.36, rock.z);
        dummy.rotation.copy(rock.rotation);
        dummy.scale.set(rock.scale * rock.stretch, rock.scale * 0.65, rock.scale);
        dummy.updateMatrix();
        rocks.setMatrixAt(index, dummy.matrix);
        rocks.setColorAt(index, rock.tint);
      });
      rocks.instanceMatrix.needsUpdate = true;
      if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    };
    responsiveLayouts.push(layoutRocks);
    layoutRocks();
    rocks.frustumCulled = false;
    scene.add(rocks);
  }

  createUnderstory();

  function makeMistMaterial(seed) {
    const time = { value: 0 };
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: time,
        uSeed: { value: seed },
        uTint: { value: new THREE.Color(0x8ea991) }
      },
      vertexShader: [
        "varying vec2 vUv;",
        "void main() {",
        "  vUv = uv;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform float uTime;",
        "uniform float uSeed;",
        "uniform vec3 uTint;",
        "varying vec2 vUv;",
        "float hash(vec2 p) {",
        "  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);",
        "}",
        "float noise(vec2 p) {",
        "  vec2 i = floor(p);",
        "  vec2 f = fract(p);",
        "  vec2 u = f * f * (3.0 - 2.0 * f);",
        "  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);",
        "}",
        "float fbm(vec2 p) {",
        "  float value = 0.0;",
        "  float amplitude = 0.5;",
        "  for (int i = 0; i < 4; i++) {",
        "    value += noise(p) * amplitude;",
        "    p *= 2.03;",
        "    amplitude *= 0.5;",
        "  }",
        "  return value;",
        "}",
        "void main() {",
        "  vec2 p = vUv * vec2(8.0, 2.4) + vec2(uTime * 0.012, uSeed);",
        "  float cloud = smoothstep(0.37, 0.76, fbm(p));",
        "  float vertical = smoothstep(0.02, 0.28, vUv.y) * (1.0 - smoothstep(0.72, 0.99, vUv.y));",
        "  float strands = 0.6 + 0.4 * sin(vUv.y * 48.0 + uTime * 0.03 + uSeed);",
        "  float alpha = cloud * vertical * strands * 0.17;",
        "  gl_FragColor = vec4(uTint, alpha);",
        "}"
      ].join("\n")
    });
    mistUniforms.push(time);
    return material;
  }

  const mistLayers = [
    { z: -10, width: 144, height: 18, y: 3.5, seed: 1.7, opacity: 0.12 },
    { z: -28, width: 176, height: 24, y: 5.8, seed: 5.3, opacity: 0.15 },
    { z: -52, width: 210, height: 29, y: 8, seed: 9.1, opacity: 0.17 }
  ];
  mistLayers.forEach((layer) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(layer.width, layer.height),
      makeMistMaterial(layer.seed)
    );
    mesh.position.set(0, layer.y, layer.z);
    mesh.material.uniforms.uTint.value.multiplyScalar(layer.opacity / 0.17);
    mesh.renderOrder = 4;
    scene.add(mesh);
  });

  function createGlowPoints(count, kind) {
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const motion = new Float32Array(count);
    const extent = kind === "stars" ? { x: 126, y: [16, 55], z: [-132, -45] } : { x: 53, y: [0.3, 11], z: [-64, 13] };

    for (let i = 0; i < count; i += 1) {
      const index = i * 3;
      positions[index] = (random() * 2 - 1) * extent.x;
      positions[index + 1] = extent.y[0] + random() * (extent.y[1] - extent.y[0]);
      positions[index + 2] = extent.z[0] + random() * (extent.z[1] - extent.z[0]);
      sizes[i] = kind === "stars" ? 0.55 + random() * 1.3 : 0.72 + random() * 1.45;
      phases[i] = random() * Math.PI * 2;
      speeds[i] = 0.45 + random() * 1.6;
      motion[i] = kind === "fireflies" ? 1 : 0;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
    geometry.setAttribute("aMotion", new THREE.BufferAttribute(motion, 1));

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(kind === "stars" ? 0xc9d9c0 : 0xe7d99c) }
      },
      vertexShader: [
        "uniform float uTime;",
        "attribute float aSize;",
        "attribute float aPhase;",
        "attribute float aSpeed;",
        "attribute float aMotion;",
        "varying float vGlow;",
        "void main() {",
        "  vec3 point = position;",
        "  if (aMotion > 0.5) {",
        "    point.x += sin(uTime * aSpeed + aPhase) * 0.72;",
        "    point.y += cos(uTime * aSpeed * 0.63 + aPhase) * 0.42;",
        "    point.z += sin(uTime * aSpeed * 0.44 + aPhase) * 0.48;",
        "  }",
        "  vec4 viewPosition = modelViewMatrix * vec4(point, 1.0);",
        "  gl_Position = projectionMatrix * viewPosition;",
        "  gl_PointSize = clamp(aSize * " + (kind === "stars" ? "270.0" : "420.0") + " / max(1.0, -viewPosition.z), 1.0, " + (kind === "stars" ? "5.0" : "11.0") + ");",
        "  vGlow = 0.3 + 0.7 * (0.5 + 0.5 * sin(uTime * aSpeed + aPhase));",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 uColor;",
        "varying float vGlow;",
        "void main() {",
        "  float d = length(gl_PointCoord - 0.5);",
        "  float halo = 1.0 - smoothstep(0.03, 0.5, d);",
        "  float core = 1.0 - smoothstep(0.0, 0.16, d);",
        "  float alpha = (halo * 0.25 + core * 0.76) * vGlow;",
        "  gl_FragColor = vec4(uColor, alpha);",
        "}"
      ].join("\n")
    });
    material.uniforms.uTime = { value: 0 };
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = kind === "stars" ? 2 : 7;
    scene.add(points);
    animatedUniforms.push(material.uniforms.uTime);
    return points;
  }

  createGlowPoints(460, "stars");
  createGlowPoints(88, "fireflies");

  function createMeteor() {
    const group = new THREE.Group();
    const trail = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-3.1, 1.75, 0),
        new THREE.Vector3(-1.3, 0.76, 0),
        new THREE.Vector3(0, 0, 0)
      ]),
      new THREE.LineBasicMaterial({
        color: 0xf0e7c7,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending
      })
    );
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 12, 8),
      new THREE.MeshBasicMaterial({
        color: 0xfff4d8,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending
      })
    );
    group.add(trail, head);
    group.userData.trail = trail;
    group.userData.head = head;
    group.visible = false;
    group.renderOrder = 8;
    scene.add(group);
    return group;
  }

  const meteor = createMeteor();

  function scheduleMeteor(now) {
    meteorAt = now + 38000 + random() * 92000;
  }

  function animate(now) {
    frameId = requestAnimationFrame(animate);
    if (document.hidden) return;
    if (!lastFrame) lastFrame = now;
    const delta = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    elapsed += delta;

    animatedUniforms.forEach((uniform) => {
      uniform.value = elapsed;
    });
    mistUniforms.forEach((uniform) => {
      uniform.value = elapsed;
    });

    if (now >= meteorAt && !meteorActive) {
      meteorActive = true;
      meteorStart = now;
      meteor.visible = true;
      meteor.position.set((random() - 0.5) * 94, 38 + random() * 20, -94 - random() * 24);
      meteor.rotation.z = -0.42 - random() * 0.25;
      meteor.scale.setScalar(0.68 + random() * 0.72);
    }

    if (meteorActive) {
      const progress = (now - meteorStart) / 1400;
      if (progress >= 1) {
        meteorActive = false;
        meteor.visible = false;
        meteor.userData.trail.material.opacity = 0;
        meteor.userData.head.material.opacity = 0;
        scheduleMeteor(now);
      } else {
        meteor.position.x += delta * 11.2;
        meteor.position.y -= delta * 6.1;
        const fade = Math.sin(progress * Math.PI);
        meteor.userData.trail.material.opacity = fade * 0.62;
        meteor.userData.head.material.opacity = fade * 0.9;
      }
    }

    renderer.render(scene, camera);
  }

  function resize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    responsiveLayouts.forEach((layout) => layout());
    if (reducedMotion) renderer.render(scene, camera);
  }

  function startAnimation() {
    if (reducedMotion || document.hidden || frameId) return;
    lastFrame = 0;
    frameId = requestAnimationFrame(animate);
  }

  function stopAnimation() {
    if (!frameId) return;
    cancelAnimationFrame(frameId);
    frameId = 0;
  }

  function updateMotionPreference() {
    reducedMotion = reducedMotionQuery.matches;
    if (reducedMotion) {
      stopAnimation();
      renderer.render(scene, camera);
    } else {
      startAnimation();
    }
  }

  window.addEventListener("resize", resize, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopAnimation();
    else startAnimation();
  });
  if (reducedMotionQuery.addEventListener) reducedMotionQuery.addEventListener("change", updateMotionPreference);
  else if (reducedMotionQuery.addListener) reducedMotionQuery.addListener(updateMotionPreference);

  meteorAt = performance.now() + 42000 + random() * 85000;
  resize();
  renderer.render(scene, camera);
  startAnimation();
})();