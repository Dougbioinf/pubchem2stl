import * as THREE from 'three';
import { analyzeMeshIntegrity } from './meshValidator';
import type {
  MeshIntegrityReport,
  MoleculeAtom,
  MoleculeBond,
  MoleculeRecord,
  MoleculeSettings,
} from '../types/molecule';
import type { SurfaceWorkerInput, SurfaceWorkerOutput } from '../workers/surfaceWorker';

// Bondi / Mantina van der Waals radii (Å) for Space-Filling CPK
const CPK_VDW_RADII: Record<string, number> = {
  H: 1.2,
  C: 1.7,
  N: 1.55,
  O: 1.52,
  F: 1.47,
  P: 1.8,
  S: 1.8,
  CL: 1.75,
  BR: 1.85,
  I: 1.98,
  B: 1.92,
  SI: 2.1,
};

// Compact molecular envelope radii (Å) for smooth Superfície Contínua
const LIGAND_VDW: Record<string, number> = {
  C: 1.55,
  N: 1.45,
  O: 1.42,
  S: 1.7,
  P: 1.7,
  F: 1.38,
  CL: 1.65,
  BR: 1.78,
  I: 1.9,
  H: 1.05,
};

const BALL_REL_SCALE: Record<string, number> = {
  C: 1.0,
  N: 0.96,
  O: 0.94,
  S: 1.18,
  P: 1.18,
  F: 0.9,
  CL: 1.15,
  BR: 1.24,
  I: 1.32,
  H: 0.65,
};

const CPK_COLORS: Record<string, [number, number, number]> = {
  C: [0.22, 0.27, 0.34], // Carbono grafite escuro
  N: [0.15, 0.39, 0.92], // Nitrogênio azul
  O: [0.86, 0.15, 0.15], // Oxigênio vermelho
  S: [0.92, 0.7, 0.03], // Enxofre amarelo
  P: [0.92, 0.35, 0.05], // Fósforo laranja
  F: [0.13, 0.77, 0.37], // Flúor verde
  CL: [0.09, 0.64, 0.29], // Cloro verde
  BR: [0.6, 0.11, 0.11], // Bromo marrom
  I: [0.49, 0.13, 0.68], // Iodo violeta
  H: [0.88, 0.91, 0.94], // Hidrogênio claro
};

export interface MoleculeBuildResult {
  geometry: THREE.BufferGeometry;
  originalGeometryA: THREE.BufferGeometry;
  integrity: MeshIntegrityReport;
  scaleFactorMmPerA: number;
}

let activeMoleculeWorker: Worker | null = null;

export function cancelActiveMoleculeBuild(): void {
  if (activeMoleculeWorker) {
    activeMoleculeWorker.terminate();
    activeMoleculeWorker = null;
  }
}

