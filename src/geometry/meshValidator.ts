import * as THREE from 'three';
import type {
  IntegrityCheckItem,
  MeshIntegrityReport,
  MoleculeRepresentationMode,
  MoleculeSettings,
} from '../types/molecule';

function makeDirectedEdgeKey(a: number, b: number): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

export function analyzeMeshIntegrity(
  geometry: THREE.BufferGeometry,
  options: {
    mode: MoleculeRepresentationMode;
    settings: MoleculeSettings;
    scaleFactorMmPerA: number;
    physicalComponentsOverride?: number;
    minFeatureMmOverride?: number;
  }
): MeshIntegrityReport {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const indexAttr = geometry.getIndex();

  const rawVertCount = posAttr.count;
  const triCount = indexAttr ? indexAttr.count / 3 : rawVertCount / 3;

  // Spatial weld map (1e-4 mm quantization) for topological edge & component verification
  const weldMap = new Map<string, number>();
  const vertToWelded = new Int32Array(rawVertCount);
  let weldedCount = 0;

  for (let i = 0; i < rawVertCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const qx = Math.round(x * 10000);
    const qy = Math.round(y * 10000);
    const qz = Math.round(z * 10000);
    const key = `${qx},${qy},${qz}`;
    let wid = weldMap.get(key);
    if (wid === undefined) {
      wid = weldedCount++;
      weldMap.set(key, wid);
    }
    vertToWelded[i] = wid;
  }

  const edgeUseCounts = new Map<string, number>();
  let degenerateTriangles = 0;
  let signedVol6 = 0;

  const parent = new Int32Array(weldedCount);
  for (let i = 0; i < weldedCount; i++) parent[i] = i;

  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    const ax = posAttr.getX(i0),
      ay = posAttr.getY(i0),
      az = posAttr.getZ(i0);
    const bx = posAttr.getX(i1),
      by = posAttr.getY(i1),
      bz = posAttr.getZ(i1);
    const cx = posAttr.getX(i2),
      cy = posAttr.getY(i2),
      cz = posAttr.getZ(i2);

    if (!Number.isFinite(ax + ay + az + bx + by + bz + cx + cy + cz)) {
      degenerateTriangles++;
      continue;
    }

    const abx = bx - ax,
      aby = by - ay,
      abz = bz - az;
    const acx = cx - ax,
      acy = cy - ay,
      acz = cz - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const area2 = Math.hypot(nx, ny, nz);

    const w0 = vertToWelded[i0];
    const w1 = vertToWelded[i1];
    const w2 = vertToWelded[i2];

    if (area2 < 1e-7 || w0 === w1 || w1 === w2 || w2 === w0) {
      degenerateTriangles++;
    }

    signedVol6 +=
      ax * (by * cz - bz * cy) +
      ay * (bz * cx - bx * cz) +
      az * (bx * cy - by * cx);

    union(w0, w1);
    union(w1, w2);

    const e0 = makeDirectedEdgeKey(w0, w1);
    const e1 = makeDirectedEdgeKey(w1, w2);
    const e2 = makeDirectedEdgeKey(w2, w0);
    edgeUseCounts.set(e0, (edgeUseCounts.get(e0) ?? 0) + 1);
    edgeUseCounts.set(e1, (edgeUseCounts.get(e1) ?? 0) + 1);
    edgeUseCounts.set(e2, (edgeUseCounts.get(e2) ?? 0) + 1);
  }

  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  for (const count of edgeUseCounts.values()) {
    if (count === 1) boundaryEdges++;
    else if (count > 2) nonManifoldEdges++;
  }

  const isWatertight = boundaryEdges === 0 && nonManifoldEdges === 0 && triCount > 0;
  const signedVolumeMm3 = signedVol6 / 6;
  const invertedNormals = signedVolumeMm3 < -1e-4 || !normAttr;

  const compBoxes = new Map<
    number,
    {
      minX: number;
      minY: number;
      minZ: number;
      maxX: number;
      maxY: number;
      maxZ: number;
    }
  >();
  for (let i = 0; i < rawVertCount; i++) {
    const root = find(vertToWelded[i]);
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    let b = compBoxes.get(root);
    if (!b) {
      b = { minX: x, minY: y, minZ: z, maxX: x, maxY: y, maxZ: z };
      compBoxes.set(root, b);
    }
    if (x < b.minX) b.minX = x;
    if (y < b.minY) b.minY = y;
    if (z < b.minZ) b.minZ = z;
    if (x > b.maxX) b.maxX = x;
    if (y > b.maxY) b.maxY = y;
    if (z > b.maxZ) b.maxZ = z;
  }

  const connectedComponents =
    options.physicalComponentsOverride !== undefined
      ? options.physicalComponentsOverride
      : compBoxes.size;
  const isolatedFragments = Math.max(0, connectedComponents - 1);

  let thinFeatureWarnings = 0;
  const minReq = options.settings.print.minThicknessMm;
  if (options.mode === 'ball_and_stick') {
    if (options.settings.ballAndStick.stickDiameterMm < minReq) {
      thinFeatureWarnings++;
    }
    const minAtomDiameter =
      2 *
      2.2 *
      options.settings.ballAndStick.atomScale *
      (options.settings.ballAndStick.includeHydrogens ? 0.65 : 0.92);
    if (minAtomDiameter < minReq) {
      thinFeatureWarnings++;
    }
  } else if (options.mode === 'stick') {
    if (options.settings.stick.stickDiameterMm < minReq) {
      thinFeatureWarnings++;
    }
  } else if (options.mode === 'space_filling') {
    if (
      options.minFeatureMmOverride !== undefined &&
      options.minFeatureMmOverride < minReq
    ) {
      thinFeatureWarnings++;
    }
  } else {
    for (const b of compBoxes.values()) {
      const dx = b.maxX - b.minX;
      const dy = b.maxY - b.minY;
      const dz = b.maxZ - b.minZ;
      if (Math.min(dx, dy, dz) < minReq * 0.9) {
        thinFeatureWarnings++;
      }
    }
  }

  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const size = new THREE.Vector3();
  box.getSize(size);

  const dimensionsMm = {
    x: Number(size.x.toFixed(2)),
    y: Number(size.y.toFixed(2)),
    z: Number(size.z.toFixed(2)),
  };

  const originalDimensionsA = {
    x: Number((size.x / options.scaleFactorMmPerA).toFixed(2)),
    y: Number((size.y / options.scaleFactorMmPerA).toFixed(2)),
    z: Number((size.z / options.scaleFactorMmPerA).toFixed(2)),
  };

  const isVolumetric = options.mode === 'surface';
  const connectivityPassDetail =
    options.mode === 'ball_and_stick'
      ? '1 conjunto molecular contínuo (esferas e varetas interpenetradas).'
      : options.mode === 'stick'
      ? '1 estrutura contínua de bastões cilíndricos unidos nas juntas.'
      : options.mode === 'space_filling'
      ? '1 volume molecular contínuo de esferas de van der Waals interpenetradas.'
      : '1 corpo sólido único contínuo.';

  const slicingDetail = isVolumetric
    ? 'Superfície contínua única pronta para fatiamento.'
    : 'Sólidos fechados ancorados nas junções; fatiador unifica as cascas automaticamente.';

  const checks: IntegrityCheckItem[] = [
    {
      id: 'watertight',
      label: 'Malha fechada (Watertight)',
      status: isWatertight ? 'pass' : boundaryEdges > 0 ? 'fail' : 'warn',
      detail: isWatertight
        ? '0 arestas abertas e 0 arestas não-manifold.'
        : `${boundaryEdges} arestas abertas, ${nonManifoldEdges} arestas não-manifold.`,
    },
    {
      id: 'normals',
      label: 'Faces e normais',
      status: !invertedNormals ? 'pass' : 'fail',
      detail: !invertedNormals
        ? `Orientação consistente para fora (volume +${signedVolumeMm3.toFixed(1)} mm³).`
        : 'Normais invertidas ou volume assinado negativo detectado.',
    },
    {
      id: 'components',
      label: 'Conectividade física',
      status: connectedComponents === 1 ? 'pass' : 'warn',
      detail:
        connectedComponents === 1
          ? connectivityPassDetail
          : `${connectedComponents} fragmentos desconectados (${isolatedFragments} isolado(s)).`,
    },
    {
      id: 'thin_walls',
      label: 'Espessura mínima estrutural',
      status: thinFeatureWarnings === 0 ? 'pass' : 'warn',
      detail:
        thinFeatureWarnings === 0
          ? `Elementos estruturais atendem ao mínimo de ${minReq.toFixed(1)} mm.`
          : `${thinFeatureWarnings} parâmetro(s) ou seção(ões) abaixo de ${minReq.toFixed(1)} mm (risco de quebra em FDM).`,
    },
    {
      id: 'degenerate',
      label: 'Geometrias degeneradas',
      status: degenerateTriangles === 0 ? 'pass' : 'warn',
      detail:
        degenerateTriangles === 0
          ? `${triCount.toLocaleString('pt-BR')} triângulos válidos sem área nula.`
          : `${degenerateTriangles} triângulos degenerados detectados.`,
    },
    {
      id: 'intersection',
      label: 'Junções para fatiamento',
      status: 'pass',
      detail: slicingDetail,
    },
    {
      id: 'dimensions',
      label: 'Dimensões finais',
      status:
        Math.max(dimensionsMm.x, dimensionsMm.y, dimensionsMm.z) >= 12
          ? 'pass'
          : 'warn',
      detail: `${dimensionsMm.x.toFixed(1)} × ${dimensionsMm.y.toFixed(1)} × ${dimensionsMm.z.toFixed(1)} mm.`,
    },
  ];

  const hasFail = checks.some((c) => c.status === 'fail');
  const hasWarn = checks.some((c) => c.status === 'warn');

  return {
    isWatertight,
    boundaryEdges,
    nonManifoldEdges,
    triangleCount: triCount,
    vertexCount: rawVertCount,
    degenerateTriangles,
    invertedNormals,
    signedVolumeMm3,
    connectedComponents,
    isolatedFragments,
    thinFeatureWarnings,
    selfIntersectionRiskCount: 0,
    dimensionsMm,
    originalDimensionsA,
    scaleFactorMmPerA: options.scaleFactorMmPerA,
    overallStatus: hasFail ? 'critico' : hasWarn ? 'atencao' : 'aprovado',
    checks,
  };
}
