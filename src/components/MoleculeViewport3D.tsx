import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Grid,
  Maximize2,
  RotateCcw,
} from 'lucide-react';
import {
  getRepresentationMeta,
  REPRESENTATION_MODES,
  type MoleculeColorMode,
  type MoleculeRepresentationMode,
} from '../types/molecule';

interface MoleculeViewport3DProps {
  preparedGeometry: THREE.BufferGeometry | null;
  originalGeometryA: THREE.BufferGeometry | null;
  moleculeName: string;
  moleculeCode: string;
  representationMode: MoleculeRepresentationMode;
  onRepresentationModeChange: (mode: MoleculeRepresentationMode) => void;
  colorMode: MoleculeColorMode;
  onColorModeChange: (mode: MoleculeColorMode) => void;
  solidColorHex: string;
  onSolidColorChange: (hex: string) => void;
  dimensionsMm: { x: number; y: number; z: number } | null;
  isBuilding: boolean;
  buildProgress: number;
  buildLabel: string;
}

type CameraPreset = 'iso' | 'front' | 'side' | 'top';

const FILAMENT_PRESETS = [
  { name: 'Âmbar Sólido', hex: '#F59E0B' },
  { name: 'Azul Cobalto', hex: '#2563EB' },
  { name: 'Verde Esmeralda', hex: '#10B981' },
  { name: 'Branco Marfim', hex: '#E2E8F0' },
  { name: 'Cinza Titânio', hex: '#64748B' },
];

