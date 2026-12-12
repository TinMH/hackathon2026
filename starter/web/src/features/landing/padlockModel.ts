// Hình học ổ khóa 6 lớp kiểu bản vẽ CAD (viền mực, giấy gạch chéo, toon 3 bậc).
// Dùng lớp từ 'three/webgpu' để chạy được cả WebGPU lẫn WebGL2 (fallback).
import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DataTexture,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  NearestFilter,
  Object3D,
  Path,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  Shape,
  Texture,
  TorusGeometry,
  Vector3,
  Float32BufferAttribute,
} from 'three/webgpu';
import type { PartKey } from './data';

// Bảng màu của cảnh 3D, khớp token draft-* trong index.css (three.js cần số hex, không đọc được CSS var).
export const C = {
  ink: 0x1c1b19,
  orange: 0xc95925,
  graphite: 0x2a2825,
  white: 0xffffff,
  ground: 0xd8d1c4, // draft-line: mặt dưới tối dần về màu nét giấy
};
// Màu nền giấy của từng loại vật liệu (sRGB). Vật liệu để màu trắng để không nhân màu hai lần với texture.
const PAPER = { armor: '#F7F3EC', chassis: '#E3DBCC', steel: '#D2C9B8' };

export type Part = { group: Group; anchor: Object3D; base: Vector3; delta: Vector3 };