function selectAtomsAndBonds(
  molecule: MoleculeRecord,
  includeHydrogens: boolean,
  keepLargestOnly: boolean
): {
  atoms: MoleculeAtom[];
  bonds: MoleculeBond[];
  physicalComponents: number;
} {
  const heavyCount = molecule.atoms.filter((a) => a.element !== 'H').length;
  const keepAllH = includeHydrogens || heavyCount < 2;

  const keptAtoms = molecule.atoms.filter((a) => keepAllH || a.element !== 'H');
  const oldToNew = new Map<number, number>();
  const remappedAtoms: MoleculeAtom[] = keptAtoms.map((a, idx) => {
    oldToNew.set(a.index, idx);
    return { ...a, index: idx };
  });

  const remappedBonds: MoleculeBond[] = [];
  for (const b of molecule.bonds) {
    const n1 = oldToNew.get(b.atom1);
    const n2 = oldToNew.get(b.atom2);
    if (n1 !== undefined && n2 !== undefined && n1 !== n2) {
      remappedBonds.push({ atom1: n1, atom2: n2, order: b.order });
    }
  }

  // Compute connected components of the covalent molecular graph
  const adj: number[][] = Array.from({ length: remappedAtoms.length }, () => []);
  for (const b of remappedBonds) {
    adj[b.atom1].push(b.atom2);
    adj[b.atom2].push(b.atom1);
  }

  const visited = new Uint8Array(remappedAtoms.length);
  const components: number[][] = [];
  for (let i = 0; i < remappedAtoms.length; i++) {
    if (visited[i]) continue;
    const comp: number[] = [];
    const queue = [i];
    visited[i] = 1;
    while (queue.length > 0) {
      const curr = queue.pop()!;
      comp.push(curr);
      for (const nb of adj[curr]) {
        if (!visited[nb]) {
          visited[nb] = 1;
          queue.push(nb);
        }
      }
    }
    components.push(comp);
  }

  components.sort((a, b) => b.length - a.length);

  if (!keepLargestOnly || components.length <= 1) {
    return {
      atoms: remappedAtoms,
      bonds: remappedBonds,
      physicalComponents: Math.max(1, components.length),
    };
  }

  const largestSet = new Set(components[0]);
  const finalMap = new Map<number, number>();
  const finalAtoms: MoleculeAtom[] = [];
  for (const idx of components[0]) {
    finalMap.set(idx, finalAtoms.length);
    finalAtoms.push({ ...remappedAtoms[idx], index: finalAtoms.length });
  }
  const finalBonds: MoleculeBond[] = [];
  for (const b of remappedBonds) {
    if (largestSet.has(b.atom1) && largestSet.has(b.atom2)) {
      finalBonds.push({
        atom1: finalMap.get(b.atom1)!,
        atom2: finalMap.get(b.atom2)!,
        order: b.order,
      });
    }
  }

  return {
    atoms: finalAtoms,
    bonds: finalBonds,
    physicalComponents: 1,
  };
}

interface IndexedSphereTemplate {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
}

// Precompute welded indexed icosahedron sphere templates (0 poles, 0 seams, 100% watertight)
function createIndexedUnitSphere(detail: number): IndexedSphereTemplate {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  const pos = ico.getAttribute('position') as THREE.BufferAttribute;
  const rawCount = pos.count;

  const weldMap = new Map<string, number>();
  const uniquePositions: number[] = [];
  const uniqueNormals: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < rawCount; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;

    const key = `${Math.round(nx * 1e5)},${Math.round(ny * 1e5)},${Math.round(nz * 1e5)}`;
    let wid = weldMap.get(key);
    if (wid === undefined) {
      wid = uniquePositions.length / 3;
      weldMap.set(key, wid);
      uniquePositions.push(nx, ny, nz);
      uniqueNormals.push(nx, ny, nz);
    }
    indices.push(wid);
  }

  ico.dispose();

  return {
    positions: new Float32Array(uniquePositions),
    normals: new Float32Array(uniqueNormals),
    indices: new Uint32Array(indices),
    vertexCount: uniquePositions.length / 3,
  };
}

const UNIT_SPHERE_D2 = createIndexedUnitSphere(2); // 162 verts, 320 tris
const UNIT_SPHERE_D3 = createIndexedUnitSphere(3); // 642 verts, 1280 tris

function appendIndexedSphere(
  template: IndexedSphereTemplate,
  px: number,
  py: number,
  pz: number,
  radius: number,
  col: [number, number, number],
  posOut: number[],
  normOut: number[],
  colOut: number[],
  idxOut: number[]
): void {
  const { positions, normals, indices, vertexCount } = template;
  const baseIdx = posOut.length / 3;
  for (let i = 0; i < vertexCount; i++) {
    posOut.push(
      px + positions[i * 3] * radius,
      py + positions[i * 3 + 1] * radius,
      pz + positions[i * 3 + 2] * radius
    );
    normOut.push(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]);
    colOut.push(col[0], col[1], col[2]);
  }
  for (let i = 0; i < indices.length; i++) {
    idxOut.push(baseIdx + indices[i]);
  }
}

