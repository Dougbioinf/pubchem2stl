/// <reference lib="webworker" />

export interface SurfaceWorkerInput {
  atoms: Float32Array; // [x, y, z, vdwRadius, plddt] * N
  atomColors?: Float32Array; // optional [r, g, b] * N
  resolution: number;
  smoothingIterations: number;
  wallBoostMm: number;
  probeRadiusA: number;
  targetMaxDimensionMm: number;
  fixedScaleMmPerA?: number;
  colorMode: 'plddt' | 'secondary' | 'solid' | 'cpk';
  solidColorRgb: [number, number, number];
  keepLargestComponentOnly: boolean;
}

export interface SurfaceWorkerOutput {
  positions: Float32Array<ArrayBuffer>;
  normals: Float32Array<ArrayBuffer>;
  colors: Float32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
  scaleFactorMmPerA: number;
  originalSizeA: [number, number, number];
}

// Paul Bourke Marching Cubes Edge Table (256 entries)
const EDGE_TABLE = new Int32Array([
  0x0, 0x109, 0x203, 0x30a, 0x406, 0x50f, 0x605, 0x70c,
  0x80c, 0x905, 0xa0f, 0xb06, 0xc0a, 0xd03, 0xe09, 0xf00,
  0x190, 0x99, 0x393, 0x29a, 0x596, 0x49f, 0x795, 0x69c,
  0x99c, 0x895, 0xb9f, 0xa96, 0xd9a, 0xc93, 0xf99, 0xe90,
  0x230, 0x339, 0x33, 0x13a, 0x636, 0x73f, 0x435, 0x53c,
  0xa3c, 0xb35, 0x83f, 0x936, 0xe3a, 0xf33, 0xc39, 0xd30,
  0x3a0, 0x2a9, 0x1a3, 0xaa, 0x7a6, 0x6af, 0x5a5, 0x4ac,
  0xbac, 0xaa5, 0x9af, 0x8a6, 0xfaa, 0xea3, 0xda9, 0xca0,
  0x460, 0x569, 0x663, 0x76a, 0x66, 0x16f, 0x265, 0x36c,
  0xc6c, 0xd65, 0xe6f, 0xf66, 0x86a, 0x963, 0xa69, 0xb60,
  0x5f0, 0x4f9, 0x7f3, 0x6fa, 0x1f6, 0xff, 0x3f5, 0x2fc,
  0xdfc, 0xcf5, 0xfff, 0xef6, 0x9fa, 0x8f3, 0xbf9, 0xaf0,
  0x650, 0x759, 0x453, 0x55a, 0x256, 0x35f, 0x55, 0x15c,
  0xe5c, 0xf55, 0xc5f, 0xd56, 0xa5a, 0xb53, 0x859, 0x950,
  0x7c0, 0x6c9, 0x5c3, 0x4ca, 0x3c6, 0x2cf, 0x1c5, 0xcc,
  0xfcc, 0xec5, 0xdcf, 0xcc6, 0xbca, 0xac3, 0x9c9, 0x8c0,
  0x8c0, 0x9c9, 0xac3, 0xbca, 0xcc6, 0xdcf, 0xec5, 0xfcc,
  0xcc, 0x1c5, 0x2cf, 0x3c6, 0x4ca, 0x5c3, 0x6c9, 0x7c0,
  0x950, 0x859, 0xb53, 0xa5a, 0xd56, 0xc5f, 0xf55, 0xe5c,
  0x15c, 0x55, 0x35f, 0x256, 0x55a, 0x453, 0x759, 0x650,
  0xaf0, 0xbf9, 0x8f3, 0x9fa, 0xef6, 0xfff, 0xcf5, 0xdfc,
  0x2fc, 0x3f5, 0xff, 0x1f6, 0x6fa, 0x7f3, 0x4f9, 0x5f0,
  0xb60, 0xa69, 0x963, 0x86a, 0xf66, 0xe6f, 0xd65, 0xc6c,
  0x36c, 0x265, 0x16f, 0x66, 0x76a, 0x663, 0x569, 0x460,
  0xca0, 0xda9, 0xea3, 0xfaa, 0x8a6, 0x9af, 0xaa5, 0xbac,
  0x4ac, 0x5a5, 0x6af, 0x7a6, 0xaa, 0x1a3, 0x2a9, 0x3a0,
  0xd30, 0xc39, 0xf33, 0xe3a, 0x936, 0x83f, 0xb35, 0xa3c,
  0x53c, 0x435, 0x73f, 0x636, 0x13a, 0x33, 0x339, 0x230,
  0xe90, 0xf99, 0xc93, 0xd9a, 0xa96, 0xb9f, 0x895, 0x99c,
  0x69c, 0x795, 0x49f, 0x596, 0x29a, 0x393, 0x99, 0x190,
  0xf00, 0xe09, 0xd03, 0xc0a, 0xb06, 0xa0f, 0x905, 0x80c,
  0x70c, 0x605, 0x50f, 0x406, 0x30a, 0x203, 0x109, 0x0,
]);

