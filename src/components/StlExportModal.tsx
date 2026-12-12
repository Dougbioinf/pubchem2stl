import { AlertTriangle, CheckCircle2, Download, X, XCircle } from 'lucide-react';
import {
  getRepresentationMeta,
  type MeshIntegrityReport,
  type MoleculeRepresentationMode,
} from '../types/molecule';

interface StlExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmDownload: () => void;
  filename: string;
  representationMode: MoleculeRepresentationMode;
  integrity: MeshIntegrityReport;
  moleculeName: string;
  moleculeCode: string;
}

export function StlExportModal({
  isOpen,
  onClose,
  onConfirmDownload,
  filename,
  representationMode,
  integrity,
  moleculeName,
  moleculeCode,
}: StlExportModalProps) {
  if (!isOpen) return null;

  const repLabel = getRepresentationMeta(representationMode).label;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stl-export-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h2 id="stl-export-title" className="text-base font-semibold text-slate-900">
              Resumo antes da exportação STL
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate max-w-[380px]">
              {moleculeCode} — {moleculeName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Fechar resumo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
            <div>
              <span className="text-slate-500 block">Arquivo de saída</span>
              <span className="font-mono font-semibold text-slate-900 break-all">
                {filename}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Representação</span>
              <span className="font-medium text-slate-900">{repLabel}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Dimensões finais (X × Y × Z)</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {integrity.dimensionsMm.x.toFixed(1)} ×{' '}
                {integrity.dimensionsMm.y.toFixed(1)} ×{' '}
                {integrity.dimensionsMm.z.toFixed(1)} mm
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Volume e triângulos</span>
              <span className="font-mono tabular-nums text-slate-900">
                {integrity.signedVolumeMm3.toFixed(1)} mm³ ·{' '}
                {integrity.triangleCount.toLocaleString('pt-BR')} tris
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-700">
              Resultado das verificações da malha
            </h3>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-56 overflow-y-auto">
              {integrity.checks.map((chk) => (
                <div
                  key={chk.id}
                  className="px-3 py-2 flex items-start gap-2.5 text-xs"
                >
                  {chk.status === 'pass' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : chk.status === 'warn' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <span className="font-medium text-slate-900">{chk.label}: </span>
                    <span className="text-slate-600">{chk.detail}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            A malha será exportada centralizada em X/Y e apoiada em Z = 0 mm, compatível com
            Bambu Studio, PrusaSlicer e Ultimaker Cura.
          </p>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirmDownload();
              onClose();
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Confirmar e baixar .STL</span>
          </button>
        </div>
      </div>
    </div>
  );
}