function appendClosedTwoToneCylinder(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  radius: number,
  c1: [number, number, number],
  c2: [number, number, number],
  segs: number,
  posOut: number[],
  normOut: number[],
  colOut: number[],
  idxOut: number[]
): void {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  if (len < 1e-4) return;

  const n = dir.divideScalar(len);
  const ref = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(ref, n).normalize();
  const v = new THREE.Vector3().crossVectors(n, u).normalize(); // right-handed: u x v = n

  const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);

  const addVertex = (
    vx: number,
    vy: number,
    vz: number,
    nx: number,
    ny: number,
    nz: number,
    col: [number, number, number]
  ): number => {
    const id = posOut.length / 3;
    posOut.push(vx, vy, vz);
    normOut.push(nx, ny, nz);
    colOut.push(col[0], col[1], col[2]);
    return id;
  };

  // Bottom cap center (-n) & Top cap center (+n)
  const botCenter = addVertex(p1.x, p1.y, p1.z, -n.x, -n.y, -n.z, c1);
  const topCenter = addVertex(p2.x, p2.y, p2.z, n.x, n.y, n.z, c2);

  const botCapRing: number[] = [];
  const topCapRing: number[] = [];
  const ring1: number[] = [];
  const ringMidA: number[] = [];
  const ringMidB: number[] = [];
  const ring2: number[] = [];

  for (let k = 0; k < segs; k++) {
    const theta = (2 * Math.PI * k) / segs;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);

    const rx = u.x * cos + v.x * sin;
    const ry = u.y * cos + v.y * sin;
    const rz = u.z * cos + v.z * sin;

    const dx = rx * radius;
    const dy = ry * radius;
    const dz = rz * radius;

    botCapRing.push(addVertex(p1.x + dx, p1.y + dy, p1.z + dz, -n.x, -n.y, -n.z, c1));
    topCapRing.push(addVertex(p2.x + dx, p2.y + dy, p2.z + dz, n.x, n.y, n.z, c2));

    ring1.push(addVertex(p1.x + dx, p1.y + dy, p1.z + dz, rx, ry, rz, c1));
    ringMidA.push(addVertex(mid.x + dx, mid.y + dy, mid.z + dz, rx, ry, rz, c1));
    ringMidB.push(addVertex(mid.x + dx, mid.y + dy, mid.z + dz, rx, ry, rz, c2));
    ring2.push(addVertex(p2.x + dx, p2.y + dy, p2.z + dz, rx, ry, rz, c2));
  }

  for (let k = 0; k < segs; k++) {
    const nextK = (k + 1) % segs;

    // Bottom cap (outward -n)
    idxOut.push(botCenter, botCapRing[nextK], botCapRing[k]);

    // Lower half barrel (c1)
    idxOut.push(ring1[k], ring1[nextK], ringMidA[nextK]);
    idxOut.push(ring1[k], ringMidA[nextK], ringMidA[k]);

    // Upper half barrel (c2)
    idxOut.push(ringMidB[k], ringMidB[nextK], ring2[nextK]);
    idxOut.push(ringMidB[k], ring2[nextK], ring2[k]);

    // Top cap (outward +n)
    idxOut.push(topCenter, topCapRing[k], topCapRing[nextK]);
  }
}

function getAtomColor(
  element: string,
  colorMode: 'cpk' | 'solid',
  solidRgb: [number, number, number]
): [number, number, number] {
  return colorMode === 'cpk'
    ? CPK_COLORS[element] ?? [0.45, 0.52, 0.6]
    : solidRgb;
}

function computeCenterBoundsA(atoms: MoleculeAtom[]) {
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (const a of atoms) {
    if (a.x < minX) minX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.z < minZ) minZ = a.z;
    if (a.x > maxX) maxX = a.x;
    if (a.y > maxY) maxY = a.y;
    if (a.z > maxZ) maxZ = a.z;
  }
  return {
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5,
    cz: (minZ + maxZ) * 0.5,
    spanA: Math.max(maxX - minX, maxY - minY, maxZ - minZ),
  };
}

