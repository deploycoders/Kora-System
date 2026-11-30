import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Kora - Gestión Comercial Multitenant',
  description: 'Sistema SaaS multitenant para control de ventas, inventario y tasas',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased font-sans">
        {children}
      </body>
    </html>
  );
}
