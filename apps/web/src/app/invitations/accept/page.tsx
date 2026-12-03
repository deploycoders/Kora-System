import { redirect } from 'next/navigation';

export default async function LegacyAcceptInvitationPage() {
  // Nunca reenviar códigos ni secretos en parámetros de consulta de la URL.
  redirect('/activar-acceso');
}
