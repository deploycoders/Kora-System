export default function DashboardHomePage() {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Bienvenido a Kora</h2>
        <p className="mt-2 text-sm text-slate-600">
          Scaffolding base del sistema multitenant para gestión comercial en Venezuela. Selecciona cualquier módulo en el menú lateral para explorar la estructura.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-medium text-slate-500">Tasa BCV Vigente</h3>
          <p className="mt-2 text-2xl font-bold text-slate-900">Placeholder Bs.</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-medium text-slate-500">Ventas del Día</h3>
          <p className="mt-2 text-2xl font-bold text-slate-900">$0.00</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-medium text-slate-500">Estado de Caja</h3>
          <p className="mt-2 text-2xl font-bold text-emerald-600">Abierta</p>
        </div>
      </div>
    </div>
  );
}
