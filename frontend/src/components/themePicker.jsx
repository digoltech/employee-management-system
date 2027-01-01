import { Monitor, Moon, Sun } from 'lucide-react';
import React from 'react';

import { useTheme } from '../context/themeContext';

export default function ThemePicker() {
  const { themePreference, setThemePreference } = useTheme();
  return (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="Theme">
      {[
        ['light', 'Light', Sun],
        ['dark', 'Dark', Moon],
        ['system', 'System', Monitor],
      ].map(([value, label, Icon]) => (
        <button
          key={value}
          type="button"
          aria-pressed={themePreference === value}
          onClick={() => setThemePreference(value)}
          className={`min-h-11 flex items-center justify-center gap-2 rounded-ctl border px-2 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${themePreference === value ? 'border-primary bg-primary/10 text-primary dark:text-blue-300' : 'border-light-border dark:border-dark-border text-light-text dark:text-dark-text hover:bg-light-bg dark:hover:bg-dark-bg'}`}
        >
          <Icon className="h-4 w-4" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
