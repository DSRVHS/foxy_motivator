import * as THREE from "./vendor/three/three.module.js";

(() => {
  "use strict";

  const canvas = document.getElementById("forestCanvas");
  if (!canvas) return;

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = reducedMotionQuery.matches;
  let renderer;
  let frameId = 0;
  let lastFrame = 0;
  let elapsed = 0;
  let meteorAt = 0;
  let meteorStart = 0;
  let meteorActive = false;
  let camera;
  let backdrop;
  let starMaterial;
  let fireflyMaterial;
  let meteor;
  const treeGroups = [];
  const mistLayers = [];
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
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0x06120d, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06120d);
  camera = new THREE.PerspectiveCamera(54, 1, 0.1, 180);
  camera.position.set(0, 4.1, 18);
  camera.lookAt(0, 2.25, -14);
  camera.aspect = Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();

  const backdropMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    depthTest: false,
    depthWrite: false,
    toneMapped: false
  });
  backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), backdropMaterial);
  backdrop.position.set(0, 4.2, -48);
  backdrop.renderOrder = -20;
  scene.add(backdrop);

  const textureLoader = new THREE.TextureLoader();
  textureLoader.load("assets/forest/night-forest.png", (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(12, renderer.capabilities.getMaxAnisotropy());
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    backdropMaterial.map = texture;
    backdropMaterial.needsUpdate = true;
    renderer.render(scene, camera);
  });

  function fitBackdrop() {
    const distance = 64;
    const direction = camera.getWorldDirection(new THREE.Vector3());
    backdrop.position.copy(camera.position).addScaledVector(direction, distance);
    backdrop.quaternion.copy(camera.quaternion);
    const viewHeight = 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const viewWidth = viewHeight * camera.aspect;
    const imageAspect = 16 / 9;
    const height = Math.max(viewHeight, viewWidth / imageAspect);
    backdrop.scale.set(height * imageAspect, height, 1);
  }

  const hazeCanvas = document.createElement("canvas");
  hazeCanvas.width = 512;
  hazeCanvas.height = 192;
  const hazeContext = hazeCanvas.getContext("2d");
  for (let i = 0; i < 16; i += 1) {
    const x = random() * hazeCanvas.width;
    const y = 55 + random() * 100;
    const radius = 70 + random() * 125;
    const haze = hazeContext.createRadialGradient(x, y, 0, x, y, radius);
    haze.addColorStop(0, "rgba(151, 185, 163, .22)");
    haze.addColorStop(0.38, "rgba(108, 147, 128, .12)");
    haze.addColorStop(1, "rgba(67, 104, 87, 0)");
    hazeContext.fillStyle = haze;
    hazeContext.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  const hazeTexture = new THREE.CanvasTexture(hazeCanvas);
  hazeTexture.colorSpace = THREE.SRGBColorSpace;
  for (let i = 0; i < 8; i += 1) {
    const layer = new THREE.Sprite(new THREE.SpriteMaterial({
      map: hazeTexture,
      color: 0xa2baa8,
      transparent: true,
      opacity: 0.28 + random() * 0.16,
      depthWrite: false,
      blending: THREE.NormalBlending
    }));
    layer.position.set((random() - 0.5) * 38, 0.3 + random() * 4.2, -5 - random() * 24);
    layer.scale.set(15 + random() * 15, 3.2 + random() * 3.2, 1);
    layer.userData = { drift: 0.025 + random() * 0.075, phase: random() * Math.PI * 2, startX: layer.position.x };
    layer.renderOrder = 2;
    mistLayers.push(layer);
    scene.add(layer);
  }

  function buildTreeLayer(atlas, species, count) {
    const treeTexture = atlas.clone();
    treeTexture.colorSpace = THREE.SRGBColorSpace;
    treeTexture.wrapS = THREE.ClampToEdgeWrapping;
    treeTexture.wrapT = THREE.ClampToEdgeWrapping;
    treeTexture.repeat.set(1 / 3, 1);
    treeTexture.offset.set(species / 3, 0);
    treeTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    treeTexture.needsUpdate = true;

    const material = new THREE.MeshBasicMaterial({
      map: treeTexture,
      color: 0xe7eddf,
      side: THREE.DoubleSide,
      transparent: true,
      alphaTest: 0.13,
      depthWrite: true,
      toneMapped: false,
      fog: false
    });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, count);
    mesh.frustumCulled = false;
    mesh.renderOrder = species === 2 ? 5 : 4;
    const records = [];
    const dummy = new THREE.Object3D();
    const depthBands = [-27, -20, -13, -6, 1];
    const heightsByBand = [6.8, 8.2, 9.4, 11.2, 13.4];
    const aspectBySpecies = [0.62, 0.82, 0.56];

    for (let i = 0; i < count; i += 1) {
      const band = i % depthBands.length;
      const z = depthBands[band] + random() * 3.2;
      const depth = camera.position.z - z;
      const halfWidth = Math.max(7, depth * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * camera.aspect);
      const x = (random() * 2 - 1) * halfWidth * 1.16;
      const height = heightsByBand[band] * (0.72 + random() * 0.62);
      const width = height * aspectBySpecies[species] * (0.84 + random() * 0.28);
      const y = height * 0.5 - 1.15;
      const sign = random() < 0.5 ? -1 : 1;
      const phase = random() * Math.PI * 2;
      const wind = species === 2 ? 0.018 : 0.012;
      const record = { x, y, z, width: width * sign, height, phase, wind, band };
      records.push(record);
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, Math.sin(phase) * wind);
      dummy.scale.set(record.width, height, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const depthTint = band < 2 ? 0x8c9f91 : band > 3 ? 0xb1bda7 : 0xa2b29f;
      mesh.setColorAt(i, new THREE.Color(depthTint));
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    treeGroups.push({ mesh, records, species });
    scene.add(mesh);
  }

  textureLoader.load("assets/forest/tree-atlas.png", (atlas) => {
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.minFilter = THREE.LinearMipmapLinearFilter;
    atlas.magFilter = THREE.LinearFilter;
    buildTreeLayer(atlas, 0, 44);
    buildTreeLayer(atlas, 1, 36);
    buildTreeLayer(atlas, 2, 28);
    renderer.render(scene, camera);
  });

  function makeGlowingPoints(count, kind) {
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const drift = new Float32Array(count * 3);

    for (let i = 0; i < count; i += 1) {
      const j = i * 3;
      if (kind === "stars") {
        positions[j] = (random() * 2 - 1) * 48;
        positions[j + 1] = 4 + random() * 22;
        positions[j + 2] = -34 - random() * 38;
        sizes[i] = 0.35 + random() * 0.68;
      } else {
        positions[j] = (random() * 2 - 1) * 27;
        positions[j + 1] = 0.45 + random() * 5.4;
        positions[j + 2] = 6 - random() * 32;
        sizes[i] = 0.34 + random() * 0.58;
        drift[j] = 0.16 + random() * 0.5;
        drift[j + 1] = 0.12 + random() * 0.4;
        drift[j + 2] = 0.06 + random() * 0.2;
      }
      phases[i] = random() * Math.PI * 2;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute("aDrift", new THREE.BufferAttribute(drift, 3));

    const flickerRate = kind === "stars" ? 0.62 : 1.28;
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(kind === "stars" ? 0xd5dec7 : 0xf0dda0) }
      },
      vertexShader: `
        uniform float uTime;
        attribute float aSize;
        attribute float aPhase;
        attribute vec3 aDrift;
        varying float vGlow;
        void main() {
          float t = uTime + aPhase;
          vec3 point = position + vec3(
            sin(t * 0.31) * aDrift.x,
            cos(t * 0.47) * aDrift.y,
            sin(t * 0.27) * aDrift.z
          );
          vec4 viewPosition = modelViewMatrix * vec4(point, 1.0);
          gl_Position = projectionMatrix * viewPosition;
          gl_PointSize = clamp(aSize * (310.0 / max(1.0, -viewPosition.z)), 1.0, 13.0);
          vGlow = 0.28 + 0.72 * (0.5 + 0.5 * sin(t * ${flickerRate}));
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vGlow;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          float halo = 1.0 - smoothstep(0.04, 0.5, d);
          float core = 1.0 - smoothstep(0.01, 0.16, d);
          float alpha = (halo * 0.22 + core * 0.74) * vGlow;
          gl_FragColor = vec4(uColor, alpha);
        }
      `
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = kind === "stars" ? 1 : 7;
    scene.add(points);
    return material;
  }

  starMaterial = makeGlowingPoints(360, "stars");
  fireflyMaterial = makeGlowingPoints(66, "fireflies");

  const meteorTrail = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-2.2, 1.28, 0),
      new THREE.Vector3(-0.75, 0.42, 0),
      new THREE.Vector3(0, 0, 0)
    ]),
    new THREE.LineBasicMaterial({ color: 0xf2e5bd, transparent: true, opacity: 0, blending: THREE.AdditiveBlending })
  );
  const meteorHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 10, 7),
    new THREE.MeshBasicMaterial({ color: 0xfff2d2, transparent: true, opacity: 0, blending: THREE.AdditiveBlending })
  );
  meteor = new THREE.Group();
  meteor.add(meteorTrail, meteorHead);
  meteor.visible = false;
  meteor.renderOrder = 6;
  scene.add(meteor);

  function resize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    fitBackdrop();
    if (reducedMotion) renderer.render(scene, camera);
  }

  function scheduleMeteor(now) {
    meteorAt = now + (35000 + random() * 85000);
  }

  function animate(now) {
    if (document.hidden || reducedMotion) return;
    frameId = window.requestAnimationFrame(animate);
    const delta = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0;
    lastFrame = now;
    elapsed += delta;
    starMaterial.uniforms.uTime.value = elapsed;
    fireflyMaterial.uniforms.uTime.value = elapsed;

    mistLayers.forEach((layer) => {
      layer.position.x += layer.userData.drift * delta;
      layer.position.y += Math.sin(elapsed * 0.18 + layer.userData.phase) * 0.0015;
      if (layer.position.x > 32) layer.position.x = -32;
    });

    treeGroups.forEach((group) => {
      const { mesh, records } = group;
      const dummy = new THREE.Object3D();
      records.forEach((tree, i) => {
        dummy.position.set(tree.x, tree.y + Math.sin(elapsed * 0.21 + tree.phase) * 0.025, tree.z);
        dummy.rotation.set(0, 0, Math.sin(elapsed * (0.32 + tree.band * 0.03) + tree.phase) * tree.wind);
        dummy.scale.set(tree.width, tree.height, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    });

    if (!meteorActive && now >= meteorAt) {
      meteorActive = true;
      meteorStart = now;
      meteor.visible = true;
      meteor.position.set((random() - 0.5) * 30, 13 + random() * 6, -29 - random() * 12);
      meteor.rotation.z = -0.5 - random() * 0.28;
      meteor.scale.setScalar(0.7 + random() * 0.7);
    }

    if (meteorActive) {
      const progress = (now - meteorStart) / 1250;
      if (progress >= 1) {
        meteorActive = false;
        meteor.visible = false;
        meteorTrail.material.opacity = 0;
        meteorHead.material.opacity = 0;
        scheduleMeteor(now);
      } else {
        meteor.position.x += delta * 8.7;
        meteor.position.y -= delta * 4.8;
        const fade = Math.sin(progress * Math.PI);
        meteorTrail.material.opacity = fade * 0.72;
        meteorHead.material.opacity = fade * 0.92;
      }
    }

    renderer.render(scene, camera);
  }

  function startAnimation() {
    if (!reducedMotion && !document.hidden && !frameId) {
      lastFrame = 0;
      frameId = window.requestAnimationFrame(animate);
    }
  }

  function syncMotionPreference() {
    reducedMotion = reducedMotionQuery.matches;
    if (reducedMotion) {
      window.cancelAnimationFrame(frameId);
      frameId = 0;
      meteor.visible = false;
      renderer.render(scene, camera);
    } else {
      startAnimation();
    }
  }

  resize();
  scheduleMeteor(performance.now());
  renderer.render(scene, camera);
  startAnimation();

  window.addEventListener("resize", resize, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      window.cancelAnimationFrame(frameId);
      frameId = 0;
    } else {
      startAnimation();
    }
  });
  if (reducedMotionQuery.addEventListener) reducedMotionQuery.addEventListener("change", syncMotionPreference);
  else reducedMotionQuery.addListener(syncMotionPreference);
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    window.cancelAnimationFrame(frameId);
    frameId = 0;
  }, false);
})();