// Paul Bourke Marching Cubes Triangle Table (256 x 16)
const TRI_TABLE: number[][] = [
  [-1],
  [0, 8, 3, -1],
  [0, 1, 9, -1],
  [1, 8, 3, 9, 8, 1, -1],
  [1, 2, 10, -1],
  [0, 8, 3, 1, 2, 10, -1],
  [9, 2, 10, 0, 2, 9, -1],
  [2, 8, 3, 2, 10, 8, 10, 9, 8, -1],
  [3, 11, 2, -1],
  [0, 11, 2, 8, 11, 0, -1],
  [1, 9, 0, 2, 3, 11, -1],
  [1, 11, 2, 1, 9, 11, 9, 8, 11, -1],
  [3, 10, 1, 11, 10, 3, -1],
  [0, 10, 1, 0, 8, 10, 8, 11, 10, -1],
  [3, 9, 0, 3, 11, 9, 11, 10, 9, -1],
  [9, 8, 10, 10, 8, 11, -1],
  [4, 7, 8, -1],
  [4, 3, 0, 7, 3, 4, -1],
  [0, 1, 9, 8, 4, 7, -1],
  [4, 1, 9, 4, 7, 1, 7, 3, 1, -1],
  [1, 2, 10, 8, 4, 7, -1],
  [3, 4, 7, 3, 0, 4, 1, 2, 10, -1],
  [9, 2, 10, 9, 0, 2, 8, 4, 7, -1],
  [2, 10, 9, 2, 9, 7, 2, 7, 3, 7, 9, 4, -1],
  [8, 4, 7, 3, 11, 2, -1],
  [11, 4, 7, 11, 2, 4, 2, 0, 4, -1],
  [9, 0, 1, 8, 4, 7, 2, 3, 11, -1],
  [4, 7, 11, 9, 4, 11, 9, 11, 2, 9, 2, 1, -1],
  [3, 10, 1, 3, 11, 10, 7, 8, 4, -1],
  [1, 11, 10, 1, 4, 11, 1, 0, 4, 7, 11, 4, -1],
  [4, 7, 8, 9, 0, 11, 9, 11, 10, 11, 0, 3, -1],
  [4, 7, 11, 4, 11, 9, 9, 11, 10, -1],
  [9, 5, 4, -1],
  [9, 5, 4, 0, 8, 3, -1],
  [0, 5, 4, 1, 5, 0, -1],
  [8, 5, 4, 8, 3, 5, 3, 1, 5, -1],
  [1, 2, 10, 9, 5, 4, -1],
  [3, 0, 8, 1, 2, 10, 4, 9, 5, -1],
  [5, 2, 10, 5, 4, 2, 4, 0, 2, -1],
  [2, 10, 5, 3, 2, 5, 3, 5, 4, 3, 4, 8, -1],
  [9, 5, 4, 2, 3, 11, -1],
  [0, 11, 2, 0, 8, 11, 4, 9, 5, -1],
  [0, 5, 4, 0, 1, 5, 2, 3, 11, -1],
  [2, 1, 5, 2, 5, 8, 2, 8, 11, 4, 8, 5, -1],
  [10, 3, 11, 10, 1, 3, 9, 5, 4, -1],
  [4, 9, 5, 0, 8, 1, 8, 10, 1, 8, 11, 10, -1],
  [5, 4, 0, 5, 0, 11, 5, 11, 10, 11, 0, 3, -1],
  [5, 4, 8, 5, 8, 10, 10, 8, 11, -1],
  [9, 7, 8, 5, 7, 9, -1],
  [9, 3, 0, 9, 5, 3, 5, 7, 3, -1],
  [0, 7, 8, 0, 1, 7, 1, 5, 7, -1],
  [1, 5, 3, 3, 5, 7, -1],
  [9, 7, 8, 9, 5, 7, 10, 1, 2, -1],
  [10, 1, 2, 9, 5, 0, 5, 3, 0, 5, 7, 3, -1],
  [8, 0, 2, 8, 2, 5, 8, 5, 7, 10, 5, 2, -1],
  [2, 10, 5, 2, 5, 3, 3, 5, 7, -1],
  [7, 9, 5, 7, 8, 9, 3, 11, 2, -1],
  [9, 5, 7, 9, 7, 2, 9, 2, 0, 2, 7, 11, -1],
  [2, 3, 11, 0, 1, 8, 1, 7, 8, 1, 5, 7, -1],
  [11, 2, 1, 11, 1, 7, 7, 1, 5, -1],
  [9, 5, 8, 8, 5, 7, 10, 1, 3, 10, 3, 11, -1],
  [5, 7, 0, 5, 0, 9, 7, 11, 0, 1, 0, 10, 11, 10, 0, -1],
  [11, 10, 0, 11, 0, 3, 10, 5, 0, 8, 0, 7, 5, 7, 0, -1],
  [11, 10, 5, 7, 11, 5, -1],
  [10, 6, 5, -1],
  [0, 8, 3, 5, 10, 6, -1],
  [9, 0, 1, 5, 10, 6, -1],
  [1, 8, 3, 1, 9, 8, 5, 10, 6, -1],
  [1, 6, 5, 2, 6, 1, -1],
  [1, 6, 5, 1, 2, 6, 3, 0, 8, -1],
  [9, 6, 5, 9, 0, 6, 0, 2, 6, -1],
  [5, 9, 8, 5, 8, 2, 5, 2, 6, 3, 2, 8, -1],
  [2, 3, 11, 10, 6, 5, -1],
  [11, 0, 8, 11, 2, 0, 10, 6, 5, -1],
  [0, 1, 9, 2, 3, 11, 5, 10, 6, -1],
  [5, 10, 6, 1, 9, 2, 9, 11, 2, 9, 8, 11, -1],
  [6, 3, 11, 6, 5, 3, 5, 1, 3, -1],
  [0, 8, 11, 0, 11, 5, 0, 5, 1, 5, 11, 6, -1],
  [3, 11, 6, 0, 3, 6, 0, 6, 5, 0, 5, 9, -1],
  [6, 5, 9, 6, 9, 11, 11, 9, 8, -1],
  [5, 10, 6, 4, 7, 8, -1],
  [4, 3, 0, 4, 7, 3, 6, 5, 10, -1],
  [1, 9, 0, 5, 10, 6, 8, 4, 7, -1],
  [10, 6, 5, 1, 9, 7, 1, 7, 3, 7, 9, 4, -1],
  [6, 1, 2, 6, 5, 1, 4, 7, 8, -1],
  [1, 2, 5, 5, 2, 6, 3, 0, 4, 3, 4, 7, -1],
  [8, 4, 7, 9, 0, 5, 0, 6, 5, 0, 2, 6, -1],
  [7, 3, 9, 7, 9, 4, 3, 2, 9, 5, 9, 6, 2, 6, 9, -1],
  [3, 11, 2, 7, 8, 4, 10, 6, 5, -1],
  [5, 10, 6, 4, 7, 2, 4, 2, 0, 2, 7, 11, -1],
  [0, 1, 9, 4, 7, 8, 2, 3, 11, 5, 10, 6, -1],
  [9, 2, 1, 9, 11, 2, 9, 4, 11, 7, 11, 4, 5, 10, 6, -1],
  [8, 4, 7, 3, 11, 5, 3, 5, 1, 5, 11, 6, -1],
  [5, 1, 11, 5, 11, 6, 1, 0, 11, 7, 11, 4, 0, 4, 11, -1],
  [0, 5, 9, 0, 6, 5, 0, 3, 6, 11, 6, 3, 8, 4, 7, -1],
  [6, 5, 9, 6, 9, 11, 4, 7, 9, 7, 11, 9, -1],
  [10, 4, 9, 6, 4, 10, -1],
  [4, 10, 6, 4, 9, 10, 0, 8, 3, -1],
  [10, 0, 1, 10, 6, 0, 6, 4, 0, -1],
  [8, 3, 1, 8, 1, 6, 8, 6, 4, 6, 1, 10, -1],
  [1, 4, 9, 1, 2, 4, 2, 6, 4, -1],
  [3, 0, 8, 1, 2, 9, 2, 4, 9, 2, 6, 4, -1],
  [0, 2, 4, 4, 2, 6, -1],
  [8, 3, 2, 8, 2, 4, 4, 2, 6, -1],
  [10, 4, 9, 10, 6, 4, 11, 2, 3, -1],
  [0, 8, 2, 2, 8, 11, 4, 9, 10, 4, 10, 6, -1],
  [3, 11, 2, 0, 1, 6, 0, 6, 4, 6, 1, 10, -1],
  [6, 4, 1, 6, 1, 10, 4, 8, 1, 2, 1, 11, 8, 11, 1, -1],
  [9, 6, 4, 9, 3, 6, 9, 1, 3, 11, 6, 3, -1],
  [8, 11, 1, 8, 1, 0, 11, 6, 1, 9, 1, 4, 6, 4, 1, -1],
  [3, 11, 6, 3, 6, 0, 0, 6, 4, -1],
  [6, 4, 8, 11, 6, 8, -1],
  [7, 10, 6, 7, 8, 10, 8, 9, 10, -1],
  [0, 7, 3, 0, 10, 7, 0, 9, 10, 6, 7, 10, -1],
  [10, 6, 7, 1, 10, 7, 1, 7, 8, 1, 8, 0, -1],
  [10, 6, 7, 10, 7, 1, 1, 7, 3, -1],
  [1, 2, 6, 1, 6, 8, 1, 8, 9, 8, 6, 7, -1],
  [2, 6, 9, 2, 9, 1, 6, 7, 9, 0, 9, 3, 7, 3, 9, -1],
  [7, 8, 0, 7, 0, 6, 6, 0, 2, -1],
  [7, 3, 2, 6, 7, 2, -1],
  [2, 3, 11, 10, 6, 8, 10, 8, 9, 8, 6, 7, -1],
  [2, 0, 7, 2, 7, 11, 0, 9, 7, 6, 7, 10, 9, 10, 7, -1],
  [1, 8, 0, 1, 7, 8, 1, 10, 7, 6, 7, 10, 2, 3, 11, -1],
  [11, 2, 1, 11, 1, 7, 10, 6, 1, 6, 7, 1, -1],
  [8, 9, 6, 8, 6, 7, 9, 1, 6, 11, 6, 3, 1, 3, 6, -1],
  [0, 9, 1, 11, 6, 7, -1],
  [7, 8, 0, 7, 0, 6, 3, 11, 0, 11, 6, 0, -1],
  [7, 11, 6, -1],
  [7, 6, 11, -1],
  [3, 0, 8, 11, 7, 6, -1],
  [0, 1, 9, 11, 7, 6, -1],
  [8, 1, 9, 8, 3, 1, 11, 7, 6, -1],
  [10, 1, 2, 6, 11, 7, -1],
  [1, 2, 10, 3, 0, 8, 6, 11, 7, -1],
  [2, 9, 0, 2, 10, 9, 6, 11, 7, -1],
  [6, 11, 7, 2, 10, 3, 10, 8, 3, 10, 9, 8, -1],
  [7, 2, 3, 6, 2, 7, -1],
  [7, 0, 8, 7, 6, 0, 6, 2, 0, -1],
  [2, 7, 6, 2, 3, 7, 0, 1, 9, -1],
  [1, 6, 2, 1, 8, 6, 1, 9, 8, 8, 7, 6, -1],
  [10, 7, 6, 10, 1, 7, 1, 3, 7, -1],
  [10, 7, 6, 1, 7, 10, 1, 8, 7, 1, 0, 8, -1],
  [0, 3, 7, 0, 7, 10, 0, 10, 9, 6, 10, 7, -1],
  [7, 6, 10, 7, 10, 8, 8, 10, 9, -1],
  [6, 8, 4, 11, 8, 6, -1],
  [3, 6, 11, 3, 0, 6, 0, 4, 6, -1],
  [8, 6, 11, 8, 4, 6, 9, 0, 1, -1],
  [9, 4, 6, 9, 6, 3, 9, 3, 1, 11, 3, 6, -1],
  [6, 8, 4, 6, 11, 8, 2, 10, 1, -1],
  [1, 2, 10, 3, 0, 11, 0, 6, 11, 0, 4, 6, -1],
  [4, 11, 8, 4, 6, 11, 0, 2, 9, 2, 10, 9, -1],
  [10, 9, 3, 10, 3, 2, 9, 4, 3, 11, 3, 6, 4, 6, 3, -1],
  [8, 2, 3, 8, 4, 2, 4, 6, 2, -1],
  [0, 4, 2, 4, 6, 2, -1],
  [1, 9, 0, 2, 3, 4, 2, 4, 6, 4, 3, 8, -1],
  [1, 9, 4, 1, 4, 2, 2, 4, 6, -1],
  [8, 1, 3, 8, 6, 1, 8, 4, 6, 6, 10, 1, -1],
  [10, 1, 0, 10, 0, 6, 6, 0, 4, -1],
  [4, 6, 3, 4, 3, 8, 6, 10, 3, 0, 3, 9, 10, 9, 3, -1],
  [10, 9, 4, 6, 10, 4, -1],
  [4, 9, 5, 7, 6, 11, -1],
  [0, 8, 3, 4, 9, 5, 11, 7, 6, -1],
  [5, 0, 1, 5, 4, 0, 7, 6, 11, -1],
  [11, 7, 6, 8, 3, 4, 3, 5, 4, 3, 1, 5, -1],
  [9, 5, 4, 10, 1, 2, 7, 6, 11, -1],
  [6, 11, 7, 1, 2, 10, 0, 8, 3, 4, 9, 5, -1],
  [7, 6, 11, 5, 4, 10, 4, 2, 10, 4, 0, 2, -1],
  [3, 4, 8, 3, 5, 4, 3, 2, 5, 10, 5, 2, 11, 7, 6, -1],
  [7, 2, 3, 7, 6, 2, 5, 4, 9, -1],
  [9, 5, 4, 0, 8, 6, 0, 6, 2, 6, 8, 7, -1],
  [3, 6, 2, 3, 7, 6, 1, 5, 0, 5, 4, 0, -1],
  [6, 2, 8, 6, 8, 7, 2, 1, 8, 4, 8, 5, 1, 5, 8, -1],
  [9, 5, 4, 10, 1, 6, 1, 7, 6, 1, 3, 7, -1],
  [1, 6, 10, 1, 7, 6, 1, 0, 7, 8, 7, 0, 9, 5, 4, -1],
  [4, 0, 10, 4, 10, 5, 0, 3, 10, 6, 10, 7, 3, 7, 10, -1],
  [7, 6, 10, 7, 10, 8, 5, 4, 10, 4, 8, 10, -1],
  [6, 9, 5, 6, 11, 9, 11, 8, 9, -1],
  [3, 6, 11, 0, 6, 3, 0, 5, 6, 0, 9, 5, -1],
  [0, 11, 8, 0, 5, 11, 0, 1, 5, 5, 6, 11, -1],
  [6, 11, 3, 6, 3, 5, 5, 3, 1, -1],
  [1, 2, 10, 9, 5, 11, 9, 11, 8, 11, 5, 6, -1],
  [0, 11, 3, 0, 6, 11, 0, 9, 6, 5, 6, 9, 1, 2, 10, -1],
  [11, 8, 5, 11, 5, 6, 8, 0, 5, 10, 5, 2, 0, 2, 5, -1],
  [6, 11, 3, 6, 3, 5, 2, 10, 3, 10, 5, 3, -1],
  [5, 8, 9, 5, 2, 8, 5, 6, 2, 3, 8, 2, -1],
  [9, 5, 6, 9, 6, 0, 0, 6, 2, -1],
  [1, 5, 8, 1, 8, 0, 5, 6, 8, 3, 8, 2, 6, 2, 8, -1],
  [1, 5, 6, 2, 1, 6, -1],
  [1, 3, 6, 1, 6, 10, 3, 8, 6, 5, 6, 9, 8, 9, 6, -1],
  [10, 1, 0, 10, 0, 6, 9, 5, 0, 5, 6, 0, -1],
  [0, 3, 8, 5, 6, 10, -1],
  [10, 5, 6, -1],
  [11, 5, 10, 7, 5, 11, -1],
  [11, 5, 10, 11, 7, 5, 8, 3, 0, -1],
  [5, 11, 7, 5, 10, 11, 1, 9, 0, -1],
  [10, 7, 5, 10, 11, 7, 9, 8, 1, 8, 3, 1, -1],
  [11, 1, 2, 11, 7, 1, 7, 5, 1, -1],
  [0, 8, 3, 1, 2, 7, 1, 7, 5, 7, 2, 11, -1],
  [9, 7, 5, 9, 2, 7, 9, 0, 2, 2, 11, 7, -1],
  [7, 5, 2, 7, 2, 11, 5, 9, 2, 3, 2, 8, 9, 8, 2, -1],
  [2, 5, 10, 2, 3, 5, 3, 7, 5, -1],
  [8, 2, 0, 8, 5, 2, 8, 7, 5, 10, 2, 5, -1],
  [9, 0, 1, 5, 10, 3, 5, 3, 7, 3, 10, 2, -1],
  [9, 8, 2, 9, 2, 1, 8, 7, 2, 10, 2, 5, 7, 5, 2, -1],
  [1, 3, 5, 3, 7, 5, -1],
  [0, 8, 7, 0, 7, 1, 1, 7, 5, -1],
  [9, 0, 3, 9, 3, 5, 5, 3, 7, -1],
  [9, 8, 7, 5, 9, 7, -1],
  [5, 8, 4, 5, 10, 8, 10, 11, 8, -1],
  [5, 0, 4, 5, 11, 0, 5, 10, 11, 11, 3, 0, -1],
  [0, 1, 9, 8, 4, 10, 8, 10, 11, 10, 4, 5, -1],
  [10, 11, 4, 10, 4, 5, 11, 3, 4, 9, 4, 1, 3, 1, 4, -1],
  [2, 5, 1, 2, 8, 5, 2, 11, 8, 4, 5, 8, -1],
  [0, 4, 11, 0, 11, 3, 4, 5, 11, 2, 11, 1, 5, 1, 11, -1],
  [0, 2, 5, 0, 5, 9, 2, 11, 5, 4, 5, 8, 11, 8, 5, -1],
  [9, 4, 5, 2, 11, 3, -1],
  [2, 5, 10, 3, 5, 2, 3, 4, 5, 3, 8, 4, -1],
  [5, 10, 2, 5, 2, 4, 4, 2, 0, -1],
  [3, 10, 2, 3, 5, 10, 3, 8, 5, 4, 5, 8, 0, 1, 9, -1],
  [5, 10, 2, 5, 2, 4, 1, 9, 2, 9, 4, 2, -1],
  [8, 4, 5, 8, 5, 3, 3, 5, 1, -1],
  [0, 4, 5, 1, 0, 5, -1],
  [8, 4, 5, 8, 5, 3, 9, 0, 5, 0, 3, 5, -1],
  [9, 4, 5, -1],
  [4, 11, 7, 4, 9, 11, 9, 10, 11, -1],
  [0, 8, 3, 4, 9, 7, 9, 11, 7, 9, 10, 11, -1],
  [1, 10, 11, 1, 11, 4, 1, 4, 0, 7, 4, 11, -1],
  [3, 1, 4, 3, 4, 8, 1, 10, 4, 7, 4, 11, 10, 11, 4, -1],
  [4, 11, 7, 9, 11, 4, 9, 2, 11, 9, 1, 2, -1],
  [9, 7, 4, 9, 11, 7, 9, 1, 11, 2, 11, 1, 0, 8, 3, -1],
  [11, 7, 4, 11, 4, 2, 2, 4, 0, -1],
  [11, 7, 4, 11, 4, 2, 8, 3, 4, 3, 2, 4, -1],
  [2, 9, 10, 2, 7, 9, 2, 3, 7, 7, 4, 9, -1],
  [9, 10, 7, 9, 7, 4, 10, 2, 7, 8, 7, 0, 2, 0, 7, -1],
  [3, 7, 10, 3, 10, 2, 7, 4, 10, 1, 10, 0, 4, 0, 10, -1],
  [1, 10, 2, 8, 7, 4, -1],
  [4, 9, 1, 4, 1, 7, 7, 1, 3, -1],
  [4, 9, 1, 4, 1, 7, 0, 8, 1, 8, 7, 1, -1],
  [4, 0, 3, 7, 4, 3, -1],
  [4, 8, 7, -1],
  [9, 10, 8, 10, 11, 8, -1],
  [3, 0, 9, 3, 9, 11, 11, 9, 10, -1],
  [0, 1, 10, 0, 10, 8, 8, 10, 11, -1],
  [3, 1, 10, 11, 3, 10, -1],
  [1, 2, 11, 1, 11, 9, 9, 11, 8, -1],
  [3, 0, 9, 3, 9, 11, 1, 2, 9, 2, 11, 9, -1],
  [0, 2, 11, 8, 0, 11, -1],
  [3, 2, 11, -1],
  [2, 3, 8, 2, 8, 10, 10, 8, 9, -1],
  [9, 10, 2, 0, 9, 2, -1],
  [2, 3, 8, 2, 8, 10, 0, 1, 8, 1, 10, 8, -1],
  [1, 10, 2, -1],
  [1, 3, 8, 9, 1, 8, -1],
  [0, 9, 1, -1],
  [0, 3, 8, -1],
  [-1],
];

