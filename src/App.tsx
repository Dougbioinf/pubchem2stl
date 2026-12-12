import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCode2,
  FileText,
  FlaskConical,
  Info,
  Search,
  Upload,
  XCircle,
} from 'lucide-react';
import { MoleculeViewport3D } from './components/MoleculeViewport3D';
import { StlExportModal } from './components/StlExportModal';
import {
  buildMoleculeGeometryAsync,
  cancelActiveMoleculeBuild,
} from './geometry/moleculeBuilder';
import {
  buildMoleculeReportData,
  buildMoleculeStlFilename,
  downloadMoleculeTechnicalReport,
  exportPreparedStl,
} from './services/exporter';
import {
  EXAMPLE_LIGANDS,
  fetchPubChemLigand,
  parseManualLigandSdf,
  PubChemFetchError,
} from './services/pubchem';
import {
  getRepresentationMeta,
  REPRESENTATION_MODES,
  type MeshIntegrityReport,
  type MoleculeRecord,
  type MoleculeSettings,
} from './types/molecule';

export default function App() {
  // 1. Molecule acquisition state (PubChem / local SDF)
  const [queryInput, setQueryInput] = useState('isoniazida');
  const [molecule, setMolecule] = useState<MoleculeRecord | null>(null);
  const [isLoadingMolecule, setIsLoadingMolecule] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // 3. Representation & Print Preparation state
  const [settings, setSettings] = useState<MoleculeSettings>({
    representationMode: 'ball_and_stick',
    colorMode: 'cpk',
    solidColorHex: '#F59E0B',
    ballAndStick: {
      atomScale: 1.0,
      stickDiameterMm: 2.6,
      includeHydrogens: false,
    },
    stick: {
      stickDiameterMm: 2.0,
      includeHydrogens: false,
    },
    spaceFilling: {
      vdwScale: 1.0,
      includeHydrogens: true,
    },
    surface: {
      resolution: 64,
      smoothingIterations: 4,
      wallBoostMm: 0.7,
      includeHydrogens: false,
    },
    print: {
      targetMaxDimensionMm: 65,
      minThicknessMm: 1.6,
      keepLargestComponentOnly: true,
    },
  });

  // Built geometries & validation report
  const [preparedGeometry, setPreparedGeometry] = useState<THREE.BufferGeometry | null>(null);
  const [originalGeometryA, setOriginalGeometryA] = useState<THREE.BufferGeometry | null>(null);
  const [integrityReport, setIntegrityReport] = useState<MeshIntegrityReport | null>(null);
  const [isGeometryBuilding, setIsGeometryBuilding] = useState(false);
  const [buildProgress, setBuildProgress] = useState(0);
  const [buildLabel, setBuildLabel] = useState('');
  const [exportModalOpen, setExportModalOpen] = useState(false);

  const prevGeosRef = useRef<{
    prep: THREE.BufferGeometry | null;
    orig: THREE.BufferGeometry | null;
  }>({ prep: null, orig: null });

  const disposePreviousGeometries = useCallback(() => {
    if (prevGeosRef.current.prep) prevGeosRef.current.prep.dispose();
    if (prevGeosRef.current.orig) prevGeosRef.current.orig.dispose();
    prevGeosRef.current = { prep: null, orig: null };
  }, []);

  useEffect(() => {
    return () => {
      cancelActiveMoleculeBuild();
      disposePreviousGeometries();
    };
  }, [disposePreviousGeometries]);

  const loadFromPubChem = useCallback(async (rawQuery: string) => {
    const clean = rawQuery.trim();
    setQueryInput(clean);
    setErrorMessage(null);
    setStatusMessage(null);
    setIsLoadingMolecule(true);

    try {
      const record = await fetchPubChemLigand(clean);
      setMolecule(record);
      const displayTitle = record.namePt || record.name;
      setStatusMessage(
        `${displayTitle}${record.cid ? ` (CID ${record.cid})` : ''} carregada (${record.atoms.length} átomos, ${record.bonds.length} ligações).`
      );
    } catch (err) {
      if (err instanceof PubChemFetchError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Erro inesperado ao consultar o PubChem.'
        );
      }
    } finally {
      setIsLoadingMolecule(false);
    }
  }, []);

  const handleManualFileUpload = useCallback(async (file: File) => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsLoadingMolecule(true);
    try {
      const text = await file.text();
      const record = parseManualLigandSdf(text, file.name);
      setMolecule(record);
      setStatusMessage(
        `Arquivo "${file.name}" carregado (${record.atoms.length} átomos).`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível interpretar o arquivo SDF/MOL enviado.'
      );
    } finally {
      setIsLoadingMolecule(false);
    }
  }, []);

  // Load isoniazida automatically on startup
  useEffect(() => {
    void loadFromPubChem('isoniazida');
  }, [loadFromPubChem]);

  // Rebuild 3D geometry & validate mesh whenever molecule or print settings change
  useEffect(() => {
    if (!molecule) return;

    let cancelled = false;
    const debounceMs = settings.representationMode === 'surface' ? 160 : 60;

    const timer = window.setTimeout(async () => {
      setIsGeometryBuilding(true);
      setBuildProgress(14);
      setBuildLabel(
        `Gerando modelo ${getRepresentationMeta(settings.representationMode).shortLabel}...`
      );
      setErrorMessage(null);

      try {
        const res = await buildMoleculeGeometryAsync(
          molecule,
          settings,
          (prog, label) => {
            if (!cancelled) {
              setBuildProgress(prog);
              setBuildLabel(label);
            }
          }
        );

        if (cancelled) {
          res.geometry.dispose();
          res.originalGeometryA.dispose();
          return;
        }

        disposePreviousGeometries();
        prevGeosRef.current = {
          prep: res.geometry,
          orig: res.originalGeometryA,
        };
        setPreparedGeometry(res.geometry);
        setOriginalGeometryA(res.originalGeometryA);
        setIntegrityReport(res.integrity);
        setBuildProgress(100);
        setBuildLabel('Geometria molecular verificada.');
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'Erro ao construir a geometria 3D da molécula.'
          );
        }
      } finally {
        if (!cancelled) setIsGeometryBuilding(false);
      }
    }, debounceMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      cancelActiveMoleculeBuild();
    };
  }, [molecule, settings, disposePreviousGeometries]);

  const stlFilename = useMemo(() => {
    if (!molecule) return 'MOLECULA.stl';
    return buildMoleculeStlFilename(
      molecule,
      settings.representationMode,
      settings.print.targetMaxDimensionMm
    );
  }, [molecule, settings.representationMode, settings.print.targetMaxDimensionMm]);

  const handleConfirmStlDownload = () => {
    if (!preparedGeometry) return;
    const { byteLength } = exportPreparedStl(preparedGeometry, stlFilename);
    const mb = (byteLength / (1024 * 1024)).toFixed(2);
    setStatusMessage(`Arquivo "${stlFilename}" exportado (${mb} MB).`);
  };

  const handleDownloadReport = (format: 'txt' | 'json') => {
    if (!molecule || !integrityReport) return;
    const payload = buildMoleculeReportData({
      molecule,
      settings,
      integrity: integrityReport,
    });
    downloadMoleculeTechnicalReport(payload, format);
    setStatusMessage(`Ficha técnica (.${format.toUpperCase()}) gerada e baixada.`);
  };

  const moleculeCode = molecule
    ? molecule.cid
      ? `CID ${molecule.cid}`
      : molecule.ccdId || 'LOCAL'
    : 'PubChem';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar: centered PubChem2STL wordmark + primary STL CTA */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 lg:px-6 h-14 flex items-center justify-between sm:grid sm:grid-cols-[1fr_auto_1fr] gap-4">
        <div className="hidden sm:block" aria-hidden="true" />

        <a
          href="#area-molecula"
          className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 sm:justify-self-center"
        >
          <FlaskConical className="w-4 h-4 text-amber-600" />
          <span>PubChem2STL</span>
        </a>

        <div className="flex items-center shrink-0 sm:justify-self-end">
          <button
            type="button"
            disabled={!preparedGeometry || !integrityReport || isGeometryBuilding}
            onClick={() => setExportModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:bg-slate-300 disabled:text-slate-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Baixar arquivo .STL</span>
          </button>
        </div>
      </header>

      {/* Main Asymmetric Split Console */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-[395px_minmax(0,1fr)] xl:grid-cols-[415px_minmax(0,1fr)]">
        {/* LEFT COLUMN: Area 1 (Molecule Acquisition) + Area 3 (Representation & Print Prep) */}
        <aside className="bg-white border-b lg:border-b-0 lg:border-r border-slate-200 p-4 lg:p-5 space-y-6 lg:max-h-[calc(100vh-56px)] lg:overflow-y-auto">
          {/* IDENTIFICAÇÃO E OBTENÇÃO DA MOLÉCULA */}
          <section id="area-molecula" className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-sm font-semibold text-slate-900">
                Identificação e obtenção da molécula
              </h1>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500 shrink-0">
                <span>PubChem</span>
                {!isLoadingMolecule && errorMessage && (
                  <span
                    role="alert"
                    title={errorMessage}
                    aria-label={errorMessage}
                    className="inline-flex items-center text-rose-600"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                  </span>
                )}
                {!isLoadingMolecule && !errorMessage && (statusMessage || molecule) && (
                  <span
                    title={statusMessage ?? undefined}
                    aria-label={statusMessage ?? 'Molécula carregada'}
                    className="inline-flex items-center text-emerald-600"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </span>
                )}
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadFromPubChem(queryInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="Nome em português, inglês ou CID (ex: aspirina, cafeína, 6249)"
                aria-label="Nome da molécula em português, inglês ou código CID do PubChem"
                className="flex-1 min-w-0 px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600 focus:border-amber-600"
              />
              <button
                type="submit"
                disabled={isLoadingMolecule}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:bg-slate-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{isLoadingMolecule ? 'Buscando...' : 'Consultar'}</span>
              </button>
            </form>

            {/* Importação manual (.sdf / .mol) */}
            <div className="border bg-slate-50 border-slate-200 rounded-lg p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-800">
                    Importação manual (.sdf / .mol)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Carregue arquivos locais com coordenadas 3D
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".sdf,.mol"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleManualFileUpload(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Carregar arquivo</span>
                </button>
              </div>
            </div>

            {/* Indicador de progresso */}
            {(isLoadingMolecule || isGeometryBuilding) && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 truncate pr-2">
                    {isLoadingMolecule
                      ? 'Consultando PubChem e coordenadas 3D...'
                      : buildLabel}
                  </span>
                  <span className="font-mono tabular-nums text-amber-600">
                    {isLoadingMolecule ? '...' : `${Math.round(buildProgress)}%`}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all duration-150"
                    style={{
                      width: `${isLoadingMolecule ? 45 : Math.max(8, buildProgress)}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </section>

          <hr className="border-slate-200" />

          {/* INFORMAÇÕES DO MODELO */}
          <section id="area-modelo" className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Informações do modelo
              </h2>
              <span className="text-[11px] text-slate-500">
                Reprodutibilidade científica
              </span>
            </div>

            {molecule && integrityReport ? (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                <div className="col-span-2">
                  <span className="text-[11px] text-slate-500 block">
                    Nome da molécula
                  </span>
                  <span className="font-semibold text-slate-900 truncate block">
                    {molecule.namePt || molecule.name}
                  </span>
                  {molecule.namePt && molecule.namePt !== molecule.name && (
                    <span className="text-[11px] text-slate-500 block truncate">
                      PubChem: {molecule.name}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">
                    PubChem CID / CCD
                  </span>
                  <span className="font-mono text-slate-900">
                    {molecule.cid ? `CID ${molecule.cid}` : 'Arquivo local'}
                    {molecule.ccdId ? ` · ${molecule.ccdId}` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">
                    Formato e coloração
                  </span>
                  <span className="text-slate-900">
                    {getRepresentationMeta(settings.representationMode).shortLabel}{' '}
                    · {settings.colorMode === 'cpk' ? 'CPK' : 'Sólido'}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">
                    Fórmula molecular
                  </span>
                  <span className="font-mono text-slate-900">
                    {molecule.molecularFormula}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">
                    Massa molar
                  </span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {molecule.molecularWeight}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">
                    Escala aplicada
                  </span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {integrityReport.scaleFactorMmPerA.toFixed(3)} mm/Å
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">
                    Dimensão final (mm)
                  </span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {integrityReport.dimensionsMm.x.toFixed(1)} ×{' '}
                    {integrityReport.dimensionsMm.y.toFixed(1)} ×{' '}
                    {integrityReport.dimensionsMm.z.toFixed(1)} mm
                  </span>
                </div>
              </div>
            ) : (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                <p className="text-xs text-slate-500">
                  Consulte uma molécula no PubChem ou envie um arquivo .SDF/.MOL para gerar o STL e a ficha técnica.
                </p>
              </div>
            )}

            {molecule && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-700">
                    Descrição da molécula
                  </span>
                  {molecule.cid && (
                    <span className="text-[11px] text-slate-500">
                      PubChem · PT-BR
                    </span>
                  )}
                </div>
                <p
                  className="text-xs text-slate-800 leading-relaxed"
                  title={
                    molecule.shortDescriptionEn &&
                    molecule.shortDescriptionEn !== molecule.shortDescription
                      ? `Original (PubChem): ${molecule.shortDescriptionEn}`
                      : undefined
                  }
                >
                  {molecule.shortDescription
                    ? molecule.shortDescription
                    : molecule.cid
                    ? 'Descrição resumida indisponível no PubChem para este composto.'
                    : 'Arquivo local carregado manualmente (sem descrição do PubChem).'}
                </p>
              </div>
            )}
          </section>

          <hr className="border-slate-200" />

          {/* REPRESENTAÇÃO E PREPARAÇÃO PARA IMPRESSÃO */}
          <section id="area-preparacao" className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Representação e preparação para impressão
            </h2>

            {/* Seletor de formato de impressão 3D */}
            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-700 block">
                Formato de representação da molécula
              </span>
              <div
                className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg border border-slate-200"
                role="radiogroup"
                aria-label="Formato de representação da molécula"
              >
                {REPRESENTATION_MODES.map((mode, idx) => {
                  const active = settings.representationMode === mode.id;
                  const isLastOdd =
                    idx === REPRESENTATION_MODES.length - 1 &&
                    REPRESENTATION_MODES.length % 2 === 1;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        setSettings((s) => ({
                          ...s,
                          representationMode: mode.id,
                        }))
                      }
                      className={`px-2.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                        isLastOdd ? 'col-span-2' : ''
                      } ${
                        active
                          ? 'bg-white text-amber-800 shadow-sm border border-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                      title={mode.label}
                    >
                      {mode.shortLabel}
                    </button>
                  );
                })}
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-[11px] text-slate-600 leading-relaxed">
                <span className="font-semibold text-slate-800">
                  {getRepresentationMeta(settings.representationMode).label}:{' '}
                </span>
                <span>
                  {getRepresentationMeta(settings.representationMode).description}
                </span>
              </div>
            </div>

            {/* Coloração visual e parâmetros do formato selecionado */}
            <div className="border border-slate-200 rounded-lg p-3.5 space-y-3">
              <h3 className="text-xs font-semibold text-slate-900">
                Parâmetros — {getRepresentationMeta(settings.representationMode).label}
              </h3>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setSettings((s) => ({ ...s, colorMode: 'cpk' }))
                  }
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                    settings.colorMode === 'cpk'
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  CPK por elemento
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSettings((s) => ({ ...s, colorMode: 'solid' }))
                  }
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                    settings.colorMode === 'solid'
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  Filamento sólido
                </button>
              </div>

              {settings.colorMode === 'solid' && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-600">Cor do filamento</span>
                  <input
                    type="color"
                    value={settings.solidColorHex}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        solidColorHex: e.target.value,
                      }))
                    }
                    className="w-8 h-6 rounded border border-slate-300 cursor-pointer"
                  />
                </div>
              )}

              {settings.representationMode === 'ball_and_stick' && (
                <div className="space-y-3 pt-1">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-600">Tamanho das esferas (átomos)</span>
                      <span className="font-mono tabular-nums font-medium">
                        {settings.ballAndStick.atomScale.toFixed(2)}× (Ø{' '}
                        {(4.4 * settings.ballAndStick.atomScale).toFixed(1)} mm)
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={1.6}
                      step={0.05}
                      value={settings.ballAndStick.atomScale}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          ballAndStick: {
                            ...s.ballAndStick,
                            atomScale: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full precision-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-600">Diâmetro das varetas (ligações)</span>
                      <span className="font-mono tabular-nums font-medium">
                        {settings.ballAndStick.stickDiameterMm.toFixed(1)} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1.2}
                      max={5.0}
                      step={0.1}
                      value={settings.ballAndStick.stickDiameterMm}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          ballAndStick: {
                            ...s.ballAndStick,
                            stickDiameterMm: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full precision-slider"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={settings.ballAndStick.includeHydrogens}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          ballAndStick: {
                            ...s.ballAndStick,
                            includeHydrogens: e.target.checked,
                          },
                        }))
                      }
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-600"
                    />
                    <span>Incluir átomos de hidrogênio (H)</span>
                  </label>
                </div>
              )}

              {settings.representationMode === 'stick' && (
                <div className="space-y-3 pt-1">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-600">Diâmetro dos bastões</span>
                      <span className="font-mono tabular-nums font-medium">
                        {settings.stick.stickDiameterMm.toFixed(1)} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1.2}
                      max={4.5}
                      step={0.1}
                      value={settings.stick.stickDiameterMm}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          stick: {
                            ...s.stick,
                            stickDiameterMm: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full precision-slider"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={settings.stick.includeHydrogens}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          stick: {
                            ...s.stick,
                            includeHydrogens: e.target.checked,
                          },
                        }))
                      }
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-600"
                    />
                    <span>Incluir átomos de hidrogênio (H)</span>
                  </label>
                </div>
              )}

              {settings.representationMode === 'space_filling' && (
                <div className="space-y-3 pt-1">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-600">Escala do raio de van der Waals</span>
                      <span className="font-mono tabular-nums font-medium">
                        {settings.spaceFilling.vdwScale.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.75}
                      max={1.25}
                      step={0.05}
                      value={settings.spaceFilling.vdwScale}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          spaceFilling: {
                            ...s.spaceFilling,
                            vdwScale: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full precision-slider"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={settings.spaceFilling.includeHydrogens}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          spaceFilling: {
                            ...s.spaceFilling,
                            includeHydrogens: e.target.checked,
                          },
                        }))
                      }
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-600"
                    />
                    <span>Incluir átomos de hidrogênio (H)</span>
                  </label>
                </div>
              )}

              {settings.representationMode === 'surface' && (
                <div className="space-y-3 pt-1">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-600">Resolução volumétrica</span>
                      <span className="font-mono tabular-nums font-medium">
                        {settings.surface.resolution} voxels
                      </span>
                    </div>
                    <input
                      type="range"
                      min={48}
                      max={96}
                      step={8}
                      value={settings.surface.resolution}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          surface: {
                            ...s.surface,
                            resolution: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full precision-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-600">Suavização Taubin</span>
                      <span className="font-mono tabular-nums font-medium">
                        {settings.surface.smoothingIterations} iterações
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={12}
                      step={1}
                      value={settings.surface.smoothingIterations}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          surface: {
                            ...s.surface,
                            smoothingIterations: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full precision-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-600">Reforço / espessura de parede</span>
                      <span className="font-mono tabular-nums font-medium">
                        +{settings.surface.wallBoostMm.toFixed(1)} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={2.4}
                      step={0.1}
                      value={settings.surface.wallBoostMm}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          surface: {
                            ...s.surface,
                            wallBoostMm: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full precision-slider"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={settings.surface.includeHydrogens}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          surface: {
                            ...s.surface,
                            includeHydrogens: e.target.checked,
                          },
                        }))
                      }
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-600"
                    />
                    <span>Incluir átomos de hidrogênio (H)</span>
                  </label>
                </div>
              )}
            </div>

            {/* Preparação para impressão */}
            <div className="border border-slate-200 rounded-lg p-3.5 space-y-3.5">
              <h3 className="text-xs font-semibold text-slate-900">
                Preparação para impressão
              </h3>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">Maior eixo (proporcional)</span>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={15}
                      max={200}
                      value={settings.print.targetMaxDimensionMm}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          setSettings((s) => ({
                            ...s,
                            print: {
                              ...s.print,
                              targetMaxDimensionMm: THREE.MathUtils.clamp(val, 15, 200),
                            },
                          }));
                        }
                      }}
                      className="w-16 px-2 py-0.5 text-right font-mono tabular-nums text-xs border border-slate-300 rounded bg-slate-50"
                    />
                    <span className="text-xs font-mono text-slate-500">mm</span>
                  </div>
                </div>
                <input
                  type="range"
                  min={15}
                  max={180}
                  step={5}
                  value={settings.print.targetMaxDimensionMm}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      print: {
                        ...s.print,
                        targetMaxDimensionMm: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full precision-slider"
                />

                {integrityReport && (
                  <div className="grid grid-cols-3 gap-1.5 pt-1 text-center">
                    <div className="bg-slate-50 border border-slate-200 rounded py-1.5">
                      <span className="text-[10px] text-slate-500 block">Eixo X</span>
                      <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                        {integrityReport.dimensionsMm.x.toFixed(1)} mm
                      </span>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded py-1.5">
                      <span className="text-[10px] text-slate-500 block">Eixo Y</span>
                      <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                        {integrityReport.dimensionsMm.y.toFixed(1)} mm
                      </span>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded py-1.5">
                      <span className="text-[10px] text-slate-500 block">Eixo Z</span>
                      <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                        {integrityReport.dimensionsMm.z.toFixed(1)} mm
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600">Espessura mínima estrutural</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {settings.print.minThicknessMm.toFixed(1)} mm
                  </span>
                </div>
                <input
                  type="range"
                  min={1.0}
                  max={4.0}
                  step={0.1}
                  value={settings.print.minThicknessMm}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      print: {
                        ...s.print,
                        minThicknessMm: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full precision-slider"
                />
                <div className="bg-slate-50 border border-slate-200 rounded-md p-2.5 flex items-start gap-2 text-[11px] text-slate-600 leading-relaxed">
                  <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Recomendação FDM (bico 0,4 mm): nos formatos Ball-and-Stick e Stick utilize hastes/bastões ≥ 2,0 mm de diâmetro para evitar quebras na remoção de suportes.
                  </span>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.print.keepLargestComponentOnly}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      print: {
                        ...s.print,
                        keepLargestComponentOnly: e.target.checked,
                      },
                    }))
                  }
                  className="rounded border-slate-300 text-amber-600 focus:ring-amber-600"
                />
                <span>Manter apenas o maior componente conexo</span>
              </label>

              {integrityReport && (
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">
                      Integridade da malha
                    </span>
                    <span
                      className={`font-medium ${
                        integrityReport.overallStatus === 'aprovado'
                          ? 'text-emerald-700'
                          : integrityReport.overallStatus === 'atencao'
                          ? 'text-amber-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {integrityReport.overallStatus === 'aprovado'
                        ? '● Aprovada'
                        : integrityReport.overallStatus === 'atencao'
                        ? '▲ Com avisos'
                        : '✖ Crítico'}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {integrityReport.checks.map((chk) => (
                      <div
                        key={chk.id}
                        className="px-2.5 py-2 flex items-start gap-2 text-[11px]"
                      >
                        {chk.status === 'pass' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        ) : chk.status === 'warn' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <span className="font-medium text-slate-900">
                            {chk.label}:{' '}
                          </span>
                          <span className="text-slate-600">{chk.detail}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        </aside>

        {/* RIGHT STAGE: Area 2 (3D Viewport) + Area 4 (Model Info & Export) */}
        <div className="flex flex-col p-4 lg:p-5 gap-5 min-w-0">
          {/* ÁREA 2: VISUALIZADOR MOLECULAR 3D */}
          <section
            id="area-visualizador"
            className="flex-1 min-h-[520px] lg:min-h-[580px] flex flex-col"
          >
            <MoleculeViewport3D
              preparedGeometry={preparedGeometry}
              originalGeometryA={originalGeometryA}
              moleculeName={
                molecule
                  ? molecule.namePt && molecule.namePt !== molecule.name
                    ? `${molecule.namePt} (${molecule.name})`
                    : molecule.name
                  : ''
              }
              moleculeCode={moleculeCode}
              representationMode={settings.representationMode}
              onRepresentationModeChange={(rep) =>
                setSettings((s) => ({ ...s, representationMode: rep }))
              }
              colorMode={settings.colorMode}
              onColorModeChange={(cm) =>
                setSettings((s) => ({ ...s, colorMode: cm }))
              }
              solidColorHex={settings.solidColorHex}
              onSolidColorChange={(hex) =>
                setSettings((s) => ({ ...s, solidColorHex: hex }))
              }
              dimensionsMm={integrityReport?.dimensionsMm ?? null}
              isBuilding={isGeometryBuilding || isLoadingMolecule}
              buildProgress={isLoadingMolecule ? 45 : buildProgress}
              buildLabel={
                isLoadingMolecule
                  ? 'Consultando PubChem e coordenadas 3D...'
                  : buildLabel || 'Construindo malha 3D...'
              }
            />
          </section>

          {/* SOBRE O PROJETO E EXPORTAÇÃO */}
          <section
            id="area-sobre"
            className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-6"
          >
            <div className="space-y-2.5 min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">
                Sobre o projeto
              </h2>
              <div className="space-y-2 text-xs text-slate-600 leading-relaxed">
                <p>
                  PubChem2STL é um projeto open source que transforma estruturas de pequenas moléculas em modelos tridimensionais prontos para impressão 3D.
                </p>
                <p>
                  O software utiliza estruturas moleculares disponíveis no banco de dados público PubChem e as converte para o formato STL, compatível com impressoras 3D convencionais.
                </p>
                <p>
                  Com uma interface simples e intuitiva, permite que professores e estudantes criem seus próprios modelos moleculares sem conhecimentos avançados de programação ou modelagem 3D.
                </p>
                <p className="pt-1 font-medium text-slate-800">
                  Desenvolvido por Douglas Vieira.
                </p>
              </div>

              {/* Exemplos rápidos */}
              <div className="pt-3 border-t border-slate-200 space-y-1.5">
                <p className="text-[11px] text-slate-500">Exemplos rápidos:</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {EXAMPLE_LIGANDS.map((ex) => {
                    const isActive =
                      molecule?.cid === 3767 ||
                      molecule?.name.toLowerCase() === 'isoniazid' ||
                      molecule?.name.toLowerCase() === ex.label.toLowerCase();
                    return (
                      <button
                        key={ex.query}
                        type="button"
                        disabled={isLoadingMolecule}
                        onClick={() => void loadFromPubChem(ex.query)}
                        className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-amber-50/80 border-amber-300 text-slate-900'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-amber-800">
                            {ex.label}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {ex.query}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 truncate mt-0.5">
                          {ex.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Ações de exportação */}
            <div className="flex flex-col justify-between gap-3 border-t xl:border-t-0 xl:border-l border-slate-200 pt-4 xl:pt-0 xl:pl-6">
              <div className="space-y-1">
                <span className="text-xs font-semibold text-slate-900 block">
                  Exportação para impressão 3D
                </span>
                <p className="text-[11px] font-mono text-slate-500 truncate">
                  {stlFilename}
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={!preparedGeometry || !integrityReport || isGeometryBuilding}
                  onClick={() => setExportModalOpen(true)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold tracking-wide text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:bg-slate-300 disabled:text-slate-500 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <Download className="w-4 h-4" />
                  <span>BAIXAR ARQUIVO .STL</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!molecule || !integrityReport}
                    onClick={() => handleDownloadReport('txt')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Ficha .TXT</span>
                  </button>
                  <button
                    type="button"
                    disabled={!molecule || !integrityReport}
                    onClick={() => handleDownloadReport('json')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <FileCode2 className="w-3.5 h-3.5" />
                    <span>Ficha .JSON</span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Pre-download STL summary & mesh validation modal */}
      {molecule && integrityReport && (
        <StlExportModal
          isOpen={exportModalOpen}
          onClose={() => setExportModalOpen(false)}
          onConfirmDownload={handleConfirmStlDownload}
          filename={stlFilename}
          representationMode={settings.representationMode}
          integrity={integrityReport}
          moleculeName={
            molecule.namePt && molecule.namePt !== molecule.name
              ? `${molecule.namePt} (${molecule.name})`
              : molecule.name
          }
          moleculeCode={moleculeCode}
        />
      )}
    </div>
  );
}
