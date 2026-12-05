'use client';

import { Button, Card, ErrorState } from '@/components/ui';

export default function EquipoError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="p-6">
      <ErrorState
        title="No pudimos cargar el módulo de Equipo"
        description="Ocurrió un problema temporal al consultar los miembros y códigos de activación. Puedes intentar nuevamente."
        action={
          <Button type="button" variant="primary" onClick={() => reset()}>
            Reintentar
          </Button>
        }
      />
    </Card>
  );
}
