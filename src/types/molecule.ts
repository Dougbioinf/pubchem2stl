export type MoleculeRepresentationMode =
  | 'ball_and_stick'
  | 'stick'
  | 'space_filling'
  | 'surface';

export type MoleculeColorMode = 'cpk' | 'solid';

export interface RepresentationMetaItem {
  id: MoleculeRepresentationMode;
  label: string;
  shortLabel: string;
  fileTag: string;
  description: string;
}

export const REPRESENTATION_MODES: RepresentationMetaItem[] = [
  {
    id: 'ball_and_stick',
    label: 'Ball-and-Stick (Bolas e Varetas)',
    shortLabel: 'Ball-and-Stick',
    fileTag: 'BallAndStick',
    description:
      'Representa os átomos como esferas e as ligações químicas por varetas cilíndricas, equilibrando clareza estrutural e leitura espacial.',
  },
  {
    id: 'stick',
    label: 'Stick (Bastões)',
    shortLabel: 'Stick (Bastões)',
    fileTag: 'Stick',
    description:
      'Representa os átomos por conexões cilíndricas, sem esferas. Produz estruturas mais leves e com boa visualização das ligações químicas.',
  },
  {
    id: 'space_filling',
    label: 'Space-Filling (CPK)',
    shortLabel: 'Space-Filling (CPK)',
    fileTag: 'SpaceFillingCPK',
    description:
      'Representa cada átomo como uma esfera proporcional ao seu raio de van der Waals. Mostra o volume ocupado pela molécula.',
  },
  {
    id: 'surface',
    label: 'Superfície Contínua',
    shortLabel: 'Superfície',
    fileTag: 'Superficie',
    description:
      'Gera um envoltório molecular contínuo por isosuperfície volumétrica suavizada, ideal para modelos sólidos sem hastes expostas.',
  },
];

export function getRepresentationMeta(
  mode: MoleculeRepresentationMode
): RepresentationMetaItem {
  return (
    REPRESENTATION_MODES.find((m) => m.id === mode) ?? REPRESENTATION_MODES[0]
  );
}

export interface MoleculeAtom {
  index: number;
  element: string;
  x: number;
  y: number;
  z: number;
}

export interface MoleculeBond {
  atom1: number; // 0-based index
  atom2: number; // 0-based index
  order: number;
}

export interface MoleculeRecord {
  cid: number | null;
  ccdId?: string | null;
  name: string;
  namePt?: string | null;
  interpretedQueryEn?: string | null;
  molecularFormula: string;
  molecularWeight: string;
  canonicalSmiles: string;
  iupacName: string;
  inChiKey: string;
  shortDescription?: string | null;
  shortDescriptionEn?: string | null;
  sourceLabel: string;
  coordinateSourceUrl: string;
  atoms: MoleculeAtom[];
  bonds: MoleculeBond[];
  boundsAngstrom: {
    size: [number, number, number];
    center: [number, number, number];
  };
}

export interface BallAndStickSettings {
  atomScale: number; // 0.6 to 1.6 multiplier around base element sphere radius
  stickDiameterMm: number; // 1.2 to 5.0 mm
  includeHydrogens: boolean;
}

export interface StickSettings {
  stickDiameterMm: number; // 1.2 to 4.5 mm
  includeHydrogens: boolean;
}

export interface SpaceFillingSettings {
  vdwScale: number; // 0.75 to 1.25 multiplier of van der Waals radii
  includeHydrogens: boolean;
}

export interface MoleculeSurfaceSettings {
  resolution: number; // 48 to 96 voxels
  smoothingIterations: number; // 0 to 12
  wallBoostMm: number; // 0.2 to 2.4 mm
  includeHydrogens: boolean;
}

export interface MoleculePrintSettings {
  targetMaxDimensionMm: number; // 15 to 200 mm
  minThicknessMm: number; // 1.0 to 4.0 mm
  keepLargestComponentOnly: boolean;
}

export interface MoleculeSettings {
  representationMode: MoleculeRepresentationMode;
  colorMode: MoleculeColorMode;
  solidColorHex: string;
  ballAndStick: BallAndStickSettings;
  stick: StickSettings;
  spaceFilling: SpaceFillingSettings;
  surface: MoleculeSurfaceSettings;
  print: MoleculePrintSettings;
}

export interface IntegrityCheckItem {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface MeshIntegrityReport {
  isWatertight: boolean;
  boundaryEdges: number;
  nonManifoldEdges: number;
  triangleCount: number;
  vertexCount: number;
  degenerateTriangles: number;
  invertedNormals: boolean;
  signedVolumeMm3: number;
  connectedComponents: number;
  isolatedFragments: number;
  thinFeatureWarnings: number;
  selfIntersectionRiskCount: number;
  dimensionsMm: { x: number; y: number; z: number };
  originalDimensionsA: { x: number; y: number; z: number };
  scaleFactorMmPerA: number;
  overallStatus: 'aprovado' | 'atencao' | 'critico';
  checks: IntegrityCheckItem[];
}