function chamferRect(w: number, h: number, c: number) {
  const s = new Shape();
  const hw = w / 2;
  const hh = h / 2;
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

function paperTexture(base: string, hatchAlpha: number) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 480; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(28,27,25,0.035)' : 'rgba(255,250,240,0.035)';
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 1);
  }
  ctx.strokeStyle = `rgba(28,27,25,${hatchAlpha})`;
  ctx.lineWidth = 0.8;
  for (let d = -128; d < 256; d += 7) {
    ctx.beginPath();
    ctx.moveTo(d, 0);
    ctx.lineTo(d + 128, 128);
    ctx.stroke();
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/**
 * Gộp các khối con trực tiếp của một nhóm thành 1 mesh cho mỗi vật liệu + 1 LineSegments cho mọi viền.
 * Ổ khóa có ~140 khối nhỏ, mỗi khối thêm 1 lớp viền: gần 300 lệnh vẽ mỗi khung hình làm cuộn trang khựng.
 * Gộp xong còn khoảng 40. Nhóm con (bánh răng) và điểm neo được giữ nguyên để vẫn chuyển động riêng.
 */
function mergeGroup(group: Group, edgeMat: LineBasicMaterial) {
  const byMat = new Map<Material, BufferGeometry[]>();
  const edges: BufferGeometry[] = [];
  for (const child of [...group.children]) {
    if (!(child instanceof Mesh)) continue;
    child.updateMatrix();
    const mat = child.material as Material;
    const geo = (child.geometry as BufferGeometry).index ? (child.geometry as BufferGeometry).toNonIndexed() : (child.geometry as BufferGeometry).clone();
    geo.applyMatrix4(child.matrix);
    byMat.set(mat, [...(byMat.get(mat) ?? []), geo]);
    for (const c of child.children) {
      if (c instanceof LineSegments) edges.push((c.geometry as BufferGeometry).clone().applyMatrix4(child.matrix));
    }
    group.remove(child);
    (child.geometry as BufferGeometry).dispose();
  }
  for (const [mat, geos] of byMat) group.add(new Mesh(concat(geos, ['position', 'normal', 'uv']), mat));
  if (edges.length) group.add(new LineSegments(concat(edges, ['position']), edgeMat));
}

function concat(geos: BufferGeometry[], names: string[]) {
  const out = new BufferGeometry();
  for (const name of names) {
    if (!geos.every((g) => g.getAttribute(name))) continue;
    const size = geos[0].getAttribute(name).itemSize;
    const arr = new Float32Array(geos.reduce((n, g) => n + g.getAttribute(name).count * size, 0));
    let off = 0;
    for (const g of geos) {
      const a = g.getAttribute(name).array as Float32Array;
      arr.set(a, off);
      off += a.length;
    }
    out.setAttribute(name, new Float32BufferAttribute(arr, size));
  }
  geos.forEach((g) => g.dispose());
  return out;
}

export function buildPadlock() {
  const ramp = new DataTexture(new Uint8Array([156, 156, 156, 255, 210, 210, 210, 255, 245, 245, 245, 255]), 3, 1, RGBAFormat);
  ramp.minFilter = NearestFilter;
  ramp.magFilter = NearestFilter;
  ramp.needsUpdate = true;

  const toon = (color: number, map?: Texture) =>
    new MeshToonMaterial({ color, map, gradientMap: ramp, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const mArmor = toon(C.white, paperTexture(PAPER.armor, 0.05));
  const mChassis = toon(C.white, paperTexture(PAPER.chassis, 0.09));
  const mSteel = toon(C.white, paperTexture(PAPER.steel, 0.12));
  const mOrange = toon(C.orange);
  const mGraphite = toon(C.graphite);
  const edgeMat = new LineBasicMaterial({ color: C.ink, transparent: true, opacity: 0.92 });

  // Mỗi khối có viền mực như nét vẽ kỹ thuật.
  const cad = (parent: Object3D, geo: BufferGeometry, mat: Material, angle = 20) => {
    const mesh = new Mesh(geo, mat);
    mesh.add(new LineSegments(new EdgesGeometry(geo, angle), edgeMat));
    parent.add(mesh);
    return mesh;
  };

  const root = new Group();

  // Trục tách lớp (nét đứt cam), hiện dần khi tách.
  const guides = new Group();
  const dashMat = new LineDashedMaterial({ color: C.orange, dashSize: 0.14, gapSize: 0.1, transparent: true, opacity: 0 });
  const axis = (a: Vector3, b: Vector3) => {
    const l = new Line(new BufferGeometry().setFromPoints([a, b]), dashMat);
    l.computeLineDistances();
    guides.add(l);
  };
  axis(new Vector3(0, -1.9, 0), new Vector3(0, 3.8, 0));
  axis(new Vector3(-3.6, -0.35, 0), new Vector3(3.6, -0.35, 0));
  axis(new Vector3(0, -0.35, -2.6), new Vector3(0, -0.35, 3.4));
  root.add(guides);

  // Bóng đổ + vòng ngắm dưới sàn.
  const floor = new Group();
  floor.position.set(0, -1.85, 0);
  const shadow = new Mesh(new CircleGeometry(1.5, 48), new MeshBasicMaterial({ color: C.ink, transparent: true, opacity: 0.05 }));
  shadow.rotation.x = -Math.PI / 2;
  floor.add(shadow);
  // WebGPU không có LineLoop: dùng Line với điểm cuối trùng điểm đầu.
  const ringPts = new Path().absarc(0, 0, 1.82, 0, Math.PI * 2, false).getPoints(64);
  const ring = new Line(
    new BufferGeometry().setFromPoints([...ringPts, ringPts[0]]),
    new LineBasicMaterial({ color: C.ink, transparent: true, opacity: 0.16 }),
  );
  ring.rotation.x = -Math.PI / 2;
  floor.add(ring);
  root.add(floor);

  const anchorAt = (g: Group, x: number, y: number, z: number) => {
    const a = new Object3D();
    a.position.set(x, y, z);
    g.add(a);
    return a;
  };

  // 01 · Móc khóa
  const shackle = new Group();
  const rLeg = 0.84;
  [-rLeg, rLeg].forEach((x, side) => {
    cad(shackle, new CylinderGeometry(0.19, 0.19, 1.28, 8), mSteel, 18).position.set(x, 1.28, 0);
    cad(shackle, new CylinderGeometry(0.32, 0.35, 0.22, 8), mChassis, 18).position.set(x, 0.86, 0);
    cad(shackle, new CylinderGeometry(0.28, 0.28, 0.13, 12), mOrange).position.set(x, 1.03, 0);
    for (let r = 0; r < 3; r++) {
      cad(shackle, new BoxGeometry(0.12, 0.08, 0.24), mGraphite).position.set(x + (side === 0 ? 0.18 : -0.18), 0.72 + r * 0.14, 0);
    }
    cad(shackle, new BoxGeometry(0.46, 0.44, 0.48), mArmor, 18).position.set(x, 1.98, 0);
    const pin = cad(shackle, new CylinderGeometry(0.11, 0.11, 0.56, 12), mGraphite, 22);
    pin.rotation.x = Math.PI / 2;
    pin.position.set(x, 1.98, 0);
    const cap = cad(shackle, new CylinderGeometry(0.06, 0.06, 0.58, 8), mOrange, 22);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(x, 1.98, 0);
  });
  cad(shackle, new BoxGeometry(1.16, 0.36, 0.4), mSteel, 18).position.set(0, 2.34, 0);
  cad(shackle, new BoxGeometry(0.68, 0.12, 0.44), mArmor, 18).position.set(0, 2.54, 0);
  cad(shackle, new BoxGeometry(0.32, 0.14, 0.46), mOrange, 18).position.set(0, 2.55, 0);
  [-1, 1].forEach((dir) => {
    const strut = cad(shackle, new BoxGeometry(0.48, 0.34, 0.38), mChassis, 18);
    strut.position.set(dir * 0.64, 2.18, 0);
    strut.rotation.z = -dir * 0.62;
  });
  const shackleAnchor = anchorAt(shackle, 0.86, 2.32, 0);
  root.add(shackle);

  // 06 · Khung sau + chip CA
  const back = new Group();
  const backGeo = new ExtrudeGeometry(chamferRect(2.68, 2.34, 0.34), { depth: 0.78, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 1 });
  backGeo.center();
  cad(back, backGeo, mChassis, 18).position.set(0, -0.35, -0.36);
  cad(back, new BoxGeometry(2.14, 0.18, 0.86), mSteel, 18).position.set(0, -1.58, -0.18);
  [-0.78, 0.78].forEach((fx) => cad(back, new BoxGeometry(0.42, 0.14, 0.78), mGraphite, 18).position.set(fx, -1.68, -0.18));
  [-rLeg, rLeg].forEach((x) => cad(back, new CylinderGeometry(0.32, 0.34, 0.16, 8), mGraphite).position.set(x, 0.84, 0));
  cad(back, new BoxGeometry(1.66, 1.44, 0.12), mGraphite, 18).position.set(0, -0.35, 0.08);
  cad(back, new BoxGeometry(0.58, 0.58, 0.18), mOrange, 18).position.set(0, -0.35, 0.12);
  [-0.72, 0.72].forEach((rx) => cad(back, new CylinderGeometry(0.06, 0.06, 1.32, 8), mSteel, 22).position.set(rx, -0.35, 0.14));
  for (let i = -2; i <= 2; i++) cad(back, new BoxGeometry(1.94, 0.11, 0.1), mArmor, 18).position.set(0, -0.35 + i * 0.28, -0.84);
  const backAnchor = anchorAt(back, -1.18, 0.52, -0.4);
  root.add(back);

  // 05 · Mặt trước có lỗ khoét
  const front = new Group();
  const frontShape = chamferRect(2.62, 2.28, 0.34);
  const hole = new Path();
  hole.absarc(0, 0, 0.76, 0, Math.PI * 2, true);
  frontShape.holes.push(hole);
  const frontGeo = new ExtrudeGeometry(frontShape, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1 });
  frontGeo.center();
  cad(front, frontGeo, mArmor, 18).position.set(0, -0.35, 0.42);
  [0.64, -1.34].forEach((ty) => cad(front, new BoxGeometry(1.42, 0.14, 0.1), mSteel, 18).position.set(0, ty, 0.56));
  [[-0.98, 0.48], [0.98, 0.48], [-0.98, -1.18], [0.98, -1.18]].forEach(([bx, by]) => {
    cad(front, new BoxGeometry(0.32, 0.32, 0.08), mChassis, 18).position.set(bx, by, 0.56);
    const bolt = cad(front, new CylinderGeometry(0.085, 0.085, 0.12, 6), mGraphite, 22);
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(bx, by, 0.61);
  });
  const frontAnchor = anchorAt(front, -1.18, -1.15, 0.55);
  root.add(front);

  // 02 · Lõi xoay + 3 bánh răng "che dữ liệu"
  const core = new Group();
  core.position.set(0, -0.35, 0.54);
  const outer = cad(core, new CylinderGeometry(0.78, 0.84, 0.24, 16), mArmor);
  outer.rotation.x = Math.PI / 2;
  outer.position.z = 0.08;
  const outerInk = new Mesh(new CylinderGeometry(0.81, 0.87, 0.26, 16), new MeshBasicMaterial({ color: C.ink, side: BackSide }));
  outerInk.rotation.x = Math.PI / 2;
  outerInk.position.z = 0.08;
  core.add(outerInk);
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const knurl = cad(core, new BoxGeometry(0.09, 0.1, 0.2), mSteel);
    knurl.position.set(Math.cos(a) * 0.85, Math.sin(a) * 0.85, 0.08);
    knurl.rotation.z = a;
  }
  const inner = cad(core, new CylinderGeometry(0.56, 0.58, 0.18, 16), mChassis);
  inner.rotation.x = Math.PI / 2;
  inner.position.z = 0.15;
  [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach((ang) => {
    const clamp = cad(core, new BoxGeometry(0.16, 0.3, 0.2), mOrange, 18);
    clamp.position.set(Math.cos(ang) * 0.67, Math.sin(ang) * 0.67, 0.17);
    clamp.rotation.z = ang - Math.PI / 2;
  });
  const khRing = cad(core, new CylinderGeometry(0.28, 0.3, 0.1, 12), mSteel);
  khRing.rotation.x = Math.PI / 2;
  khRing.position.z = 0.24;
  const khCircle = cad(core, new CylinderGeometry(0.12, 0.12, 0.12, 12), mGraphite, 25);
  khCircle.rotation.x = Math.PI / 2;
  khCircle.position.set(0, 0.08, 0.25);
  cad(core, new BoxGeometry(0.11, 0.3, 0.12), mGraphite).position.set(0, -0.09, 0.25);
  const shaft = cad(core, new CylinderGeometry(0.14, 0.14, 1.05, 8), mSteel);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = -0.35;
  const gears: Group[] = [];
  [
    { r: 0.66, teeth: 14, z: -0.22, mat: mOrange },
    { r: 0.54, teeth: 12, z: -0.46, mat: mSteel },
    { r: 0.44, teeth: 10, z: -0.7, mat: mArmor },
  ].forEach((g) => {
    const grp = new Group();
    grp.position.z = g.z;
    cad(grp, new TorusGeometry(g.r, 0.06, 6, 16), g.mat, 22);
    cad(grp, new BoxGeometry(g.r * 1.9, 0.07, 0.07), mChassis);
    cad(grp, new BoxGeometry(0.07, g.r * 1.9, 0.07), mChassis);
    for (let t = 0; t < g.teeth; t++) {
      const a = (t / g.teeth) * Math.PI * 2;
      const tooth = cad(grp, new BoxGeometry(0.085, 0.14, 0.1), mGraphite);
      tooth.position.set(Math.cos(a) * (g.r + 0.075), Math.sin(a) * (g.r + 0.075), 0);
      tooth.rotation.z = a;
    }
    core.add(grp);
    gears.push(grp);
  });
  const coreAnchor = anchorAt(core, 0.68, -0.35, 0.3);
  root.add(core);

  // 03 · Chốt trái: cổng Egress
  const left = new Group();
  cad(left, new BoxGeometry(0.38, 1.52, 0.82), mArmor, 18).position.set(-1.54, -0.35, 0);
  [-0.02, -0.68].forEach((py) => {
    const piston = cad(left, new CylinderGeometry(0.11, 0.11, 0.56, 8), mSteel);
    piston.rotation.z = Math.PI / 2;
    piston.position.set(-1.26, py, 0.02);
    cad(left, new BoxGeometry(0.2, 0.34, 0.42), mOrange, 18).position.set(-1.72, py, 0.02);
  });
  for (let lv = 0; lv < 3; lv++) cad(left, new BoxGeometry(0.14, 0.06, 0.44), mGraphite).position.set(-1.7, -0.26 - lv * 0.11, 0.02);
  const leftAnchor = anchorAt(left, -1.82, -0.25, 0.05);
  root.add(left);

  // 04 · Chốt phải: Hộp khóa
  const right = new Group();
  cad(right, new BoxGeometry(0.38, 1.52, 0.82), mArmor, 18).position.set(1.54, -0.35, 0);
  cad(right, new BoxGeometry(0.22, 0.54, 0.44), mOrange, 18).position.set(1.72, -0.1, 0.02);
  const lever = cad(right, new CylinderGeometry(0.08, 0.08, 0.5, 8), mSteel);
  lever.rotation.z = Math.PI / 2;
  lever.position.set(1.26, -0.35, 0.02);
  cad(right, new BoxGeometry(0.16, 0.42, 0.28), mGraphite, 18).position.set(1.7, -0.72, 0.02);
  const rightAnchor = anchorAt(right, 1.82, -0.25, 0.05);
  root.add(right);

  const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const parts: Record<PartKey, Part> = {
    shackle: { group: shackle, anchor: shackleAnchor, base: v(0, 0, 0), delta: v(0, 1.05, 0) },
    core: { group: core, anchor: coreAnchor, base: v(0, -0.35, 0.54), delta: v(0.16, -0.16, 2.05) },
    leftLatch: { group: left, anchor: leftAnchor, base: v(0, 0, 0), delta: v(-1.38, 0.04, 0.1) },
    rightLatch: { group: right, anchor: rightAnchor, base: v(0, 0, 0), delta: v(1.38, 0.04, 0.1) },
    frontPlate: { group: front, anchor: frontAnchor, base: v(0, 0, 0), delta: v(-0.24, -0.1, 0.78) },
    backChassis: { group: back, anchor: backAnchor, base: v(0, 0, 0), delta: v(0.1, 0.06, -1.1) },
  };

  [shackle, back, front, core, left, right, ...gears].forEach((g) => mergeGroup(g, edgeMat));

  return { root, parts, gears, dashMat };
}
