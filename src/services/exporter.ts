import * as THREE from 'three';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import {
  getRepresentationMeta,
  type MeshIntegrityReport,
  type MoleculeRecord,
  type MoleculeRepresentationMode,
  type MoleculeSettings,
} from '../types/molecule';

export function buildMoleculeStlFilename(
  molecule: MoleculeRecord,
  mode: MoleculeRepresentationMode,
  targetMaxDimensionMm: number
): string {
  const prefix = molecule.cid ? `CID${molecule.cid}` : 'MOL';
  const safeName = (molecule.name || 'Molecula')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .slice(0, 28);
  const repLabel = getRepresentationMeta(mode).fileTag;
  return `${prefix}_${safeName}_${repLabel}_${Math.round(targetMaxDimensionMm)}mm.stl`;
}

export function exportPreparedStl(
  preparedGeometry: THREE.BufferGeometry,
  filename: string
): { byteLength: number } {
  const exporter = new STLExporter();

  const exportGeo = preparedGeometry.clone();

  // Orient from Three.js (+Y up) to standard 3D slicer (+Z up) and rest bottom on Z=0 centered in X/Y
  exportGeo.rotateX(Math.PI / 2);
  exportGeo.computeBoundingBox();
  const box = exportGeo.boundingBox!;
  const center = new THREE.Vector3();
  box.getCenter(center);
  exportGeo.translate(-center.x, -center.y, -box.min.z);
  exportGeo.computeVertexNormals();

  const tempMat = new THREE.MeshBasicMaterial();
  const exportMesh = new THREE.Mesh(exportGeo, tempMat);
  exportMesh.updateMatrixWorld(true);

  const buffer = exporter.parse(exportMesh, { binary: true }) as DataView;

  exportGeo.dispose();
  tempMat.dispose();

  const blob = new Blob([buffer.buffer as ArrayBuffer], {
    type: 'application/octet-stream',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  return { byteLength: buffer.byteLength };
}

export interface MoleculeReportPayload {
  aplicacao: string;
  dataProcessamentoIso: string;
  arquivoStlPrevisto: string;
  molecula: {
    nome: string;
    nomePortugues?: string | null;
    cid: number | null;
    ccdId: string | null;
    formulaMolecular: string;
    massaMolar: string;
    iupacName: string;
    inChiKey: string;
    descricaoPtBr?: string | null;
    origemCoordenadas3D: string;
    urlObtencao: string;
    atomos: number;
    ligacoes: number;
  };
  representacaoEPreparacao: {
    formatoSelecionado: string;
    modoColoracao: string;
    parametrosGeracao: Record<string, number | string | boolean>;
    dimensaoAlvoMaiorEixoMm: number;
    espessuraMinimaConfiguradaMm: number;
    manterApenasMaiorComponente: boolean;
    dimensoesFinaisMm: { x: number; y: number; z: number };
    dimensoesOriginaisAngstrom: { x: number; y: number; z: number };
    fatorEscalaMmPorAngstrom: number;
  };
  integridadeMalha: {
    statusGeral: string;
    malhaFechadaWatertight: boolean;
    arestasAbertas: number;
    arestasNaoManifold: number;
    triangulos: number;
    vertices: number;
    volumeAssinadoMm3: number;
    componentesConexos: number;
    verificacoes: Array<{ item: string; status: string; detalhe: string }>;
  };
}

function getGenerationParamsForReport(
  settings: MoleculeSettings
): Record<string, number | string | boolean> {
  switch (settings.representationMode) {
    case 'ball_and_stick':
      return {
        escalaEsferas: settings.ballAndStick.atomScale,
        diametroVaretasMm: settings.ballAndStick.stickDiameterMm,
        incluirHidrogenios: settings.ballAndStick.includeHydrogens,
      };
    case 'stick':
      return {
        diametroBastoesMm: settings.stick.stickDiameterMm,
        incluirHidrogenios: settings.stick.includeHydrogens,
      };
    case 'space_filling':
      return {
        escalaRaioVanDerWaals: settings.spaceFilling.vdwScale,
        incluirHidrogenios: settings.spaceFilling.includeHydrogens,
      };
    case 'surface':
    default:
      return {
        resolucaoVolumetricaVoxels: settings.surface.resolution,
        suavizacaoTaubinIteracoes: settings.surface.smoothingIterations,
        reforcoParedeMm: settings.surface.wallBoostMm,
        incluirHidrogenios: settings.surface.includeHydrogens,
      };
  }
}

export function buildMoleculeReportData(params: {
  molecule: MoleculeRecord;
  settings: MoleculeSettings;
  integrity: MeshIntegrityReport;
}): MoleculeReportPayload {
  const { molecule, settings, integrity } = params;
  const repMeta = getRepresentationMeta(settings.representationMode);

  return {
    aplicacao: 'PubChem2STL — Gerador de Modelos Moleculares para Impressão 3D',
    dataProcessamentoIso: new Date().toISOString(),
    arquivoStlPrevisto: buildMoleculeStlFilename(
      molecule,
      settings.representationMode,
      settings.print.targetMaxDimensionMm
    ),
    molecula: {
      nome: molecule.name,
      nomePortugues: molecule.namePt ?? null,
      cid: molecule.cid,
      ccdId: molecule.ccdId ?? null,
      formulaMolecular: molecule.molecularFormula,
      massaMolar: molecule.molecularWeight,
      iupacName: molecule.iupacName || 'Não informado',
      inChiKey: molecule.inChiKey || 'Não informado',
      descricaoPtBr: molecule.shortDescription ?? null,
      origemCoordenadas3D: molecule.sourceLabel,
      urlObtencao: molecule.coordinateSourceUrl,
      atomos: molecule.atoms.length,
      ligacoes: molecule.bonds.length,
    },
    representacaoEPreparacao: {
      formatoSelecionado: repMeta.label,
      modoColoracao:
        settings.colorMode === 'cpk'
          ? 'CPK por elemento'
          : `Filamento sólido (${settings.solidColorHex})`,
      parametrosGeracao: getGenerationParamsForReport(settings),
      dimensaoAlvoMaiorEixoMm: settings.print.targetMaxDimensionMm,
      espessuraMinimaConfiguradaMm: settings.print.minThicknessMm,
      manterApenasMaiorComponente: settings.print.keepLargestComponentOnly,
      dimensoesFinaisMm: integrity.dimensionsMm,
      dimensoesOriginaisAngstrom: integrity.originalDimensionsA,
      fatorEscalaMmPorAngstrom: Number(integrity.scaleFactorMmPerA.toFixed(5)),
    },
    integridadeMalha: {
      statusGeral: integrity.overallStatus,
      malhaFechadaWatertight: integrity.isWatertight,
      arestasAbertas: integrity.boundaryEdges,
      arestasNaoManifold: integrity.nonManifoldEdges,
      triangulos: integrity.triangleCount,
      vertices: integrity.vertexCount,
      volumeAssinadoMm3: Number(integrity.signedVolumeMm3.toFixed(2)),
      componentesConexos: integrity.connectedComponents,
      verificacoes: integrity.checks.map((c) => ({
        item: c.label,
        status: c.status,
        detalhe: c.detail,
      })),
    },
  };
}

export function downloadMoleculeTechnicalReport(
  report: MoleculeReportPayload,
  format: 'txt' | 'json'
): void {
  const baseName = report.arquivoStlPrevisto.replace(/\.stl$/i, '');
  const content =
    format === 'json'
      ? JSON.stringify(report, null, 2)
      : [
          '====================================================================',
          'PUBCHEM2STL — FICHA TÉCNICA DE REPRODUTIBILIDADE CIENTÍFICA',
          '====================================================================',
          `Data de processamento:       ${report.dataProcessamentoIso}`,
          `Arquivo STL associado:       ${report.arquivoStlPrevisto}`,
          '',
          '1. IDENTIFICAÇÃO DA MOLÉCULA (PUBCHEM)',
          `   Nome (PubChem):            ${report.molecula.nome}`,
          ...(report.molecula.nomePortugues
            ? [`   Nome (Português BR):      ${report.molecula.nomePortugues}`]
            : []),
          `   PubChem CID / CCD:         ${report.molecula.cid ?? 'Local'}${report.molecula.ccdId ? ` · ${report.molecula.ccdId}` : ''}`,
          `   Fórmula / Massa Molar:     ${report.molecula.formulaMolecular} · ${report.molecula.massaMolar}`,
          `   InChIKey:                  ${report.molecula.inChiKey}`,
          ...(report.molecula.descricaoPtBr
            ? [`   Descrição (PT-BR):         ${report.molecula.descricaoPtBr}`]
            : []),
          `   Átomos / Ligações:         ${report.molecula.atomos} / ${report.molecula.ligacoes}`,
          `   Origem 3D:                 ${report.molecula.origemCoordenadas3D}`,
          `   URL de obtenção:           ${report.molecula.urlObtencao}`,
          '',
          '2. REPRESENTAÇÃO E PREPARAÇÃO PARA IMPRESSÃO',
          `   Formato:                   ${report.representacaoEPreparacao.formatoSelecionado}`,
          `   Coloração:                 ${report.representacaoEPreparacao.modoColoracao}`,
          ...Object.entries(report.representacaoEPreparacao.parametrosGeracao).map(
            ([k, v]) => `   - ${k}: ${String(v)}`
          ),
          `   Maior eixo alvo:           ${report.representacaoEPreparacao.dimensaoAlvoMaiorEixoMm} mm`,
          `   Escala aplicada:           ${report.representacaoEPreparacao.fatorEscalaMmPorAngstrom} mm/Å`,
          `   Dimensões finais (mm):     ${report.representacaoEPreparacao.dimensoesFinaisMm.x} × ${report.representacaoEPreparacao.dimensoesFinaisMm.y} × ${report.representacaoEPreparacao.dimensoesFinaisMm.z} mm`,
          `   Espessura mínima config.:  ${report.representacaoEPreparacao.espessuraMinimaConfiguradaMm} mm`,
          '',
          '3. INTEGRIDADE DA MALHA',
          `   Status geral:              ${report.integridadeMalha.statusGeral.toUpperCase()}`,
          `   Malha fechada:             ${report.integridadeMalha.malhaFechadaWatertight ? 'Sim' : 'Não'}`,
          `   Triângulos / Vértices:     ${report.integridadeMalha.triangulos} / ${report.integridadeMalha.vertices}`,
          `   Volume assinado:           ${report.integridadeMalha.volumeAssinadoMm3} mm³`,
          `   Componentes conexos:       ${report.integridadeMalha.componentesConexos}`,
          ...report.integridadeMalha.verificacoes.map(
            (v) => `   [${v.status.toUpperCase()}] ${v.item}: ${v.detalhe}`
          ),
          '====================================================================',
        ].join('\n');

  const mime =
    format === 'json'
      ? 'application/json;charset=utf-8'
      : 'text/plain;charset=utf-8';
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${baseName}_ficha_tecnica.${format}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