function finalizeAnalyticGeometry(
  posOut: number[],
  normOut: number[],
  colOut: number[],
  idxOut: number[],
  scaleFactorMmPerA: number,
  options: {
    mode: MoleculeSettings['representationMode'];
    settings: MoleculeSettings;
    physicalComponents: number;
    minFeatureMmOverride?: number;
  }
): MoleculeBuildResult {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(posOut, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normOut, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colOut, 3));
  geometry.setIndex(idxOut);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const originalGeometryA = geometry.clone();
  const invScale = 1 / scaleFactorMmPerA;
  originalGeometryA.scale(invScale, invScale, invScale);
  originalGeometryA.computeBoundingBox();
  originalGeometryA.computeBoundingSphere();

  const integrity = analyzeMeshIntegrity(geometry, {
    mode: options.mode,
    settings: options.settings,
    scaleFactorMmPerA,
    physicalComponentsOverride: options.physicalComponents,
    minFeatureMmOverride: options.minFeatureMmOverride,
  });

  return {
    geometry,
    originalGeometryA,
    integrity,
    scaleFactorMmPerA,
  };
}

function buildBallAndStickGeometry(
  molecule: MoleculeRecord,
  settings: MoleculeSettings
): MoleculeBuildResult {
  const { atoms, bonds, physicalComponents } = selectAtomsAndBonds(
    molecule,
    settings.ballAndStick.includeHydrogens,
    settings.print.keepLargestComponentOnly
  );

  if (atoms.length === 0) {
    throw new Error('A molécula não possui átomos válidos para construção 3D.');
  }

  const { cx, cy, cz, spanA } = computeCenterBoundsA(atoms);
  const baseCarbonRadiusMm = 2.2 * settings.ballAndStick.atomScale;
  const maxSphereDiameterMm = 2 * baseCarbonRadiusMm * 1.25;
  const targetDim = settings.print.targetMaxDimensionMm;
  const scaleFactorMmPerA =
    spanA > 0.4
      ? Math.max(0.8, (targetDim - maxSphereDiameterMm) / spanA)
      : targetDim / 4;

  const stickRadiusMm = settings.ballAndStick.stickDiameterMm * 0.5;
  const solidC = new THREE.Color(settings.solidColorHex);
  const solidRgb: [number, number, number] = [solidC.r, solidC.g, solidC.b];

  const posOut: number[] = [];
  const normOut: number[] = [];
  const colOut: number[] = [];
  const idxOut: number[] = [];

  for (const a of atoms) {
    const px = (a.x - cx) * scaleFactorMmPerA;
    const py = (a.y - cy) * scaleFactorMmPerA;
    const pz = (a.z - cz) * scaleFactorMmPerA;
    const rel = BALL_REL_SCALE[a.element] ?? 1.0;
    const rMm = baseCarbonRadiusMm * rel;
    const col = getAtomColor(a.element, settings.colorMode, solidRgb);
    appendIndexedSphere(UNIT_SPHERE_D2, px, py, pz, rMm, col, posOut, normOut, colOut, idxOut);
  }

  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  for (const b of bonds) {
    const a1 = atoms[b.atom1];
    const a2 = atoms[b.atom2];
    if (!a1 || !a2) continue;
    p1.set(
      (a1.x - cx) * scaleFactorMmPerA,
      (a1.y - cy) * scaleFactorMmPerA,
      (a1.z - cz) * scaleFactorMmPerA
    );
    p2.set(
      (a2.x - cx) * scaleFactorMmPerA,
      (a2.y - cy) * scaleFactorMmPerA,
      (a2.z - cz) * scaleFactorMmPerA
    );
    appendClosedTwoToneCylinder(
      p1,
      p2,
      stickRadiusMm,
      getAtomColor(a1.element, settings.colorMode, solidRgb),
      getAtomColor(a2.element, settings.colorMode, solidRgb),
      20,
      posOut,
      normOut,
      colOut,
      idxOut
    );
  }

  return finalizeAnalyticGeometry(posOut, normOut, colOut, idxOut, scaleFactorMmPerA, {
    mode: 'ball_and_stick',
    settings,
    physicalComponents,
  });
}

