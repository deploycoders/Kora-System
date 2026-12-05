'use client';

import { Button, Card, ErrorState } from '@/components/ui';

export default function ClientesError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="p-6">
      <ErrorState
        title="No pudimos cargar el directorio de clientes"
        description="Ocurrió un problema temporal al consultar los datos de clientes. Puedes intentar nuevamente sin perder tus cambios."
        action={
          <Button type="button" variant="primary" onClick={() => reset()}>
            Reintentar
          </Button>
        }
      />
    </Card>
  );
}
