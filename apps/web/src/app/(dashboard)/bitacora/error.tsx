'use client';

import { Button, Card, ErrorState } from '@/components/ui';

export default function BitacoraError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="p-6">
      <ErrorState
        title="No pudimos cargar el historial de actividades"
        description="Ocurrió un problema temporal al consultar la bitácora del negocio. Puedes intentarlo nuevamente."
        action={
          <Button type="button" variant="primary" onClick={() => reset()}>
            Reintentar
          </Button>
        }
      />
    </Card>
  );
}