function buildStickGeometry(
  molecule: MoleculeRecord,
  settings: MoleculeSettings
): MoleculeBuildResult {
  const { atoms, bonds, physicalComponents } = selectAtomsAndBonds(
    molecule,
    settings.stick.includeHydrogens,
    settings.print.keepLargestComponentOnly
  );

  if (atoms.length === 0) {
    throw new Error('A molécula não possui átomos válidos para construção 3D.');
  }

  const { cx, cy, cz, spanA } = computeCenterBoundsA(atoms);
  const stickDiameterMm = settings.stick.stickDiameterMm;
  const stickRadiusMm = stickDiameterMm * 0.5;
  const targetDim = settings.print.targetMaxDimensionMm;
  const scaleFactorMmPerA =
    spanA > 0.4
      ? Math.max(0.8, (targetDim - stickDiameterMm) / spanA)
      : targetDim / 4;

  const solidC = new THREE.Color(settings.solidColorHex);
  const solidRgb: [number, number, number] = [solidC.r, solidC.g, solidC.b];

  const posOut: number[] = [];
  const normOut: number[] = [];
  const colOut: number[] = [];
  const idxOut: number[] = [];

  // Degree count so terminal atoms keep crisp flat cylindrical ends (no spheres)
  // while multi-bond corners get a flush r = stickRadiusMm joint fill to prevent V-notches
  const deg = new Int32Array(atoms.length);
  for (const b of bonds) {
    deg[b.atom1]++;
    deg[b.atom2]++;
  }

  for (let i = 0; i < atoms.length; i++) {
    if (deg[i] === 1) continue;
    const a = atoms[i];
    const px = (a.x - cx) * scaleFactorMmPerA;
    const py = (a.y - cy) * scaleFactorMmPerA;
    const pz = (a.z - cz) * scaleFactorMmPerA;
    const col = getAtomColor(a.element, settings.colorMode, solidRgb);
    appendIndexedSphere(
      UNIT_SPHERE_D2,
      px,
      py,
      pz,
      stickRadiusMm,
      col,
      posOut,
      normOut,
      colOut,
      idxOut
    );
  }

  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  for (const b of bonds) {
    const a1 = atoms[b.atom1];
    const a2 = atoms[b.atom2];
    if (!a1 || !a2) continue;
    p1.set(
      (a1.x - cx) * scaleFactorMmPerA,
      (a1.y - cy) * scaleFactorMmPerA,
      (a1.z - cz) * scaleFactorMmPerA
    );
    p2.set(
      (a2.x - cx) * scaleFactorMmPerA,
      (a2.y - cy) * scaleFactorMmPerA,
      (a2.z - cz) * scaleFactorMmPerA
    );
    appendClosedTwoToneCylinder(
      p1,
      p2,
      stickRadiusMm,
      getAtomColor(a1.element, settings.colorMode, solidRgb),
      getAtomColor(a2.element, settings.colorMode, solidRgb),
      22,
      posOut,
      normOut,
      colOut,
      idxOut
    );
  }

  return finalizeAnalyticGeometry(posOut, normOut, colOut, idxOut, scaleFactorMmPerA, {
    mode: 'stick',
    settings,
    physicalComponents,
  });
}

