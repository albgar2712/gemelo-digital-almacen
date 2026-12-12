import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FolderOpen,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UploadCloud,
  Wand2,
} from 'lucide-react';
import { auditStock, parseStockFiles } from '../../engine/stockAudit';
import type {
  StockAuditReport,
  StockIssue,
  WarehouseState,
} from '../../types/warehouse';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

const ISSUE_LABEL: Record<StockIssue['type'], string> = {
  missing_location: 'Ubicación inexistente',
  family_mismatch: 'Segregación',
  unknown_aisle: 'Pasillo inexistente',
  capacity_overflow: 'Sobrecapacidad',
  duplicate_sku: 'Pallet duplicado',
};

const SEVERITY_TONE: Record<StockIssue['severity'], 'rose' | 'amber' | 'sky'> = {
  crit: 'rose',
  warn: 'amber',
  info: 'sky',
};

export function StockAuditView({
  state,
  report,
  onReport,
  onClear,
  onApplyFixes,
  onLoadDemo,
}: {
  state: WarehouseState;
  report: StockAuditReport | null;
  onReport: (report: StockAuditReport) => void;
  onClear: () => void;
  onApplyFixes: () => void;
  onLoadDemo: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    folderInputRef.current?.setAttribute('webkitdirectory', '');
    folderInputRef.current?.setAttribute('directory', '');
  }, []);

  const processFiles = async (files: File[]) => {
    const accepted = files.filter((file) => /\.(xlsx|xls|csv)$/i.test(file.name));
    if (accepted.length === 0) {
      setErrors(['Selecciona archivos .xlsx, .xls o .csv de Foto Stock.']);
      return;
    }
    setBusy(true);
    setErrors([]);
    try {
      const { rows, errors: parseErrors } = await parseStockFiles(accepted);
      if (parseErrors.length > 0) setErrors(parseErrors);
      if (rows.length > 0) {
        const name =
          accepted.length === 1 ? accepted[0].name : `${accepted.length} archivos de Foto Stock`;
        onReport(auditStock(state, rows, name));
      }
    } catch (error) {
      setErrors([(error as Error).message]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-4 shadow-panel">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-300">
                  <Database className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-slate-100">Auditoría de Foto Stock</div>
                  <div className="text-[11px] text-slate-500">
                    Cruza el inventario real contra la ubicación y la segregación del gemelo digital.
                  </div>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => fileInputRef.current?.click()}
                icon={<FileSpreadsheet className="h-3.5 w-3.5" />}
              >
                Excel / CSV
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => folderInputRef.current?.click()}
                icon={<FolderOpen className="h-3.5 w-3.5" />}
              >
                Carpeta
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={onLoadDemo}
                icon={<Wand2 className="h-3.5 w-3.5" />}
              >
                Demo
              </Button>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            multiple
            className="hidden"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              void processFiles(files);
              event.target.value = '';
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              void processFiles(files);
              event.target.value = '';
            }}
          />

          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              void processFiles(Array.from(event.dataTransfer.files));
            }}
            className={`mt-4 flex min-h-[170px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-6 py-8 text-center transition-colors ${
              dragging
                ? 'border-sky-400 bg-sky-500/10'
                : 'border-slate-700/80 bg-slate-950/30'
            }`}
          >
            {busy ? (
              <>
                <Loader2 className="h-7 w-7 animate-spin text-sky-400" />
                <div className="text-sm font-medium text-slate-200">Procesando Foto Stock…</div>
                <div className="text-[11px] text-slate-500">
                  Leyendo archivos y cruzando ubicaciones contra el layout.
                </div>
              </>
            ) : (
              <>
                <UploadCloud className="h-7 w-7 text-slate-500" />
                <div className="text-sm font-medium text-slate-200">
                  Arrastra aquí tu Foto Stock
                </div>
                <div className="max-w-md text-[11px] leading-relaxed text-slate-500">
                  Columnas reconocidas: SKU, Ubicación, Familia, Cantidad/Pallets, Pallet. También
                  puedes usar Pasillo + Cara + Fila. Formatos .xlsx, .xls y .csv.
                </div>
              </>
            )}
          </div>

          {errors.length > 0 ? (
            <div className="mt-3 space-y-1">
              {errors.map((error, index) => (
                <div
                  key={index}
                  className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {error}
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-4 shadow-panel">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Reglas de auditoría
          </div>
          <ul className="mt-2 space-y-2 text-[11px] leading-relaxed text-slate-400">
            <li className="flex gap-2">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
              Un pallet FOOD en una zona NO FOOD (o viceversa) es una violación crítica de
              segregación.
            </li>
            <li className="flex gap-2">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
              Las ubicaciones se validan contra los módulos activos y los pasillos existentes.
            </li>
            <li className="flex gap-2">
              <Database className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              La cantidad declarada no puede superar la capacidad del tipo de módulo.
            </li>
            <li className="flex gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              Un mismo pallet no puede estar en dos ubicaciones simultáneamente.
            </li>
          </ul>
          <div className="mt-3 rounded-lg border border-slate-800/70 bg-slate-950/40 px-2.5 py-2 text-[10px] leading-relaxed text-slate-500">
            La Foto Stock se procesa localmente en el navegador. Solo el resumen estructurado se
            envía a Gemini cuando usas el copiloto con IA.
          </div>
        </div>
      </div>

      {report ? (
        <>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-3 shadow-panel">
              <div className="text-[10px] text-slate-500">Pallets declarados</div>
              <div className="mt-1 font-mono text-xl font-semibold text-white">
                {report.totalPallets}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-3 shadow-panel">
              <div className="text-[10px] text-slate-500">SKU únicos</div>
              <div className="mt-1 font-mono text-xl font-semibold text-white">
                {report.uniqueSkus}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-3 shadow-panel">
              <div className="text-[10px] text-slate-500">Ubicaciones válidas</div>
              <div className="mt-1 font-mono text-xl font-semibold text-emerald-400">
                {report.matchedLocations}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-3 shadow-panel">
              <div className="text-[10px] text-slate-500">Incidencias</div>
              <div className="mt-1 font-mono text-xl font-semibold text-rose-400">
                {report.mismatches}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] shadow-panel">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-3.5 py-3">
              <div>
                <div className="text-sm font-semibold text-slate-100">
                  Resultado · {report.fileName}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  Cargado {new Date(report.loadedAt).toLocaleString('es-ES')} ·{' '}
                  {report.issues.length} incidencias detectadas
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={report.issues.length === 0}
                  onClick={onApplyFixes}
                  icon={<RefreshCw className="h-3.5 w-3.5" />}
                >
                  Aplicar correcciones
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={onClear}
                  icon={<Trash2 className="h-3.5 w-3.5" />}
                >
                  Limpiar
                </Button>
              </div>
            </div>

            {report.issues.length === 0 ? (
              <div className="flex items-center gap-2 px-4 py-8 text-sm text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                Foto Stock consistente: no se detectaron pallets en ubicaciones erróneas.
              </div>
            ) : (
              <div className="max-h-[420px] overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-[#0B1120] text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3.5 py-2 font-medium">Severidad</th>
                      <th className="px-3.5 py-2 font-medium">Tipo</th>
                      <th className="px-3.5 py-2 font-medium">SKU</th>
                      <th className="px-3.5 py-2 font-medium">Ubicación</th>
                      <th className="px-3.5 py-2 font-medium">Detalle</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.issues.map((issue) => (
                      <tr key={issue.id} className="border-t border-slate-800/70">
                        <td className="px-3.5 py-2">
                          <Badge tone={SEVERITY_TONE[issue.severity]}>{issue.severity}</Badge>
                        </td>
                        <td className="px-3.5 py-2 text-slate-300">{ISSUE_LABEL[issue.type]}</td>
                        <td className="px-3.5 py-2 font-mono text-slate-300">{issue.sku}</td>
                        <td className="px-3.5 py-2 font-mono text-slate-400">{issue.location}</td>
                        <td className="px-3.5 py-2 text-slate-400">{issue.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
