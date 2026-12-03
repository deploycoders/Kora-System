import { createHash } from 'node:crypto';
import type { InspectedTenantInvitationInvalidReason } from '@kora/db';

/**
 * Formato canónico de código de activación:
 * - 20 bytes CSPRNG íntegros = 160 bits efectivos (0 bits descartados/truncados).
 * - Codificación biyectiva en 32 símbolos Base32 sin ambigüedad visual (`0/O/1/I` excluidos).
 * - Representación visual uniforme: `KORA-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX`.
 */
export const ACTIVATION_CODE_ENTROPY_BITS = 160;
export const ACTIVATION_CODE_BODY_LENGTH = 32;
export const ACTIVATION_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CANONICAL_BODY_REGEX = /^[A-HJ-NP-Z2-9]{32}$/;

export function normalizeActivationCode(raw: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[\s-]+/g, '')
    .toUpperCase();
  if (cleaned.length === 36 && cleaned.startsWith('KORA')) {
    return cleaned.slice(4);
  }
  return cleaned;
}

export function isValidActivationCodeFormat(raw: string): boolean {
  const normalized = normalizeActivationCode(raw);
  return CANONICAL_BODY_REGEX.test(normalized);
}

export function hashCodeFingerprint(raw: string): string {
  const normalized = normalizeActivationCode(raw);
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

/**
 * Ruta pública de activación sin incluir jamás el código ni secretos en query params o fragmentos.
 */
export function buildActivationPath(): string {
  return '/activar-acceso';
}

export function mapInspectionReasonToMessage(reason: InspectedTenantInvitationInvalidReason): string {
  switch (reason) {
    case 'rate_limited':
      return 'Demasiados intentos de validación. Espera unos minutos antes de volver a intentar.';
    case 'expired':
      return 'Este código de activación ha expirado. Solicita uno nuevo al administrador del negocio.';
    case 'revoked':
      return 'Este código de activación fue revocado por el administrador del negocio.';
    case 'consumed':
      return 'Este código de activación ya fue utilizado.';
    case 'rejected':
      return 'Esta invitación fue rechazada y ya no está disponible.';
    case 'tenant_inactive':
      return 'El negocio asociado se encuentra inactivo.';
    case 'subscription_inactive':
      return 'El negocio no cuenta con una suscripción vigente para incorporar usuarios.';
    case 'plan_limit_reached':
      return 'Se alcanzó el límite máximo de usuarios activos permitido por el plan actual.';
    case 'invalid':
    default:
      return 'El código de activación no es válido o no corresponde al negocio indicado.';
  }
}

export function validateNewPasswordPolicy(password: string, confirmPassword: string): string | null {
  if (password.length < 8) {
    return 'La contraseña debe tener al menos 8 caracteres.';
  }
  if (password.length > 128) {
    return 'La contraseña no puede superar los 128 caracteres.';
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return 'La contraseña debe incluir al menos una letra y un número.';
  }
  if (password !== confirmPassword) {
    return 'Las contraseñas no coinciden.';
  }
  return null;
}