// Edge endpoint corner offsets [c0, c1]
const EDGE_CORNERS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

function plddtToRgb(plddt: number): [number, number, number] {
  if (plddt >= 90) return [0 / 255, 83 / 255, 214 / 255];
  if (plddt >= 70) return [101 / 255, 203 / 255, 243 / 255];
  if (plddt >= 50) return [255 / 255, 219 / 255, 19 / 255];
  return [239 / 255, 88 / 255, 52 / 255];
}

function taubinSmooth(
  verts: Float32Array,
  indices: Uint32Array,
  iterations: number
): void {
  if (iterations <= 0) return;
  const vCount = verts.length / 3;
  // Build flat CSR-style neighbor counts and lists
  const deg = new Int32Array(vCount);
  const tCount = indices.length;
  for (let i = 0; i < tCount; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    deg[a] += 2;
    deg[b] += 2;
    deg[c] += 2;
  }

  const offsets = new Int32Array(vCount + 1);
  for (let i = 0; i < vCount; i++) offsets[i + 1] = offsets[i] + deg[i];
  const neighbors = new Int32Array(offsets[vCount]);
  const cursor = new Int32Array(offsets);

  for (let i = 0; i < tCount; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    neighbors[cursor[a]++] = b;
    neighbors[cursor[a]++] = c;
    neighbors[cursor[b]++] = a;
    neighbors[cursor[b]++] = c;
    neighbors[cursor[c]++] = a;
    neighbors[cursor[c]++] = b;
  }

  const tmp = new Float32Array(verts.length);
  const lambda = 0.5;
  const mu = -0.53;

  const step = (factor: number) => {
    for (let v = 0; v < vCount; v++) {
      const start = offsets[v];
      const end = offsets[v + 1];
      const count = end - start;
      if (count === 0) {
        tmp[v * 3] = verts[v * 3];
        tmp[v * 3 + 1] = verts[v * 3 + 1];
        tmp[v * 3 + 2] = verts[v * 3 + 2];
        continue;
      }
      let sx = 0,
        sy = 0,
        sz = 0;
      for (let k = start; k < end; k++) {
        const nb = neighbors[k] * 3;
        sx += verts[nb];
        sy += verts[nb + 1];
        sz += verts[nb + 2];
      }
      const inv = 1 / count;
      const vx = verts[v * 3];
      const vy = verts[v * 3 + 1];
      const vz = verts[v * 3 + 2];
      tmp[v * 3] = vx + factor * (sx * inv - vx);
      tmp[v * 3 + 1] = vy + factor * (sy * inv - vy);
      tmp[v * 3 + 2] = vz + factor * (sz * inv - vz);
    }
    verts.set(tmp);
  };

  for (let iter = 0; iter < iterations; iter++) {
    step(lambda);
    step(mu);
  }
}

