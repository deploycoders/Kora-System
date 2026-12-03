import { createHash } from 'node:crypto';

/**
 * El rate limiting autoritativo y distribuido entre múltiples instancias,
 * reinicios y cold starts reside en PostgreSQL (`public.activation_rate_limits`
 * + `public._consume_activation_rate_limit` en la migración `00014`).
 *
 * Este módulo únicamente genera huellas SHA-256 no reversibles del cliente
 * para pasar `p_client_key` al RPC distribuido (evitando almacenar IPs en claro).
 */
export function hashClientIpKey(ipKey: string): string {
  const normalized = String(ipKey ?? '').trim().toLowerCase() || 'unknown-client';
  return createHash('sha256').update(`kora:activation:client:${normalized}`, 'utf8').digest('hex');
}
