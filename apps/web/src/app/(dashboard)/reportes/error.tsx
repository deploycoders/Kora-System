'use client';

import { Button, Card, ErrorState } from '@/components/ui';

export default function ReportesError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="p-6">
      <ErrorState
        title="No pudimos cargar los reportes"
        description="Ocurrió un error al consultar las métricas comerciales del período seleccionado. Puedes intentar nuevamente."
        action={
          <Button type="button" variant="primary" onClick={() => reset()}>
            Reintentar
          </Button>
        }
      />
    </Card>
  );
}
