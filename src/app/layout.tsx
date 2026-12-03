import type { Metadata } from 'next';
import { Space_Grotesk, Space_Mono } from 'next/font/google';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { HTML_LANG, LOCALE_COOKIE, resolveLocale } from '@/i18n';
import { LocaleProvider } from '@/i18n/react';
import '@xyflow/react/dist/style.css';
import '@/features/playground/components/canvas/flow-theme.css';
import './globals.css';

const grotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-grotesk', weight: ['400', '500', '600', '700'] });
const mono = Space_Mono({ subsets: ['latin'], variable: '--font-space-mono', weight: ['400', '700'] });

export const metadata: Metadata = {
  title: 'RabbitMQ Flow',
  description: 'Visual dashboard for RabbitMQ: topology, live message flow, simulated producers/consumers and safe management.',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = resolveLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <html lang={HTML_LANG[locale]} className={`${grotesk.variable} ${mono.variable}`}>
      <body>
        <LocaleProvider initialLocale={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
