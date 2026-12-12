import * as THREE from 'three';
import { layers } from './padlock-layers';

export type ProjectedLayer = { x: number; y: number };
export type PadlockScene = {
  setProgress: (progress: number) => void;
  rotate: (yaw: number, pitch: number) => void;
  reset: () => void;
  dispose: () => void;
};

function addCadMesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, edgeColor = 0x1C1B19, thresholdAngle = 20) {
  const mesh = new THREE.Mesh(geometry, material);
  parent.add(mesh);
  const edges = new THREE.EdgesGeometry(geometry, thresholdAngle);
  const line = new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: 0.92 })
  );
  mesh.add(line);
  return mesh;
}

function createChamferRectShape(w: number, h: number, c: number) {
  const s = new THREE.Shape();
  const hw = w / 2, hh = h / 2;
  s.moveTo(-hw + c, -hh);
  s.lineTo(hw - c, -hh);
  s.lineTo(hw, -hh + c);
  s.lineTo(hw, hh - c);
  s.lineTo(hw - c, hh);
  s.lineTo(-hw + c, hh);
  s.lineTo(-hw, hh - c);
  s.lineTo(-hw, -hh + c);
  s.closePath();
  return s;
}

export function mountPadlock(
  host: HTMLDivElement,
  initialProgress: number,
  onRender: (anchors: ProjectedLayer[]) => void,
): PadlockScene {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0, 0);
  renderer.domElement.className = 'block size-full';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  // Matte Industrial Drafting Lighting
  scene.add(new THREE.HemisphereLight(0xFFFCF0, 0xF1E4BC, 1.15));
  const keyLight = new THREE.DirectionalLight(0xFFF9E8, 1.05);
  keyLight.position.set(7, 10, 8);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xDDD4C2, 0.36);
  fillLight.position.set(-8, -1, 5);
  scene.add(fillLight);

  // 3-step Ink-and-Wash Toon Ramp + Diagonal Crosshatch Paper Texture
  const rampData = new Uint8Array([182, 182, 182, 255, 222, 222, 222, 255, 250, 250, 250, 255]);
  const toonGradient = new THREE.DataTexture(rampData, 3, 1, THREE.RGBAFormat);
  toonGradient.minFilter = THREE.NearestFilter;
  toonGradient.magFilter = THREE.NearestFilter;
  toonGradient.needsUpdate = true;

  function makeDraftTexture(baseHex: string, hatchAlpha = 0.08) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 480; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(28,27,25,0.035)' : 'rgba(255,250,240,0.035)';
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 1);
    }
    ctx.strokeStyle = `rgba(28,27,25,${hatchAlpha})`;
    ctx.lineWidth = 0.8;
    for (let d = -128; d < 256; d += 7) {
      ctx.beginPath(); ctx.moveTo(d, 0); ctx.lineTo(d + 128, 128); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return tex;
  }

  const matArmor = new THREE.MeshToonMaterial({ color: 0xFFFFFF, map: makeDraftTexture('#FFFCF0', 0.035), gradientMap: toonGradient, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const matChassis = new THREE.MeshToonMaterial({ color: 0xFFFFFF, map: makeDraftTexture('#FFF2C9', 0.05), gradientMap: toonGradient, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const matSteel = new THREE.MeshToonMaterial({ color: 0xFFFFFF, map: makeDraftTexture('#F7E5AC', 0.07), gradientMap: toonGradient, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const matOrange = new THREE.MeshToonMaterial({ color: 0xC95925, gradientMap: toonGradient, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const matGraphite = new THREE.MeshToonMaterial({ color: 0x262421, gradientMap: toonGradient, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const matInkOutline = new THREE.MeshBasicMaterial({ color: 0x1C1B19, side: THREE.BackSide });

  const lockRoot = new THREE.Group();
  lockRoot.scale.setScalar(1.1);
  scene.add(lockRoot);

  // 3D CAD Dashed Explosion Guide Axes
  const guideGroup = new THREE.Group();
  const dashMat = new THREE.LineDashedMaterial({ color: 0xC95925, dashSize: 0.14, gapSize: 0.1, transparent: true, opacity: 0 });
  function makeAxisLine(a: THREE.Vector3, b: THREE.Vector3) {
    const g = new THREE.BufferGeometry().setFromPoints([a, b]);
    const l = new THREE.Line(g, dashMat);
    l.computeLineDistances();
    guideGroup.add(l);
  }
  makeAxisLine(new THREE.Vector3(0, -1.9, 0), new THREE.Vector3(0, 3.8, 0));
  makeAxisLine(new THREE.Vector3(-3.6, -0.35, 0), new THREE.Vector3(3.6, -0.35, 0));
  makeAxisLine(new THREE.Vector3(0, -0.35, -2.6), new THREE.Vector3(0, -0.35, 3.4));
  lockRoot.add(guideGroup);

  // Grounded Architectural Reticle & Projection Shadow
  const floorGroup = new THREE.Group();
  floorGroup.position.set(0, -1.85, 0);
  const shadowDisk = new THREE.Mesh(
    new THREE.CircleGeometry(1.5, 48),
    new THREE.MeshBasicMaterial({ color: 0x1C1B19, transparent: true, opacity: 0.05 })
  );
  shadowDisk.rotation.x = -Math.PI / 2;
  floorGroup.add(shadowDisk);
  const reticleRing = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(new THREE.Path().absarc(0, 0, 1.82, 0, Math.PI * 2, false).getPoints(64)),
    new THREE.LineBasicMaterial({ color: 0x1C1B19, transparent: true, opacity: 0.16 })
  );
  reticleRing.rotation.x = -Math.PI / 2;
  floorGroup.add(reticleRing);
  lockRoot.add(floorGroup);

  // PART 1: ARTICULATED ARMORED SHACKLE
  const shackleGroup = new THREE.Group();
  const rLeg = 0.84;
  [-rLeg, rLeg].forEach((xPos, sideIdx) => {
    const leg = addCadMesh(shackleGroup, new THREE.CylinderGeometry(0.19, 0.19, 1.28, 8), matSteel, 0x1C1B19, 18);
    leg.position.set(xPos, 1.28, 0);
    const bushing = addCadMesh(shackleGroup, new THREE.CylinderGeometry(0.32, 0.35, 0.22, 8), matChassis, 0x1C1B19, 18);
    bushing.position.set(xPos, 0.86, 0);
    const orangeRing = addCadMesh(shackleGroup, new THREE.CylinderGeometry(0.28, 0.28, 0.13, 12), matOrange, 0x1C1B19, 20);
    orangeRing.position.set(xPos, 1.03, 0);
    for (let r = 0; r < 3; r++) {
      const tooth = addCadMesh(shackleGroup, new THREE.BoxGeometry(0.12, 0.08, 0.24), matGraphite, 0x1C1B19, 20);
      tooth.position.set(xPos + (sideIdx === 0 ? 0.18 : -0.18), 0.72 + r * 0.14, 0);
    }
    const knuckle = addCadMesh(shackleGroup, new THREE.BoxGeometry(0.46, 0.44, 0.48), matArmor, 0x1C1B19, 18);
    knuckle.position.set(xPos, 1.98, 0);
    const pivotPin = addCadMesh(shackleGroup, new THREE.CylinderGeometry(0.11, 0.11, 0.56, 12), matGraphite, 0x1C1B19, 22);
    pivotPin.rotation.x = Math.PI / 2;
    pivotPin.position.set(xPos, 1.98, 0);
    const pinCap = addCadMesh(shackleGroup, new THREE.CylinderGeometry(0.06, 0.06, 0.58, 8), matOrange, 0x1C1B19, 22);
    pinCap.rotation.x = Math.PI / 2;
    pinCap.position.set(xPos, 1.98, 0);
  });
  const bridgeMid = addCadMesh(shackleGroup, new THREE.BoxGeometry(1.16, 0.36, 0.40), matSteel, 0x1C1B19, 18);
  bridgeMid.position.set(0, 2.34, 0);
  const bridgeCap = addCadMesh(shackleGroup, new THREE.BoxGeometry(0.68, 0.12, 0.44), matArmor, 0x1C1B19, 18);
  bridgeCap.position.set(0, 2.54, 0);
  const bridgeAccent = addCadMesh(shackleGroup, new THREE.BoxGeometry(0.32, 0.14, 0.46), matOrange, 0x1C1B19, 18);
  bridgeAccent.position.set(0, 2.55, 0);
  [-1, 1].forEach(dir => {
    const strut = addCadMesh(shackleGroup, new THREE.BoxGeometry(0.48, 0.34, 0.38), matChassis, 0x1C1B19, 18);
    strut.position.set(dir * 0.64, 2.18, 0);
    strut.rotation.z = -dir * 0.62;
  });
  const shackleAnchor = new THREE.Object3D();
  shackleAnchor.position.set(0.86, 2.32, 0);
  shackleGroup.add(shackleAnchor);
  lockRoot.add(shackleGroup);

  // PART 6: REAR ARMORED CHASSIS + TLS CA CORE
  const backChassisGroup = new THREE.Group();
  const bodyShape = createChamferRectShape(2.68, 2.34, 0.34);
  const backGeo = new THREE.ExtrudeGeometry(bodyShape, { depth: 0.78, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 1 });
  backGeo.center();
  const backBody = addCadMesh(backChassisGroup, backGeo, matChassis, 0x1C1B19, 18);
  backBody.position.set(0, -0.35, -0.36);
  const bumper = addCadMesh(backChassisGroup, new THREE.BoxGeometry(2.14, 0.18, 0.86), matSteel, 0x1C1B19, 18);
  bumper.position.set(0, -1.58, -0.18);
  [-0.78, 0.78].forEach(fx => {
    const foot = addCadMesh(backChassisGroup, new THREE.BoxGeometry(0.42, 0.14, 0.78), matGraphite, 0x1C1B19, 18);
    foot.position.set(fx, -1.68, -0.18);
  });
  [-rLeg, rLeg].forEach(xPos => {
    const sock = addCadMesh(backChassisGroup, new THREE.CylinderGeometry(0.32, 0.34, 0.16, 8), matGraphite, 0x1C1B19, 20);
    sock.position.set(xPos, 0.84, 0);
  });
  const caPlate = addCadMesh(backChassisGroup, new THREE.BoxGeometry(1.66, 1.44, 0.12), matGraphite, 0x1C1B19, 18);
  caPlate.position.set(0, -0.35, 0.08);
  const caChip = addCadMesh(backChassisGroup, new THREE.BoxGeometry(0.58, 0.58, 0.18), matOrange, 0x1C1B19, 18);
  caChip.position.set(0, -0.35, 0.12);
  [-0.72, 0.72].forEach(rx => {
    const rod = addCadMesh(backChassisGroup, new THREE.CylinderGeometry(0.06, 0.06, 1.32, 8), matSteel, 0x1C1B19, 22);
    rod.position.set(rx, -0.35, 0.14);
  });
  for (let i = -2; i <= 2; i++) {
    const rib = addCadMesh(backChassisGroup, new THREE.BoxGeometry(1.94, 0.11, 0.10), matArmor, 0x1C1B19, 18);
    rib.position.set(0, -0.35 + i * 0.28, -0.84);
  }
  const backAnchor = new THREE.Object3D();
  backAnchor.position.set(-1.18, 0.52, -0.4);
  backChassisGroup.add(backAnchor);
  lockRoot.add(backChassisGroup);

  // PART 5: FRONT CHAMFERED ARMOR FACEPLATE
  const frontPlateGroup = new THREE.Group();
  const frontShape = createChamferRectShape(2.62, 2.28, 0.34);
  const centerHole = new THREE.Path();
  centerHole.absarc(0, 0, 0.76, 0, Math.PI * 2, true);
  frontShape.holes.push(centerHole);
  const frontGeo = new THREE.ExtrudeGeometry(frontShape, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1 });
  frontGeo.center();
  const frontMesh = addCadMesh(frontPlateGroup, frontGeo, matArmor, 0x1C1B19, 18);
  frontMesh.position.set(0, -0.35, 0.42);
  [0.64, -1.34].forEach(ty => {
    const bar = addCadMesh(frontPlateGroup, new THREE.BoxGeometry(1.42, 0.14, 0.10), matSteel, 0x1C1B19, 18);
    bar.position.set(0, ty, 0.56);
  });
  [[-0.98, 0.48], [0.98, 0.48], [-0.98, -1.18], [0.98, -1.18]].forEach(([bx, by]) => {
    const gusset = addCadMesh(frontPlateGroup, new THREE.BoxGeometry(0.32, 0.32, 0.08), matChassis, 0x1C1B19, 18);
    gusset.position.set(bx, by, 0.56);
    const bolt = addCadMesh(frontPlateGroup, new THREE.CylinderGeometry(0.085, 0.085, 0.12, 6), matGraphite, 0x1C1B19, 22);
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(bx, by, 0.61);
  });
  const frontAnchor = new THREE.Object3D();
  frontAnchor.position.set(-1.18, -1.15, 0.55);
  frontPlateGroup.add(frontAnchor);
  lockRoot.add(frontPlateGroup);

  // PART 2: KNURLED ROTARY TUMBLER CORE + 3 TOOTHED SPUR CIPHER GEARS
  const coreGroup = new THREE.Group();
  coreGroup.position.set(0, -0.35, 0.54);
  const outerRing = addCadMesh(coreGroup, new THREE.CylinderGeometry(0.78, 0.84, 0.24, 16), matArmor, 0x1C1B19, 20);
  outerRing.rotation.x = Math.PI / 2;
  outerRing.position.z = 0.08;
  const outerRingInk = new THREE.Mesh(new THREE.CylinderGeometry(0.81, 0.87, 0.26, 16), matInkOutline);
  outerRingInk.rotation.x = Math.PI / 2;
  outerRingInk.position.z = 0.08;
  coreGroup.add(outerRingInk);
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const knurl = addCadMesh(coreGroup, new THREE.BoxGeometry(0.055, 0.12, 0.16), matSteel, 0x1C1B19, 20);
    knurl.position.set(Math.cos(a) * 0.81, Math.sin(a) * 0.81, 0.10);
    knurl.rotation.z = a;
  }
  const innerDisc = addCadMesh(coreGroup, new THREE.CylinderGeometry(0.56, 0.58, 0.18, 16), matChassis, 0x1C1B19, 20);
  innerDisc.rotation.x = Math.PI / 2;
  innerDisc.position.z = 0.15;
  [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach(ang => {
    const clamp = addCadMesh(coreGroup, new THREE.BoxGeometry(0.16, 0.30, 0.20), matOrange, 0x1C1B19, 18);
    clamp.position.set(Math.cos(ang) * 0.67, Math.sin(ang) * 0.67, 0.17);
    clamp.rotation.z = ang - Math.PI / 2;
  });
  const khRing = addCadMesh(coreGroup, new THREE.CylinderGeometry(0.28, 0.30, 0.10, 12), matSteel, 0x1C1B19, 20);
  khRing.rotation.x = Math.PI / 2;
  khRing.position.z = 0.24;
  const khCircle = addCadMesh(coreGroup, new THREE.CylinderGeometry(0.12, 0.12, 0.12, 12), matGraphite, 0x1C1B19, 25);
  khCircle.rotation.x = Math.PI / 2;
  khCircle.position.set(0, 0.08, 0.25);
  const khSlot = addCadMesh(coreGroup, new THREE.BoxGeometry(0.11, 0.30, 0.12), matGraphite, 0x1C1B19, 20);
  khSlot.position.set(0, -0.09, 0.25);
  const driveShaft = addCadMesh(coreGroup, new THREE.CylinderGeometry(0.14, 0.14, 1.05, 8), matSteel, 0x1C1B19, 20);
  driveShaft.rotation.x = Math.PI / 2;
  driveShaft.position.z = -0.35;

  const cipherRings: THREE.Group[] = [];
  [
    { r: 0.66, teeth: 14, z: -0.22, mat: matOrange },
    { r: 0.54, teeth: 12, z: -0.46, mat: matSteel },
    { r: 0.44, teeth: 10, z: -0.70, mat: matArmor }
  ].forEach((cfg) => {
    const gearGrp = new THREE.Group();
    gearGrp.position.z = cfg.z;
    addCadMesh(gearGrp, new THREE.TorusGeometry(cfg.r, 0.06, 6, 16), cfg.mat, 0x1C1B19, 22);
    gearGrp.add(
      addCadMesh(gearGrp, new THREE.BoxGeometry(cfg.r * 1.9, 0.07, 0.07), matChassis, 0x1C1B19, 20),
      addCadMesh(gearGrp, new THREE.BoxGeometry(0.07, cfg.r * 1.9, 0.07), matChassis, 0x1C1B19, 20)
    );
    for (let t = 0; t < cfg.teeth; t++) {
      const a = (t / cfg.teeth) * Math.PI * 2;
      const tooth = addCadMesh(gearGrp, new THREE.BoxGeometry(0.085, 0.14, 0.10), matGraphite, 0x1C1B19, 20);
      tooth.position.set(Math.cos(a) * (cfg.r + 0.075), Math.sin(a) * (cfg.r + 0.075), 0);
      tooth.rotation.z = a;
    }
    coreGroup.add(gearGrp);
    cipherRings.push(gearGrp);
  });
  const coreAnchor = new THREE.Object3D();
  coreAnchor.position.set(0.68, -0.35, 0.30);
  coreGroup.add(coreAnchor);
  lockRoot.add(coreGroup);

  // PART 3: LEFT HYDRAULIC EGRESS ACTUATOR
  const leftLatchGroup = new THREE.Group();
  const lHousing = addCadMesh(leftLatchGroup, new THREE.BoxGeometry(0.38, 1.52, 0.82), matArmor, 0x1C1B19, 18);
  lHousing.position.set(-1.54, -0.35, 0.0);
  [-0.02, -0.68].forEach(py => {
    const piston = addCadMesh(leftLatchGroup, new THREE.CylinderGeometry(0.11, 0.11, 0.56, 8), matSteel, 0x1C1B19, 20);
    piston.rotation.z = Math.PI / 2;
    piston.position.set(-1.26, py, 0.02);
    const valve = addCadMesh(leftLatchGroup, new THREE.BoxGeometry(0.20, 0.34, 0.42), matOrange, 0x1C1B19, 18);
    valve.position.set(-1.72, py, 0.02);
  });
  for (let lv = 0; lv < 3; lv++) {
    const louver = addCadMesh(leftLatchGroup, new THREE.BoxGeometry(0.14, 0.06, 0.44), matGraphite, 0x1C1B19, 20);
    louver.position.set(-1.70, -0.26 - lv * 0.11, 0.02);
  }
  const leftAnchor = new THREE.Object3D();
  leftAnchor.position.set(-1.82, -0.25, 0.05);
  leftLatchGroup.add(leftAnchor);
  lockRoot.add(leftLatchGroup);

  // PART 4: RIGHT ARMORED OUTBOX MODULE
  const rightLatchGroup = new THREE.Group();
  const rHousing = addCadMesh(rightLatchGroup, new THREE.BoxGeometry(0.38, 1.52, 0.82), matArmor, 0x1C1B19, 18);
  rHousing.position.set(1.54, -0.35, 0.0);
  const rClasp = addCadMesh(rightLatchGroup, new THREE.BoxGeometry(0.22, 0.54, 0.44), matOrange, 0x1C1B19, 18);
  rClasp.position.set(1.72, -0.10, 0.02);
  const rLever = addCadMesh(rightLatchGroup, new THREE.CylinderGeometry(0.08, 0.08, 0.50, 8), matSteel, 0x1C1B19, 20);
  rLever.rotation.z = Math.PI / 2;
  rLever.position.set(1.26, -0.35, 0.02);
  const rSlot = addCadMesh(rightLatchGroup, new THREE.BoxGeometry(0.16, 0.42, 0.28), matGraphite, 0x1C1B19, 18);
  rSlot.position.set(1.70, -0.72, 0.02);
  const rightAnchor = new THREE.Object3D();
  rightAnchor.position.set(1.82, -0.25, 0.05);
  rightLatchGroup.add(rightAnchor);
  lockRoot.add(rightLatchGroup);

  const parts = {
    shackle: { group: shackleGroup, anchor: shackleAnchor, base: new THREE.Vector3(0, 0, 0), delta: new THREE.Vector3(0, 1.28, 0) },
    core: { group: coreGroup, anchor: coreAnchor, base: new THREE.Vector3(0, -0.35, 0.54), delta: new THREE.Vector3(0.16, -0.16, 2.05) },
    leftLatch: { group: leftLatchGroup, anchor: leftAnchor, base: new THREE.Vector3(0, 0, 0), delta: new THREE.Vector3(-1.38, 0.04, 0.10) },
    rightLatch: { group: rightLatchGroup, anchor: rightAnchor, base: new THREE.Vector3(0, 0, 0), delta: new THREE.Vector3(1.38, 0.04, 0.10) },
    frontPlate: { group: frontPlateGroup, anchor: frontAnchor, base: new THREE.Vector3(0, 0, 0), delta: new THREE.Vector3(-0.24, -0.10, 0.96) },
    backChassis: { group: backChassisGroup, anchor: backAnchor, base: new THREE.Vector3(0, 0, 0), delta: new THREE.Vector3(0.10, 0.06, -1.10) }
  };


  const point = new THREE.Vector3();
  let progress = initialProgress;
  let target = initialProgress;
  let yaw = 0;
  let pitch = 0;
  let frame: number | null = null;
  let width = 0;
  let height = 0;

  function draw() {
    frame = null;
    if (!width || !height) return;

    const difference = target - progress;
    progress = reducedMotion.matches || Math.abs(difference) < 0.002
      ? target
      : progress + difference * 0.16;
    const spread = 1 - Math.pow(1 - progress, 2.15);

    const visibleWidth = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
      * camera.position.z * camera.aspect;
    lockRoot.position.x = width >= 600 ? visibleWidth * 0.235 * (1 - spread) : 0;
    lockRoot.rotation.set(0.22 - spread * 0.05 + pitch, -0.46 + spread * 1.18 + yaw, 0);
    for (const part of Object.values(parts)) {
      part.group.position.copy(part.base).addScaledVector(part.delta, spread);
    }
    cipherRings.forEach((ring, index) => {
      ring.rotation.z = spread * (index % 2 === 0 ? 0.7 : -0.8);
      ring.position.z = -0.22 - index * (0.24 + spread * 0.26);
    });
    dashMat.opacity = Math.min(0.64, spread);
    renderer.render(scene, camera);
    onRender(layers.map(({ part }) => {
      parts[part].anchor.getWorldPosition(point).project(camera);
      return { x: (point.x * 0.5 + 0.5) * 100, y: (0.5 - point.y * 0.5) * 100 };
    }));

    if (progress !== target) scheduleDraw();
  }

  function scheduleDraw() {
    if (frame === null) frame = requestAnimationFrame(draw);
  }

  const resize = new ResizeObserver(() => {
    const nextWidth = host.clientWidth;
    const nextHeight = host.clientHeight;
    if (!nextWidth || !nextHeight || (nextWidth === width && nextHeight === height)) return;
    width = nextWidth;
    height = nextHeight;
    camera.aspect = width / height;
    camera.position.set(0, 0.9, Math.max(13.5, 12.2 / camera.aspect));
    camera.lookAt(0, 0.63, 0);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    scheduleDraw();
  });
  resize.observe(host);

  return {
    setProgress(value) {
      target = value;
      scheduleDraw();
    },
    rotate(deltaYaw, deltaPitch) {
      yaw = (yaw + deltaYaw) % (2 * Math.PI);
      pitch = THREE.MathUtils.clamp(pitch + deltaPitch, -0.65, 0.65);
      scheduleDraw();
    },
    reset() {
      yaw = 0;
      pitch = 0;
      scheduleDraw();
    },
    dispose() {
      resize.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          geometries.add(object.geometry);
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
            materials.add(material);
          }
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => {
        if (material instanceof THREE.MeshToonMaterial) material.map?.dispose();
        material.dispose();
      });
      toonGradient.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