function keepLargestComponent(
  positions: Float32Array<ArrayBuffer>,
  colors: Float32Array<ArrayBuffer>,
  indices: Uint32Array<ArrayBuffer>
): {
  positions: Float32Array<ArrayBuffer>;
  colors: Float32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
} {
  const vCount = positions.length / 3;
  const adj: number[][] = Array.from({ length: vCount }, () => []);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    adj[a].push(b, c);
    adj[b].push(a, c);
    adj[c].push(a, b);
  }

  const compOf = new Int32Array(vCount).fill(-1);
  const compSizes: number[] = [];
  let compId = 0;
  const queue: number[] = [];

  for (let v = 0; v < vCount; v++) {
    if (compOf[v] !== -1 || adj[v].length === 0) continue;
    let size = 0;
    compOf[v] = compId;
    queue.length = 0;
    queue.push(v);
    let head = 0;
    while (head < queue.length) {
      const curr = queue[head++];
      size++;
      const nbs = adj[curr];
      for (let k = 0; k < nbs.length; k++) {
        const nb = nbs[k];
        if (compOf[nb] === -1) {
          compOf[nb] = compId;
          queue.push(nb);
        }
      }
    }
    compSizes.push(size);
    compId++;
  }

  if (compSizes.length <= 1) {
    return { positions, colors, indices };
  }

  let bestComp = 0;
  for (let i = 1; i < compSizes.length; i++) {
    if (compSizes[i] > compSizes[bestComp]) bestComp = i;
  }

  const remap = new Int32Array(vCount).fill(-1);
  const newPos: number[] = [];
  const newCol: number[] = [];
  const newIdx: number[] = [];

  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    if (compOf[a] !== bestComp) continue;
    const tri = [a, indices[i + 1], indices[i + 2]];
    for (const v of tri) {
      if (remap[v] === -1) {
        remap[v] = newPos.length / 3;
        newPos.push(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]);
        newCol.push(colors[v * 3], colors[v * 3 + 1], colors[v * 3 + 2]);
      }
      newIdx.push(remap[v]);
    }
  }

  return {
    positions: new Float32Array(newPos),
    colors: new Float32Array(newCol),
    indices: new Uint32Array(newIdx),
  };
}

