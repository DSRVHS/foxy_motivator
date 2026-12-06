import * as THREE from "./vendor/three/three.module.js";

(() => {
  "use strict";

  const canvas = document.getElementById("forestCanvas");
  if (!canvas) return;

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const mobileQuery = window.matchMedia("(max-width: 760px), (pointer: coarse)");
  let reducedMotion = reducedMotionQuery.matches;
  let renderer;
  let frameId = 0;
  let lastFrame = 0;
  let elapsed = 0;
  let meteorAt = 0;
  let meteorStart = 0;
  let meteorActive = false;
  let scene;
  let camera;
  let starMaterial;
  let fireflyMaterial;
  let meteor;
  const random = Math.random;

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: false,
      antialias: false,
      powerPreference: "low-power",
      stencil: false,
      depth: true
    });
  } catch (error) {
    canvas.classList.add("forest-fallback");
    return;
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x07130d, 1);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07130d);
  scene.fog = new THREE.FogExp2(0x08150f, 0.011);
  camera = new THREE.PerspectiveCamera(54, 1, 0.1, 150);
  camera.position.set(0, 4.1, 18);
  camera.lookAt(0, 2.25, -14);
  camera.aspect = Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();

  scene.add(new THREE.HemisphereLight(0xb7c7ae, 0x09150d, 0.42));
  const moonlight = new THREE.DirectionalLight(0xb8c9b8, 0.42);
  moonlight.position.set(-11, 16, -12);
  scene.add(moonlight);
  const lowGreenGlow = new THREE.PointLight(0x34543a, 0.48, 34, 2);
  lowGreenGlow.position.set(3, 5, -12);
  scene.add(lowGreenGlow);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(360, 240),
    new THREE.MeshStandardMaterial({ color: 0x09180f, roughness: 1, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.25, -68);
  ground.receiveShadow = false;
  scene.add(ground);

  const isMobile = mobileQuery.matches;
  const pineCount = isMobile ? 56 : 92;
  const birchCount = isMobile ? 10 : 18;
  const pineLayers = [2.7, -3.2, -10.3, -18.4];
  const layerScale = [1, 0.9, 0.76, 0.63];
  const pineTrees = [];
  const birchTrees = [];

  function placeTree(isBirch) {
    const layer = Math.floor(random() * pineLayers.length);
    const z = pineLayers[layer] + (random() - 0.5) * 3.6;
    const distance = camera.position.z - z;
    const halfWidth = Math.max(8, distance * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * camera.aspect);
    const x = (random() * 2 - 1) * halfWidth * 1.1;
    const height = (isBirch ? 4.3 + random() * 3.2 : 4.0 + random() * 5.2) * layerScale[layer];
    return { x, z, height, layer, lean: (random() - 0.5) * 0.08, seed: random() };
  }

  for (let i = 0; i < pineCount; i += 1) pineTrees.push(placeTree(false));
  for (let i = 0; i < birchCount; i += 1) birchTrees.push(placeTree(true));

  const pineTrunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.15, 0.22, 1, 6),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }),
    pineCount
  );
  const pineTierMeshes = [0, 1, 2].map(() => new THREE.InstancedMesh(
    new THREE.ConeGeometry(1, 1, 6, 1),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }),
    pineCount
  ));
  const dummy = new THREE.Object3D();
  const pineColors = [0x183628, 0x1e3c2b, 0x27442f, 0x123124, 0x304a34];
  const tierWidths = [0.47, 0.35, 0.25];
  const tierHeights = [0.62, 0.58, 0.46];
  const tierY = [0.32, 0.55, 0.77];

  pineTrees.forEach((tree, i) => {
    const h = tree.height;
    dummy.position.set(tree.x, h * 0.21, tree.z);
    dummy.rotation.set(0, tree.seed * Math.PI * 2, tree.lean);
    dummy.scale.set(h * 0.22, h * 0.42, h * 0.22);
    dummy.updateMatrix();
    pineTrunk.setMatrixAt(i, dummy.matrix);
    pineTrunk.setColorAt(i, new THREE.Color(pineColors[Math.floor(random() * pineColors.length)]));

    pineTierMeshes.forEach((mesh, tier) => {
      dummy.position.set(tree.x, h * tierY[tier], tree.z);
      dummy.rotation.set(0, tree.seed * Math.PI * 2 + tier * 0.18, tree.lean * (tier + 1));
      dummy.scale.set(h * tierWidths[tier], h * tierHeights[tier], h * tierWidths[tier]);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const palette = [0x244634, 0x2d5038, 0x1c3c2d, 0x36563b];
      mesh.setColorAt(i, new THREE.Color(palette[Math.floor(random() * palette.length)]));
    });
  });

  pineTrunk.instanceMatrix.needsUpdate = true;
  if (pineTrunk.instanceColor) pineTrunk.instanceColor.needsUpdate = true;
  pineTierMeshes.forEach((mesh) => {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  });
  pineTrunk.frustumCulled = false;
  scene.add(pineTrunk);

  const birchTrunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.12, 0.17, 1, 6),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }),
    birchCount
  );
  const birchBands = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.125, 0.145, 1, 6),
    new THREE.MeshStandardMaterial({ color: 0x26352c, roughness: 1, flatShading: true }),
    birchCount * 2
  );
  const birchBranches = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.035, 0.065, 1, 5),
    new THREE.MeshStandardMaterial({ color: 0x334a36, roughness: 1, flatShading: true }),
    birchCount * 3
  );
  const barkPalette = [0x6a7c68, 0x73826d, 0x586f5c, 0x7d8870];
  const up = new THREE.Vector3(0, 1, 0);
  let bandIndex = 0;
  let branchIndex = 0;

  birchTrees.forEach((tree, i) => {
    const h = tree.height;
    dummy.position.set(tree.x, h * 0.5, tree.z);
    dummy.rotation.set(0, tree.seed * 5, tree.lean * 0.3);
    dummy.scale.set(h * 0.105, h, h * 0.105);
    dummy.updateMatrix();
    birchTrunk.setMatrixAt(i, dummy.matrix);
    birchTrunk.setColorAt(i, new THREE.Color(barkPalette[Math.floor(random() * barkPalette.length)]));

    [0.34, 0.72].forEach((ratio) => {
      dummy.position.set(tree.x, h * ratio, tree.z);
      dummy.rotation.set(0, tree.seed * 5, 0);
      dummy.scale.set(h * 0.1, Math.max(0.09, h * 0.023), h * 0.1);
      dummy.updateMatrix();
      birchBands.setMatrixAt(bandIndex, dummy.matrix);
      bandIndex += 1;
    });

    for (let branch = 0; branch < 3; branch += 1) {
      const side = branch % 2 === 0 ? -1 : 1;
      const direction = new THREE.Vector3(side * (0.48 + random() * 0.18), 0.34 + random() * 0.12, (random() - 0.5) * 0.18).normalize();
      const length = h * (0.24 + random() * 0.12);
      dummy.position.set(tree.x + direction.x * h * 0.12, h * (0.61 + branch * 0.09), tree.z);
      dummy.quaternion.setFromUnitVectors(up, direction);
      dummy.scale.set(1, length, 1);
      dummy.updateMatrix();
      birchBranches.setMatrixAt(branchIndex, dummy.matrix);
      branchIndex += 1;
    }
  });

  [birchTrunk, birchBands, birchBranches].forEach((mesh) => {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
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
        positions[j + 2] = -32 - random() * 23;
        sizes[i] = 0.36 + random() * 0.55;
      } else {
        positions[j] = (random() * 2 - 1) * 24;
        positions[j + 1] = 0.8 + random() * 4.8;
        positions[j + 2] = 2 - random() * 21;
        sizes[i] = 0.28 + random() * 0.54;
        drift[j] = 0.14 + random() * 0.45;
        drift[j + 1] = 0.1 + random() * 0.34;
        drift[j + 2] = 0.06 + random() * 0.18;
      }
      phases[i] = random() * Math.PI * 2;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute("aDrift", new THREE.BufferAttribute(drift, 3));

    const flickerRate = kind === "stars" ? 0.75 : 1.45;
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(kind === "stars" ? 0xcad4b6 : 0xe7d887) }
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
            sin(t * 0.42) * aDrift.x,
            cos(t * 0.61) * aDrift.y,
            sin(t * 0.33) * aDrift.z
          );
          vec4 viewPosition = modelViewMatrix * vec4(point, 1.0);
          gl_Position = projectionMatrix * viewPosition;
          gl_PointSize = clamp(aSize * (260.0 / max(1.0, -viewPosition.z)), 1.0, 10.0);
          vGlow = 0.38 + 0.62 * (0.5 + 0.5 * sin(t * ${flickerRate}));
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vGlow;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          float halo = 1.0 - smoothstep(0.06, 0.5, d);
          float core = 1.0 - smoothstep(0.01, 0.16, d);
          float alpha = (halo * 0.18 + core * 0.68) * vGlow;
          gl_FragColor = vec4(uColor, alpha);
        }
      `
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = kind === "stars" ? 1 : 4;
    scene.add(points);
    return material;
  }

  starMaterial = makeGlowingPoints(isMobile ? 90 : 150, "stars");
  fireflyMaterial = makeGlowingPoints(isMobile ? 18 : 30, "fireflies");

  const meteorTrail = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-1.9, 1.12, 0),
      new THREE.Vector3(-0.74, 0.43, 0),
      new THREE.Vector3(0, 0, 0)
    ]),
    new THREE.LineBasicMaterial({ color: 0xe4ddbb, transparent: true, opacity: 0, blending: THREE.AdditiveBlending })
  );
  const meteorHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 7, 5),
    new THREE.MeshBasicMaterial({ color: 0xfff0c7, transparent: true, opacity: 0, blending: THREE.AdditiveBlending })
  );
  meteor = new THREE.Group();
  meteor.add(meteorTrail, meteorHead);
  meteor.visible = false;
  scene.add(meteor);

  function resize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const pixelCap = mobileQuery.matches ? 1.2 : 1.55;
    const pixelBudgetScale = Math.sqrt(2800000 / Math.max(1, width * height));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelCap, pixelBudgetScale));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (reducedMotion) renderer.render(scene, camera);
  }

  function scheduleMeteor(now) {
    meteorAt = now + (28000 + random() * 92000);
  }

  function animate(now) {
    if (document.hidden || reducedMotion) return;
    frameId = window.requestAnimationFrame(animate);
    const delta = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0;
    lastFrame = now;
    elapsed += delta;
    starMaterial.uniforms.uTime.value = elapsed;
    fireflyMaterial.uniforms.uTime.value = elapsed;

    if (!meteorActive && now >= meteorAt) {
      meteorActive = true;
      meteorStart = now;
      meteor.visible = true;
      meteor.position.set((random() - 0.5) * 25, 13 + random() * 6, -28 - random() * 9);
      meteor.rotation.z = -0.5 - random() * 0.28;
      meteor.scale.setScalar(0.62 + random() * 0.58);
    }

    if (meteorActive) {
      const progress = (now - meteorStart) / 1150;
      if (progress >= 1) {
        meteorActive = false;
        meteor.visible = false;
        meteorTrail.material.opacity = 0;
        meteorHead.material.opacity = 0;
        scheduleMeteor(now);
      } else {
        meteor.position.x += delta * 8.2;
        meteor.position.y -= delta * 4.5;
        const fade = Math.sin(progress * Math.PI);
        meteorTrail.material.opacity = fade * 0.58;
        meteorHead.material.opacity = fade * 0.8;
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
