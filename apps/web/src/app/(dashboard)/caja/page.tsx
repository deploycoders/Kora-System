export default function CajaPage() {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Cierre Diario de Caja y Arqueo</h2>
          <p className="text-sm text-slate-500">
            Conciliación por moneda (USD efectivo, Bs efectivo, Pago Móvil, Transferencias, USDT) y cálculo de diferencias.
          </p>
        </div>
        <button
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          disabled
        >
          Realizar Cierre
        </button>
      </div>

      <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
        Módulo de Caja preparado para el proceso de apertura, control de turno y cierre con arqueo ciego.
      </div>
    </div>
  );
}