function computeNormalsAndEnsureOutward(
  positions: Float32Array<ArrayBuffer>,
  indices: Uint32Array<ArrayBuffer>
): Float32Array<ArrayBuffer> {
  // Check signed volume: if < 0, flip winding so mesh is strictly outward-oriented
  let signedVol6 = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3;
    const ib = indices[i + 1] * 3;
    const ic = indices[i + 2] * 3;
    const ax = positions[ia],
      ay = positions[ia + 1],
      az = positions[ia + 2];
    const bx = positions[ib],
      by = positions[ib + 1],
      bz = positions[ib + 2];
    const cx = positions[ic],
      cy = positions[ic + 1],
      cz = positions[ic + 2];

    signedVol6 +=
      ax * (by * cz - bz * cy) +
      ay * (bz * cx - bx * cz) +
      az * (bx * cy - by * cx);
  }

  if (signedVol6 < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const tmp = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = tmp;
    }
  }

  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3;
    const ib = indices[i + 1] * 3;
    const ic = indices[i + 2] * 3;

    const abx = positions[ib] - positions[ia];
    const aby = positions[ib + 1] - positions[ia + 1];
    const abz = positions[ib + 2] - positions[ia + 2];

    const acx = positions[ic] - positions[ia];
    const acy = positions[ic + 1] - positions[ia + 1];
    const acz = positions[ic + 2] - positions[ia + 2];

    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;

    normals[ia] += nx;
    normals[ia + 1] += ny;
    normals[ia + 2] += nz;
    normals[ib] += nx;
    normals[ib + 1] += ny;
    normals[ib + 2] += nz;
    normals[ic] += nx;
    normals[ic + 1] += ny;
    normals[ic + 2] += nz;
  }

  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= len;
    normals[i + 1] /= len;
    normals[i + 2] /= len;
  }

  return normals;
}