export function MoleculeViewport3D({
  preparedGeometry,
  originalGeometryA,
  moleculeName,
  moleculeCode,
  representationMode,
  onRepresentationModeChange,
  colorMode,
  onColorModeChange,
  solidColorHex,
  onSolidColorChange,
  dimensionsMm,
  isBuilding,
  buildProgress,
  buildLabel,
}: MoleculeViewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [inspectOriginal, setInspectOriginal] = useState(false);
  const [showPrintBed, setShowPrintBed] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const meshRef = useRef<THREE.Mesh | null>(null);
  const bedGroupRef = useRef<THREE.Group | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);

  const animGoalRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(56, 38, 64),
    target: new THREE.Vector3(0, 0, 0),
  });

  const currentRadiusRef = useRef<number>(30);

  const triggerPreset = (preset: CameraPreset) => {
    const r = Math.max(currentRadiusRef.current, 6);
    const dist = r * 2.3;
    const goal = animGoalRef.current;
    goal.target.set(0, 0, 0);
    if (preset === 'front') {
      goal.pos.set(0, 0, dist);
    } else if (preset === 'side') {
      goal.pos.set(dist, 0, 0);
    } else if (preset === 'top') {
      goal.pos.set(0, dist, 0.01);
    } else {
      goal.pos.set(dist * 0.68, dist * 0.48, dist * 0.72);
    }
    goal.active = true;
    requestRenderRef.current?.();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        (e.key === 'h' || e.key === 'H') &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 540;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f172a);
    scene.fog = new THREE.FogExp2(0x0f172a, 0.0016);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 2000);
    camera.position.set(56, 38, 64);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    rendererRef.current = renderer;

    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(0xfef3c7, 0x1e293b, 0.8);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.9);
    keyLight.position.set(80, 120, 90);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.9);
    rimLight.position.set(-90, 60, -90);
    scene.add(rimLight);

    // 180x180 mm FDM print bed reference (10 mm grid)
    const bedGroup = new THREE.Group();
    const outerGrid = new THREE.GridHelper(180, 18, 0xf59e0b, 0x1e293b);
    const innerPlateGeo = new THREE.PlaneGeometry(180, 180);
    innerPlateGeo.rotateX(-Math.PI / 2);
    const innerPlateMat = new THREE.MeshStandardMaterial({
      color: 0x0b1220,
      roughness: 0.9,
      metalness: 0.1,
      transparent: true,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const plateMesh = new THREE.Mesh(innerPlateGeo, innerPlateMat);
    plateMesh.position.y = -0.1;
    plateMesh.receiveShadow = true;

    const axesHelper = new THREE.AxesHelper(18);
    axesHelper.position.set(-84, 0.15, 84);

    bedGroup.add(plateMesh);
    bedGroup.add(outerGrid);
    bedGroup.add(axesHelper);
    bedGroup.position.y = -25;
    scene.add(bedGroup);
    bedGroupRef.current = bedGroup;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 4;
    controls.maxDistance = 800;
    controlsRef.current = controls;

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();
    const _vZero = new THREE.Vector3();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        renderDirty = false;
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;

        const goal = animGoalRef.current;
        if (goal.active) {
          const lambda = 9;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, goal.pos.x, lambda, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, goal.pos.y, lambda, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, goal.pos.z, lambda, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, goal.target.x, lambda, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, goal.target.y, lambda, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, goal.target.z, lambda, dt);

          const distPos = camera.position.distanceTo(goal.pos);
          const distTgt = _vZero.copy(controls.target).distanceTo(goal.target);
          if (distPos < 0.12 && distTgt < 0.05) {
            camera.position.copy(goal.pos);
            controls.target.copy(goal.target);
            goal.active = false;
          } else {
            renderDirty = true;
          }
        }

        const changed = controls.update();
        if (changed) renderDirty = true;

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    requestRenderRef.current = requestRender;

    controls.addEventListener('start', () => {
      animGoalRef.current.active = false;
    });
    controls.addEventListener('change', requestRender);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      resizeObserver.disconnect();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      if (meshRef.current) {
        (meshRef.current.material as THREE.Material).dispose();
        scene.remove(meshRef.current);
      }
      innerPlateGeo.dispose();
      innerPlateMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    const bedGroup = bedGroupRef.current;
    if (!scene) return;

    if (meshRef.current) {
      scene.remove(meshRef.current);
      (meshRef.current.material as THREE.Material).dispose();
      meshRef.current = null;
    }

    const activeGeo =
      inspectOriginal && originalGeometryA ? originalGeometryA : preparedGeometry;

    if (!activeGeo) {
      requestRenderRef.current?.();
      return;
    }

    const material = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: representationMode === 'surface' ? 0.36 : 0.28,
      metalness: 0.05,
      clearcoat: 0.2,
      clearcoatRoughness: 0.35,
      side: THREE.FrontSide,
    });

    const mesh = new THREE.Mesh(activeGeo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    meshRef.current = mesh;

    activeGeo.computeBoundingBox();
    activeGeo.computeBoundingSphere();
    const box = activeGeo.boundingBox!;
    const sphere = activeGeo.boundingSphere!;
    currentRadiusRef.current = sphere.radius || 25;

    if (bedGroup) {
      bedGroup.position.y = box.min.y - 0.5;
      bedGroup.visible = showPrintBed && !inspectOriginal;
    }

    triggerPreset('iso');
    requestRenderRef.current?.();
  }, [preparedGeometry, originalGeometryA, inspectOriginal, representationMode]);

  useEffect(() => {
    if (bedGroupRef.current) {
      bedGroupRef.current.visible = showPrintBed && !inspectOriginal;
      requestRenderRef.current?.();
    }
  }, [showPrintBed, inspectOriginal]);

  return (
    <div className="relative w-full h-full min-h-[520px] bg-slate-900 rounded-xl overflow-hidden border border-slate-200">
      <div
        ref={mountRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label="Visualizador molecular tridimensional"
      />

      {!preparedGeometry && !isBuilding && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center pointer-events-none">
          <div className="max-w-md space-y-2">
            <p className="text-sm font-medium text-slate-200">
              Nenhuma molécula carregada
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Digite o nome ou código CID no campo do PubChem (ex.: rifampicina,
              ATP, isoniazida) ou carregue um arquivo .SDF/.MOL local para gerar o
              modelo 3D imprimível.
            </p>
          </div>
        </div>
      )}

      {contextLost && (
        <div className="absolute inset-0 bg-slate-950/90 flex items-center justify-center p-6 text-center z-20">
          <p className="text-sm text-amber-300">
            Contexto gráfico WebGL temporariamente suspenso. Aguardando restauração...
          </p>
        </div>
      )}

      {preparedGeometry && (
        <div className="absolute top-3.5 left-3.5 z-10 flex flex-col gap-1.5 pointer-events-auto">
          <div className="bg-slate-950/90 border border-slate-700/80 rounded-lg px-3 py-2 text-slate-100">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-mono font-semibold text-amber-400">
                {moleculeCode}
              </span>
              <span className="text-slate-500" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-200 font-medium">
                {getRepresentationMeta(representationMode).shortLabel}
              </span>
              {dimensionsMm && !inspectOriginal && (
                <>
                  <span className="text-slate-500" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-300">
                    {dimensionsMm.x.toFixed(1)} × {dimensionsMm.y.toFixed(1)} ×{' '}
                    {dimensionsMm.z.toFixed(1)} mm
                  </span>
                </>
              )}
              {inspectOriginal && originalGeometryA && (
                <>
                  <span className="text-slate-500" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-amber-300">
                    Escala original (Å)
                  </span>
                </>
              )}
            </div>
            <p className="text-[11px] text-slate-400 truncate max-w-[360px] mt-0.5">
              {moleculeName}
            </p>
          </div>

          <div className="inline-flex items-center bg-slate-950/90 border border-slate-700/80 rounded-lg p-0.5 w-fit">
            <button
              type="button"
              onClick={() => setInspectOriginal(false)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                !inspectOriginal
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Preparada (mm)
            </button>
            <button
              type="button"
              onClick={() => setInspectOriginal(true)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                inspectOriginal
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Original (Å)
            </button>
          </div>
        </div>
      )}

      {preparedGeometry && colorMode === 'cpk' && (
        <div className="hidden sm:flex absolute top-3.5 right-3.5 z-10 flex-col bg-slate-950/90 border border-slate-700/80 rounded-lg px-3 py-2 text-[11px] text-slate-200 pointer-events-none">
          <span className="font-semibold text-slate-300 mb-1">
            Coloração CPK
          </span>
          <div className="flex items-center gap-2.5">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#384557]" />
              <span>C</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#2663EB]" />
              <span>N</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#DC2626]" />
              <span>O</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#EAB308]" />
              <span>S</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#EA580C]" />
              <span>P</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#E0E7EF]" />
              <span>H</span>
            </span>
          </div>
        </div>
      )}

      {isBuilding && (
        <div className="absolute inset-0 z-20 bg-slate-950/75 flex flex-col items-center justify-center p-6">
          <div className="w-full max-w-xs bg-slate-900 border border-slate-700 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-200">
              <span className="font-medium truncate pr-2">{buildLabel}</span>
              <span className="font-mono tabular-nums text-amber-400">
                {Math.round(buildProgress)}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-all duration-150"
                style={{ width: `${Math.max(8, Math.min(100, buildProgress))}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      <div
        className={`absolute left-1/2 -translate-x-1/2 bottom-3 z-10 w-[min(860px,95%)] transition-transform duration-200 ${
          dockCollapsed ? 'translate-y-[calc(100%-30px)]' : 'translate-y-0'
        }`}
      >
        <div className="flex justify-center mb-1">
          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-t-lg bg-slate-950/95 border border-b-0 border-slate-700/90 text-[11px] font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
            title="Atalho: tecla H"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Mostrar controles 3D</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Ocultar controles (H)</span>
              </>
            )}
          </button>
        </div>

        <div className="bg-slate-950/95 border border-slate-700/90 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => triggerPreset('front')}
              className="px-2.5 py-1.5 rounded-md text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Vista frontal
            </button>
            <button
              type="button"
              onClick={() => triggerPreset('side')}
              className="px-2.5 py-1.5 rounded-md text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Vista lateral
            </button>
            <button
              type="button"
              onClick={() => triggerPreset('top')}
              className="px-2.5 py-1.5 rounded-md text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Vista superior
            </button>
            <button
              type="button"
              onClick={() => triggerPreset('iso')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              title="Ajustar à tela"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Ajustar</span>
            </button>
            <button
              type="button"
              onClick={() => triggerPreset('iso')}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              title="Restaurar visualização inicial"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center bg-slate-900 p-0.5 rounded-lg border border-slate-800">
            <select
              aria-label="Formato de representação 3D"
              value={representationMode}
              onChange={(e) =>
                onRepresentationModeChange(e.target.value as MoleculeRepresentationMode)
              }
              className="bg-slate-900 text-slate-100 text-xs font-medium rounded-md px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer"
            >
              {REPRESENTATION_MODES.map((mode) => (
                <option key={mode.id} value={mode.id} className="bg-slate-900 text-slate-100">
                  {mode.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800">
              <button
                type="button"
                onClick={() => onColorModeChange('cpk')}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  colorMode === 'cpk'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                CPK
              </button>
              <button
                type="button"
                onClick={() => onColorModeChange('solid')}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  colorMode === 'solid'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Filamento
              </button>
            </div>

            {colorMode === 'solid' && (
              <div className="flex items-center gap-1">
                {FILAMENT_PRESETS.map((preset) => (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => onSolidColorChange(preset.hex)}
                    title={preset.name}
                    aria-label={preset.name}
                    className={`w-4 h-4 rounded-full border ${
                      solidColorHex.toUpperCase() === preset.hex
                        ? 'border-white scale-110'
                        : 'border-slate-600'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  />
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowPrintBed((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                showPrintBed
                  ? 'bg-slate-800 border-amber-500/60 text-amber-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
              title="Mostrar/ocultar mesa de impressão (180×180 mm)"
            >
              <Grid className="w-3.5 h-3.5" />
              <span className="hidden md:inline text-[11px]">Mesa mm</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
