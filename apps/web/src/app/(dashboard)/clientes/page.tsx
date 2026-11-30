export default function ClientesPage() {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Control de Clientes</h2>
          <p className="text-sm text-slate-500">
            Historial crediticio, cuentas por cobrar (CxC), abonos en diversas monedas y saldos a favor.
          </p>
        </div>
        <button
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          disabled
        >
          Nuevo Cliente
        </button>
      </div>

      <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
        Módulo de Clientes preparado para la gestión de cuentas corrientes y registro de cobranza.
      </div>
    </div>
  );
}