self.onmessage = (event: MessageEvent<SurfaceWorkerInput>) => {
  const {
    atoms,
    atomColors,
    resolution,
    smoothingIterations,
    wallBoostMm,
    probeRadiusA,
    targetMaxDimensionMm,
    fixedScaleMmPerA,
    colorMode,
    solidColorRgb,
    keepLargestComponentOnly,
  } = event.data;

  const atomCount = atoms.length / 5;
  if (atomCount === 0) {
    self.postMessage({ error: 'Nenhum átomo disponível para construir a superfície.' });
    return;
  }

  self.postMessage({ progress: 10, stageLabel: 'Calculando limites moleculares...' });

  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

  for (let i = 0; i < atomCount; i++) {
    const o = i * 5;
    const x = atoms[o];
    const y = atoms[o + 1];
    const z = atoms[o + 2];
    const r = atoms[o + 3] + probeRadiusA;
    if (x - r < minX) minX = x - r;
    if (y - r < minY) minY = y - r;
    if (z - r < minZ) minZ = z - r;
    if (x + r > maxX) maxX = x + r;
    if (y + r > maxY) maxY = y + r;
    if (z + r > maxZ) maxZ = z + r;
  }

  const origSizeX = Math.max(maxX - minX, 1);
  const origSizeY = Math.max(maxY - minY, 1);
  const origSizeZ = Math.max(maxZ - minZ, 1);
  const maxSpanA = Math.max(origSizeX, origSizeY, origSizeZ);

  // Convert millimeter wall boost into Angstroms using approximate or fixed scale
  const approxScale =
    fixedScaleMmPerA && fixedScaleMmPerA > 0
      ? fixedScaleMmPerA
      : targetMaxDimensionMm / maxSpanA;
  const boostA = wallBoostMm > 0 ? wallBoostMm / approxScale : 0;

  // Pad grid by 3 voxels on every boundary so the surface is strictly closed inside the box
  const padVoxels = 3;
  const effectiveMarginA = probeRadiusA + boostA + 1.5;
  minX -= effectiveMarginA;
  minY -= effectiveMarginA;
  minZ -= effectiveMarginA;
  maxX += effectiveMarginA;
  maxY += effectiveMarginA;
  maxZ += effectiveMarginA;

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const spanZ = maxZ - minZ;
  const maxSpanPadded = Math.max(spanX, spanY, spanZ);

  const voxelSize = maxSpanPadded / Math.max(resolution - padVoxels * 2, 24);
  const nx = Math.max(Math.ceil(spanX / voxelSize) + 2, 16);
  const ny = Math.max(Math.ceil(spanY / voxelSize) + 2, 16);
  const nz = Math.max(Math.ceil(spanZ / voxelSize) + 2, 16);

  const totalVoxels = nx * ny * nz;
  const field = new Float32Array(totalVoxels);
  const bestContrib = new Float32Array(totalVoxels);
  const nearestPlddt = new Float32Array(totalVoxels);
  const nearestAtomIdx = new Int32Array(totalVoxels).fill(-1);

  self.postMessage({ progress: 25, stageLabel: 'Construindo campo volumétrico molecular...' });

  const strideY = nx;
  const strideZ = nx * ny;

  // Gaussian molecular density field: sum_i exp(-blobby * (d^2 / R_i^2 - 1)) >= 1.0
  // Using smooth metaball kernel: density = sum_i (1 - (d / R_cutoff)^2)^2 * scale
  // At d = R_eff, single atom contribution equals isoLevel = 1.0!
  // Smooth polynomial kernel f(d) = ((R_cut^2 - d^2) / (R_cut^2 - R_eff^2))^2 -> f(R_eff) = 1.0, f(R_cut) = 0.0
  for (let i = 0; i < atomCount; i++) {
    const o = i * 5;
    const ax = atoms[o];
    const ay = atoms[o + 1];
    const az = atoms[o + 2];
    const rEff = atoms[o + 3] + probeRadiusA * 0.55 + boostA * 0.5;
    const rCut = rEff * 1.48;
    const rEff2 = rEff * rEff;
    const rCut2 = rCut * rCut;
    const invDenom = 1 / Math.max(rCut2 - rEff2, 1e-4);
    const plddt = atoms[o + 4];

    const gx0 = Math.max(1, Math.floor((ax - rCut - minX) / voxelSize));
    const gx1 = Math.min(nx - 2, Math.ceil((ax + rCut - minX) / voxelSize));
    const gy0 = Math.max(1, Math.floor((ay - rCut - minY) / voxelSize));
    const gy1 = Math.min(ny - 2, Math.ceil((ay + rCut - minY) / voxelSize));
    const gz0 = Math.max(1, Math.floor((az - rCut - minZ) / voxelSize));
    const gz1 = Math.min(nz - 2, Math.ceil((az + rCut - minZ) / voxelSize));

    for (let iz = gz0; iz <= gz1; iz++) {
      const dz = minZ + iz * voxelSize - az;
      const dz2 = dz * dz;
      const zOff = iz * strideZ;
      for (let iy = gy0; iy <= gy1; iy++) {
        const dy = minY + iy * voxelSize - ay;
        const dyz2 = dz2 + dy * dy;
        if (dyz2 >= rCut2) continue;
        const yOff = zOff + iy * strideY;
        for (let ix = gx0; ix <= gx1; ix++) {
          const dx = minX + ix * voxelSize - ax;
          const d2 = dyz2 + dx * dx;
          if (d2 >= rCut2) continue;
          const t = (rCut2 - d2) * invDenom;
          const contrib = t * t;
          const idx = yOff + ix;
          field[idx] += contrib;
          if (contrib > bestContrib[idx]) {
            bestContrib[idx] = contrib;
            nearestPlddt[idx] = plddt;
            nearestAtomIdx[idx] = i;
          }
        }
      }
    }
  }

  self.postMessage({ progress: 55, stageLabel: 'Extraindo isosuperfície (Marching Cubes)...' });

  const isoLevel = 1.0;

  // Shared edge vertex cache for watertight crack-free topology
  const edgeX = new Int32Array(totalVoxels).fill(-1);
  const edgeY = new Int32Array(totalVoxels).fill(-1);
  const edgeZ = new Int32Array(totalVoxels).fill(-1);

  const vertPositions: number[] = [];
  const vertColors: number[] = [];
  const triIndices: number[] = [];

  const getOrCreateEdgeVertex = (
    ix0: number,
    iy0: number,
    iz0: number,
    ix1: number,
    iy1: number,
    iz1: number,
    axis: 0 | 1 | 2,
    edgeGridIdx: number
  ): number => {
    const cache = axis === 0 ? edgeX : axis === 1 ? edgeY : edgeZ;
    const existing = cache[edgeGridIdx];
    if (existing !== -1) return existing;

    const i0 = iz0 * strideZ + iy0 * strideY + ix0;
    const i1 = iz1 * strideZ + iy1 * strideY + ix1;
    const v0 = field[i0];
    const v1 = field[i1];

    const denom = v1 - v0;
    const mu = Math.abs(denom) < 1e-6 ? 0.5 : (isoLevel - v0) / denom;
    const t = Math.max(0, Math.min(1, mu));

    const px = minX + (ix0 + t * (ix1 - ix0)) * voxelSize;
    const py = minY + (iy0 + t * (iy1 - iy0)) * voxelSize;
    const pz = minZ + (iz0 + t * (iz1 - iz0)) * voxelSize;

    const vertId = vertPositions.length / 3;
    vertPositions.push(px, py, pz);

    if (colorMode === 'solid') {
      vertColors.push(solidColorRgb[0], solidColorRgb[1], solidColorRgb[2]);
    } else if (colorMode === 'cpk' && atomColors) {
      const atomIdx =
        bestContrib[i0] >= bestContrib[i1] ? nearestAtomIdx[i0] : nearestAtomIdx[i1];
      if (atomIdx >= 0) {
        const cOff = atomIdx * 3;
        vertColors.push(atomColors[cOff], atomColors[cOff + 1], atomColors[cOff + 2]);
      } else {
        vertColors.push(solidColorRgb[0], solidColorRgb[1], solidColorRgb[2]);
      }
    } else {
      const p0 = nearestPlddt[i0];
      const p1 = nearestPlddt[i1];
      const plddtVal = bestContrib[i0] >= bestContrib[i1] ? p0 : p1;
      const [r, g, b] = plddtToRgb(plddtVal);
      vertColors.push(r, g, b);
    }

    cache[edgeGridIdx] = vertId;
    return vertId;
  };

  const cVals = new Float32Array(8);
  const edgeVerts = new Int32Array(12);

  for (let iz = 0; iz < nz - 1; iz++) {
    const z0 = iz * strideZ;
    const z1 = z0 + strideZ;
    for (let iy = 0; iy < ny - 1; iy++) {
      const y0 = iy * strideY;
      const y1 = y0 + strideY;
      for (let ix = 0; ix < nx - 1; ix++) {
        const idx0 = z0 + y0 + ix;
        const idx1 = idx0 + 1;
        const idx2 = z1 + y0 + ix + 1;
        const idx3 = z1 + y0 + ix;
        const idx4 = z0 + y1 + ix;
        const idx5 = idx4 + 1;
        const idx6 = z1 + y1 + ix + 1;
        const idx7 = z1 + y1 + ix;

        cVals[0] = field[idx0];
        cVals[1] = field[idx1];
        cVals[2] = field[idx2];
        cVals[3] = field[idx3];
        cVals[4] = field[idx4];
        cVals[5] = field[idx5];
        cVals[6] = field[idx6];
        cVals[7] = field[idx7];

        let cubeIndex = 0;
        if (cVals[0] >= isoLevel) cubeIndex |= 1;
        if (cVals[1] >= isoLevel) cubeIndex |= 2;
        if (cVals[2] >= isoLevel) cubeIndex |= 4;
        if (cVals[3] >= isoLevel) cubeIndex |= 8;
        if (cVals[4] >= isoLevel) cubeIndex |= 16;
        if (cVals[5] >= isoLevel) cubeIndex |= 32;
        if (cVals[6] >= isoLevel) cubeIndex |= 64;
        if (cVals[7] >= isoLevel) cubeIndex |= 128;

        const edgeMask = EDGE_TABLE[cubeIndex];
        if (edgeMask === 0) continue;

        if (edgeMask & 1) edgeVerts[0] = getOrCreateEdgeVertex(ix, iy, iz, ix + 1, iy, iz, 0, idx0);
        if (edgeMask & 2) edgeVerts[1] = getOrCreateEdgeVertex(ix + 1, iy, iz, ix + 1, iy, iz + 1, 2, idx1);
        if (edgeMask & 4) edgeVerts[2] = getOrCreateEdgeVertex(ix, iy, iz + 1, ix + 1, iy, iz + 1, 0, idx3);
        if (edgeMask & 8) edgeVerts[3] = getOrCreateEdgeVertex(ix, iy, iz, ix, iy, iz + 1, 2, idx0);

        if (edgeMask & 16) edgeVerts[4] = getOrCreateEdgeVertex(ix, iy + 1, iz, ix + 1, iy + 1, iz, 0, idx4);
        if (edgeMask & 32) edgeVerts[5] = getOrCreateEdgeVertex(ix + 1, iy + 1, iz, ix + 1, iy + 1, iz + 1, 2, idx5);
        if (edgeMask & 64) edgeVerts[6] = getOrCreateEdgeVertex(ix, iy + 1, iz + 1, ix + 1, iy + 1, iz + 1, 0, idx7);
        if (edgeMask & 128) edgeVerts[7] = getOrCreateEdgeVertex(ix, iy + 1, iz, ix, iy + 1, iz + 1, 2, idx4);

        if (edgeMask & 256) edgeVerts[8] = getOrCreateEdgeVertex(ix, iy, iz, ix, iy + 1, iz, 1, idx0);
        if (edgeMask & 512) edgeVerts[9] = getOrCreateEdgeVertex(ix + 1, iy, iz, ix + 1, iy + 1, iz, 1, idx1);
        if (edgeMask & 1024) edgeVerts[10] = getOrCreateEdgeVertex(ix + 1, iy, iz + 1, ix + 1, iy + 1, iz + 1, 1, idx2);
        if (edgeMask & 2048) edgeVerts[11] = getOrCreateEdgeVertex(ix, iy, iz + 1, ix, iy + 1, iz + 1, 1, idx3);

        const tris = TRI_TABLE[cubeIndex];
        for (let t = 0; tris[t] !== -1; t += 3) {
          triIndices.push(
            edgeVerts[tris[t]],
            edgeVerts[tris[t + 1]],
            edgeVerts[tris[t + 2]]
          );
        }
      }
    }
  }

  if (triIndices.length === 0) {
    self.postMessage({ error: 'A isosuperfície resultante está vazia. Ajuste os parâmetros ou limiar pLDDT.' });
    return;
  }

  let positions = new Float32Array(vertPositions);
  let colors = new Float32Array(vertColors);
  let indices = new Uint32Array(triIndices);

  if (keepLargestComponentOnly) {
    self.postMessage({ progress: 72, stageLabel: 'Filtrando fragmentos isolados...' });
    const pruned = keepLargestComponent(positions, colors, indices);
    positions = pruned.positions;
    colors = pruned.colors;
    indices = pruned.indices;
  }

  if (smoothingIterations > 0) {
    self.postMessage({ progress: 82, stageLabel: 'Aplicando suavização Taubin preservando volume...' });
    taubinSmooth(positions, indices, smoothingIterations);
  }

  self.postMessage({ progress: 92, stageLabel: 'Normalizando dimensões em milímetros...' });

  // Measure extracted Angstrom bounds, center, and scale to targetMaxDimensionMm
  let bMinX = Infinity,
    bMinY = Infinity,
    bMinZ = Infinity;
  let bMaxX = -Infinity,
    bMaxY = -Infinity,
    bMaxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i],
      y = positions[i + 1],
      z = positions[i + 2];
    if (x < bMinX) bMinX = x;
    if (y < bMinY) bMinY = y;
    if (z < bMinZ) bMinZ = z;
    if (x > bMaxX) bMaxX = x;
    if (y > bMaxY) bMaxY = y;
    if (z > bMaxZ) bMaxZ = z;
  }

  const cx = (bMinX + bMaxX) / 2;
  const cy = (bMinY + bMaxY) / 2;
  const cz = (bMinZ + bMaxZ) / 2;
  const sxA = Math.max(bMaxX - bMinX, 1e-4);
  const syA = Math.max(bMaxY - bMinY, 1e-4);
  const szA = Math.max(bMaxZ - bMinZ, 1e-4);
  const maxDimA = Math.max(sxA, syA, szA);
  const scaleFactorMmPerA =
    fixedScaleMmPerA && fixedScaleMmPerA > 0
      ? fixedScaleMmPerA
      : targetMaxDimensionMm / maxDimA;

  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = (positions[i] - cx) * scaleFactorMmPerA;
    positions[i + 1] = (positions[i + 1] - cy) * scaleFactorMmPerA;
    positions[i + 2] = (positions[i + 2] - cz) * scaleFactorMmPerA;
  }

  const normals = computeNormalsAndEnsureOutward(positions, indices);

  const output: SurfaceWorkerOutput = {
    positions,
    normals,
    colors,
    indices,
    scaleFactorMmPerA,
    originalSizeA: [sxA, syA, szA],
  };

  self.postMessage(
    { done: true, result: output },
    [positions.buffer, normals.buffer, colors.buffer, indices.buffer]
  );
};
