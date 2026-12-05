'use client';

import Link from 'next/link';
import { Button, Card, ErrorState } from '@/components/ui';

export default function CustomerDetailError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="p-6">
      <ErrorState
        title="No pudimos cargar el perfil del cliente"
        description="Ocurrió un error al consultar la ficha y el historial comercial del cliente."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="primary" onClick={() => reset()}>
              Reintentar
            </Button>
            <Link
              href="/clientes"
              className="inline-flex h-9 items-center rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-3.5 text-xs font-medium text-(--fg-primary) hover:bg-(--bg-surface-hover)"
            >
              Volver a Clientes
            </Link>
          </div>
        }
      />
    </Card>
  );
}
