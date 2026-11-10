'use client';

import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { useData } from '@/lib/db/data-context';

type Theme = 'system' | 'light' | 'dark';

interface ThemeContextType {
  theme: Theme;
  resolvedTheme: 'light' | 'dark';
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'system',
  resolvedTheme: 'light',
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { settings, updateSettings } = useData();
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');

  const currentTheme = settings.theme || 'system';

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const updateResolved = () => {
      const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const queryTheme = urlParams?.get('theme');

      let isDark = false;
      if (queryTheme === 'dark' || currentTheme === 'dark') {
        isDark = true;
      } else if (queryTheme === 'light' || currentTheme === 'light') {
        isDark = false;
      } else {
        isDark = mediaQuery.matches;
      }

      setResolvedTheme(isDark ? 'dark' : 'light');
      if (isDark) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    };

    updateResolved();
    mediaQuery.addEventListener('change', updateResolved);
    return () => mediaQuery.removeEventListener('change', updateResolved);
  }, [currentTheme]);

  const setTheme = (newTheme: Theme) => {
    updateSettings({ theme: newTheme });
  };

  return (
    <ThemeContext.Provider value={{ theme: currentTheme, resolvedTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

