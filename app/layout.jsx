import { DM_Sans, Source_Serif_4 } from 'next/font/google';
import Cursor from '@/components/Cursor';
import { getSite } from '@/lib/content';
import './cursor.css';

const font = DM_Sans({ subsets: ['latin'], style: ['normal', 'italic'], variable: '--font' });
const serif = Source_Serif_4({ subsets: ['latin'], axes: ['opsz'], variable: '--serif' });

export const viewport = { themeColor: '#07070a' };

export async function generateMetadata() {
  const site = await getSite();
  return { title: `${site.shortName} · ${site.role}`, description: site.description, icons: { icon: '/icon.png', apple: '/apple-icon.png' } };
}

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${font.variable} ${serif.variable}`} suppressHydrationWarning>
      <body>
        {children}
        <Cursor />
      </body>
    </html>
  );
}
