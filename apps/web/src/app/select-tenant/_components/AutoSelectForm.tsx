'use client';

import { useEffect, useRef } from 'react';

export default function AutoSelectForm({
  tenantId,
  tenantName,
}: {
  tenantId: string;
  tenantName: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const submittedRef = useRef(false);

  useEffect(() => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    // Envío automático único: invoca /api/select-tenant por POST sin exponer nada en la URL
    formRef.current?.requestSubmit();
  }, []);

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
      <p className="text-sm text-slate-600">
        Accediendo a <span className="font-semibold text-slate-900">{tenantName}</span>…
      </p>
      {/* El input hidden lleva el tenantId al Server Action a través del form */}
      <form ref={formRef} method="POST" action="/api/select-tenant">
        <input type="hidden" name="tenantId" value={tenantId} />
      </form>
    </div>
  );
}
