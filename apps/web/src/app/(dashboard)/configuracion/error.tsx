'use client';

import { Button, Card, ErrorState } from '@/components/ui';

export default function ConfiguracionError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="p-6">
      <ErrorState
        title="No pudimos cargar la configuración del negocio"
        description="Ocurrió un problema temporal al consultar los datos del establecimiento. Intenta recargar en unos segundos."
        action={
          <Button type="button" variant="primary" onClick={() => reset()}>
            Reintentar
          </Button>
        }
      />
    </Card>
  );
}