function buildSpaceFillingGeometry(
  molecule: MoleculeRecord,
  settings: MoleculeSettings
): MoleculeBuildResult {
  const { atoms, physicalComponents } = selectAtomsAndBonds(
    molecule,
    settings.spaceFilling.includeHydrogens,
    settings.print.keepLargestComponentOnly
  );

  if (atoms.length === 0) {
    throw new Error('A molécula não possui átomos válidos para construção 3D.');
  }

  const vdwScale = settings.spaceFilling.vdwScale;
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  let minVdwA = Infinity;

  for (const a of atoms) {
    const rA = (CPK_VDW_RADII[a.element] ?? 1.7) * vdwScale;
    if (rA < minVdwA) minVdwA = rA;
    if (a.x - rA < minX) minX = a.x - rA;
    if (a.y - rA < minY) minY = a.y - rA;
    if (a.z - rA < minZ) minZ = a.z - rA;
    if (a.x + rA > maxX) maxX = a.x + rA;
    if (a.y + rA > maxY) maxY = a.y + rA;
    if (a.z + rA > maxZ) maxZ = a.z + rA;
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const maxSpanA = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1);
  const scaleFactorMmPerA = settings.print.targetMaxDimensionMm / maxSpanA;

  const solidC = new THREE.Color(settings.solidColorHex);
  const solidRgb: [number, number, number] = [solidC.r, solidC.g, solidC.b];

  const posOut: number[] = [];
  const normOut: number[] = [];
  const colOut: number[] = [];
  const idxOut: number[] = [];

  for (const a of atoms) {
    const rMm = (CPK_VDW_RADII[a.element] ?? 1.7) * vdwScale * scaleFactorMmPerA;
    const px = (a.x - cx) * scaleFactorMmPerA;
    const py = (a.y - cy) * scaleFactorMmPerA;
    const pz = (a.z - cz) * scaleFactorMmPerA;
    const col = getAtomColor(a.element, settings.colorMode, solidRgb);
    appendIndexedSphere(
      UNIT_SPHERE_D3,
      px,
      py,
      pz,
      rMm,
      col,
      posOut,
      normOut,
      colOut,
      idxOut
    );
  }

  return finalizeAnalyticGeometry(posOut, normOut, colOut, idxOut, scaleFactorMmPerA, {
    mode: 'space_filling',
    settings,
    physicalComponents,
    minFeatureMmOverride: 2 * minVdwA * scaleFactorMmPerA,
  });
}

