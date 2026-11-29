import { DM_Sans, Source_Serif_4 } from 'next/font/google';
import Cursor from '@/components/Cursor';
import { getSite } from '@/lib/content';
import './cursor.css';

const font = DM_Sans({ subsets: ['latin'], style: ['normal', 'italic'], variable: '--font' });
const serif = Source_Serif_4({ subsets: ['latin'], axes: ['opsz'], variable: '--serif' });
const icon = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath fill='%23ffc21a' d='M7 2h2v5h5v2H9v5H7V9H2V7h5z'/%3E%3C/svg%3E";

export const viewport = { themeColor: '#07070a' };

export async function generateMetadata() {
  const site = await getSite();
  return { title: `${site.shortName} · ${site.role}`, description: site.description, icons: { icon } };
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
