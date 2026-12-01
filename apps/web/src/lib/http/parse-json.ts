import { BackendError } from '@/lib/errors/backend-error';

/**
 * Lee el cuerpo JSON de una petición HTTP después de validar autenticación y permisos.
 * Cualquier JSON malformado o cuerpo ausente se traduce a 400 VALIDATION_ERROR sin
 * filtrar detalles internos del parser.
 */
export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new BackendError('VALIDATION_ERROR');
  }
}