async function runSurfaceWorkerBuild(
  molecule: MoleculeRecord,
  settings: MoleculeSettings,
  onProgress?: (progress: number, label: string) => void
): Promise<MoleculeBuildResult> {
  const { atoms, bonds } = selectAtomsAndBonds(
    molecule,
    settings.surface.includeHydrogens,
    settings.print.keepLargestComponentOnly
  );

  if (atoms.length === 0) {
    throw new Error('A molécula selecionada não possui átomos 3D válidos.');
  }

  const atomFloats: number[] = [];
  const colorFloats: number[] = [];

  for (const a of atoms) {
    const vdw = LIGAND_VDW[a.element] ?? 1.5;
    const rgb = CPK_COLORS[a.element] ?? [0.45, 0.52, 0.6];
    atomFloats.push(a.x, a.y, a.z, vdw, 100);
    colorFloats.push(rgb[0], rgb[1], rgb[2]);
  }

  for (const bond of bonds) {
    const a1 = atoms[bond.atom1];
    const a2 = atoms[bond.atom2];
    if (!a1 || !a2) continue;

    const c1 = CPK_COLORS[a1.element] ?? [0.35, 0.4, 0.48];
    const c2 = CPK_COLORS[a2.element] ?? [0.35, 0.4, 0.48];

    for (const t of [0.33, 0.67]) {
      const mx = a1.x + (a2.x - a1.x) * t;
      const my = a1.y + (a2.y - a1.y) * t;
      const mz = a1.z + (a2.z - a1.z) * t;
      atomFloats.push(mx, my, mz, 1.05, 100);
      colorFloats.push(
        c1[0] + (c2[0] - c1[0]) * t,
        c1[1] + (c2[1] - c1[1]) * t,
        c1[2] + (c2[2] - c1[2]) * t
      );
    }
  }

  const packedAtoms = new Float32Array(atomFloats);
  const packedColors = new Float32Array(colorFloats);
  const solidColor = new THREE.Color(settings.solidColorHex);

  onProgress?.(18, 'Construindo campo volumétrico contínuo...');

  const workerResult = await new Promise<SurfaceWorkerOutput>((resolve, reject) => {
    const worker = new Worker(
      new URL('../workers/surfaceWorker.ts', import.meta.url),
      { type: 'module' }
    );
    activeMoleculeWorker = worker;

    worker.onmessage = (e: MessageEvent) => {
      const data = e.data;
      if (data.error) {
        worker.terminate();
        if (activeMoleculeWorker === worker) activeMoleculeWorker = null;
        reject(new Error(data.error));
        return;
      }
      if (typeof data.progress === 'number' && !data.done) {
        onProgress?.(
          data.progress,
          data.stageLabel || data.label || 'Processando superfície molecular...'
        );
        return;
      }
      if (data.done && data.result) {
        worker.terminate();
        if (activeMoleculeWorker === worker) activeMoleculeWorker = null;
        resolve(data.result as SurfaceWorkerOutput);
      }
    };

    worker.onerror = (err) => {
      worker.terminate();
      if (activeMoleculeWorker === worker) activeMoleculeWorker = null;
      reject(new Error(err.message || 'Erro ao construir superfície 3D da molécula.'));
    };

    const payload: SurfaceWorkerInput = {
      atoms: packedAtoms,
      atomColors: packedColors,
      resolution: settings.surface.resolution,
      smoothingIterations: settings.surface.smoothingIterations,
      wallBoostMm: Math.max(
        settings.surface.wallBoostMm,
        settings.print.minThicknessMm * 0.25
      ),
      probeRadiusA: 0.5,
      targetMaxDimensionMm: settings.print.targetMaxDimensionMm,
      colorMode: settings.colorMode === 'cpk' ? 'cpk' : 'solid',
      solidColorRgb: [solidColor.r, solidColor.g, solidColor.b],
      keepLargestComponentOnly: settings.print.keepLargestComponentOnly,
    };

    worker.postMessage(payload, [packedAtoms.buffer, packedColors.buffer]);
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(workerResult.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(workerResult.normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(workerResult.colors, 3));
  geometry.setIndex(new THREE.BufferAttribute(workerResult.indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const originalGeometryA = geometry.clone();
  const invScale = 1 / workerResult.scaleFactorMmPerA;
  originalGeometryA.scale(invScale, invScale, invScale);
  originalGeometryA.computeBoundingBox();
  originalGeometryA.computeBoundingSphere();

  const integrity = analyzeMeshIntegrity(geometry, {
    mode: 'surface',
    settings,
    scaleFactorMmPerA: workerResult.scaleFactorMmPerA,
  });

  return {
    geometry,
    originalGeometryA,
    integrity,
    scaleFactorMmPerA: workerResult.scaleFactorMmPerA,
  };
}

export async function buildMoleculeGeometryAsync(
  molecule: MoleculeRecord,
  settings: MoleculeSettings,
  onProgress?: (progress: number, label: string) => void
): Promise<MoleculeBuildResult> {
  cancelActiveMoleculeBuild();

  const mode = settings.representationMode;

  if (mode === 'ball_and_stick') {
    onProgress?.(35, 'Gerando esferas atômicas e varetas covalentes...');
    await new Promise((r) => setTimeout(r, 12));
    const res = buildBallAndStickGeometry(molecule, settings);
    onProgress?.(100, 'Malha Ball-and-Stick verificada.');
    return res;
  }

  if (mode === 'stick') {
    onProgress?.(35, 'Gerando bastões cilíndricos de ligação...');
    await new Promise((r) => setTimeout(r, 12));
    const res = buildStickGeometry(molecule, settings);
    onProgress?.(100, 'Malha Stick verificada.');
    return res;
  }

  if (mode === 'space_filling') {
    onProgress?.(35, 'Gerando esferas proporcionais ao raio de van der Waals...');
    await new Promise((r) => setTimeout(r, 12));
    const res = buildSpaceFillingGeometry(molecule, settings);
    onProgress?.(100, 'Malha Space-Filling (CPK) verificada.');
    return res;
  }

  return runSurfaceWorkerBuild(molecule, settings, onProgress);
}
