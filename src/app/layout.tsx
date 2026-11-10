import type { Metadata } from 'next';
import './globals.css';
import { DataProvider } from '@/lib/db/data-context';
import { ThemeProvider } from '@/components/layout/theme-provider';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { BottomNav } from '@/components/layout/bottom-nav';

export const metadata: Metadata = {
  title: 'Reviser — Spaced revision for LeetCode',
  description: 'Retain algorithmic patterns with disciplined spaced repetition.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link
          rel="preconnect"
          href="https://fonts.googleapis.com"
        />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@300;400;500;600;700&display=swap"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200"
        />
      </head>
      <body className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] antialiased transition-colors">
        <DataProvider>
          <ThemeProvider>
            <Header />
            <main className="w-full pt-14 pb-16 md:pb-8 flex-1 flex flex-col">
              {children}
            </main>
            <Footer />
            <BottomNav />
          </ThemeProvider>
        </DataProvider>
      </body>
    </html>
  );
}
