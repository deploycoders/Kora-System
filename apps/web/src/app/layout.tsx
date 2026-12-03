import type { Metadata, Viewport } from 'next';
import { ThemeProvider, THEME_STORAGE_KEY } from '@/components/ui/theme-provider';
import { KoraToaster } from '@/components/ui/toaster';
import './globals.css';

export const metadata: Metadata = {
  title: 'Kora - Gestión Comercial Multitenant',
  description: 'Sistema SaaS multitenant para control de ventas, caja, inventario y tasas',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f7f9' },
    { media: '(prefers-color-scheme: dark)', color: '#111113' },
  ],
};

/**
 * Script mínimo síncrono previo al primer pintado para evitar flash de tema
 * incorrecto durante la hidratación (light / dark / system).
 */
const THEME_INIT_SCRIPT = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)};var s=window.localStorage.getItem(k);var p=(s==='light'||s==='dark'||s==='system')?s:'system';var d=p==='dark'||(p==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.classList.toggle('dark',d);r.dataset.theme=d?'dark':'light';r.style.colorScheme=d?'dark':'light';}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-(--bg-canvas) text-(--fg-primary) antialiased font-sans">
        <ThemeProvider>
          {children}
          <KoraToaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
