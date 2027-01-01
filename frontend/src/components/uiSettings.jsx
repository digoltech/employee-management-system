import { RotateCcw } from 'lucide-react';
import React from 'react';

import { useTheme } from '../context/themeContext';
import ThemePicker from './themePicker';

const choices = [
  {
    key: 'font',
    label: 'Font',
    description: 'Choose the dashboard typeface that is easiest for you to read.',
    options: [
      ['poppins', 'Poppins'],
      ['system', 'Device font'],
    ],
  },
  {
    key: 'textSize',
    label: 'Text size',
    description: 'Adjust text and controls throughout the dashboard.',
    options: [
      ['small', 'Smaller'],
      ['default', 'Default'],
      ['large', 'Larger'],
    ],
  },
  {
    key: 'tableSpacing',
    label: 'Table spacing',
    description: 'Choose more breathing room or fit more rows on screen.',
    options: [
      ['comfortable', 'Comfortable'],
      ['compact', 'Compact'],
    ],
  },
  {
    key: 'contentWidth',
    label: 'Page width',
    description: 'Use more of the screen on wide displays.',
    options: [
      ['standard', 'Standard'],
      ['wide', 'Wide'],
    ],
  },
  {
    key: 'lineSpacing',
    label: 'Reading spacing',
    description: 'Add space between lines in descriptions and lists.',
    options: [
      ['standard', 'Standard'],
      ['relaxed', 'Relaxed'],
    ],
  },
  {
    key: 'linkStyle',
    label: 'Links',
    description: 'Underline text links so they stand out from ordinary text.',
    options: [
      ['standard', 'Standard'],
      ['underlined', 'Always underlined'],
    ],
  },
  {
    key: 'motion',
    label: 'Motion',
    description: 'Follow your device preference or reduce animations and transitions.',
    options: [
      ['system', 'Follow device'],
      ['reduced', 'Reduce motion'],
    ],
  },
  {
    key: 'contrast',
    label: 'Contrast',
    description: 'Strengthen borders and focus outlines across the dashboard.',
    options: [
      ['standard', 'Standard'],
      ['high', 'Higher contrast'],
    ],
  },
];

export default function UISettings() {
  const { preferences, updatePreference, resetPreferences } = useTheme();
  return (
    <section className="rounded-card border border-light-border bg-light-card p-5 text-light-text shadow-card dark:border-dark-border dark:bg-dark-card dark:text-dark-text sm:p-7">
      <div className="mb-5 border-b border-light-border dark:border-dark-border pb-5">
        <h2 className="text-xl font-semibold tracking-[-0.02em]">Appearance</h2>
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
          Adjust how the dashboard looks. Changes apply instantly in this browser.
        </p>
      </div>
      <div className="grid gap-4 border-b border-light-border dark:border-dark-border pb-6 sm:grid-cols-2 sm:items-center">
        <div>
          <h3 className="text-base font-medium">Theme</h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Choose an appearance or follow your device.
          </p>
        </div>
        <ThemePicker />
      </div>
      {choices.map(({ key, label, description, options }) => (
        <div
          key={key}
          className="grid gap-4 border-b border-light-border dark:border-dark-border py-6 sm:grid-cols-2 sm:items-center"
        >
          <div>
            <label htmlFor={`ui-${key}`} className="font-medium">
              {label}
            </label>
            <p id={`ui-${key}-help`} className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {description}
            </p>
          </div>
          <select
            id={`ui-${key}`}
            aria-describedby={`ui-${key}-help`}
            value={preferences[key]}
            onChange={event => updatePreference(key, event.target.value)}
            className="min-h-11 w-full rounded-ctl border border-light-border bg-white px-3 py-2 text-[13.5px] text-light-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 dark:border-dark-border dark:bg-dark-bg dark:text-dark-text"
          >
            {options.map(([value, title]) => (
              <option key={value} value={value}>
                {title}
              </option>
            ))}
          </select>
        </div>
      ))}
      <div className="flex flex-wrap justify-between items-center gap-4 pt-6">
        <p className="text-xs text-gray-500 dark:text-gray-400">
          These preferences apply to your view.
        </p>
        <button
          type="button"
          onClick={resetPreferences}
          className="inline-flex min-h-11 items-center gap-2 rounded-ctl border border-light-border bg-white px-4 py-2 text-sm font-medium text-gray-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-dark-border dark:bg-dark-card dark:text-gray-300 dark:hover:bg-white/5"
        >
          <RotateCcw className="h-4 w-4" />
          Reset to defaults
        </button>
      </div>
    </section>
  );
}
