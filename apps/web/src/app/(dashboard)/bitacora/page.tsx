export default function BitacoraPage() {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-slate-900">Bitácora de Auditoría</h2>
        <p className="text-sm text-slate-500">
          Registro inmutable de acciones críticas (anulaciones de venta, ajustes de stock, cambios de tasas, cierres forzados).
        </p>
      </div>

      <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
        Módulo de Auditoría exclusivo para el propietario del tenant y administradores autorizados.
      </div>
    </div>
  );
}
