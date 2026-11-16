import { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext();
const defaults = {
  textSize: 'default',
  tableSpacing: 'comfortable',
  motion: 'system',
  font: 'poppins',
  contrast: 'standard',
  contentWidth: 'standard',
  lineSpacing: 'standard',
  linkStyle: 'standard',
};
const read = (key, fallback) => {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Preferences still apply for this session. */
  }
};
const readPreferences = () => {
  try {
    const saved = JSON.parse(read('ui-preferences', '{}'));
    return {
      textSize: ['small', 'default', 'large'].includes(saved?.textSize)
        ? saved.textSize
        : defaults.textSize,
      tableSpacing: ['comfortable', 'compact'].includes(saved?.tableSpacing)
        ? saved.tableSpacing
        : defaults.tableSpacing,
      motion: ['system', 'reduced'].includes(saved?.motion) ? saved.motion : defaults.motion,
      font: ['poppins', 'system'].includes(saved?.font) ? saved.font : defaults.font,
      contrast: ['standard', 'high'].includes(saved?.contrast) ? saved.contrast : defaults.contrast,
      contentWidth: ['standard', 'wide'].includes(saved?.contentWidth)
        ? saved.contentWidth
        : defaults.contentWidth,
      lineSpacing: ['standard', 'relaxed'].includes(saved?.lineSpacing)
        ? saved.lineSpacing
        : defaults.lineSpacing,
      linkStyle: ['standard', 'underlined'].includes(saved?.linkStyle)
        ? saved.linkStyle
        : defaults.linkStyle,
    };
  } catch {
    return defaults;
  }
};
const readTheme = () => {
  const saved = read('theme-preference', read('theme', 'system'));
  return ['light', 'dark', 'system'].includes(saved) ? saved : 'system';
};

export const ThemeProvider = ({ children }) => {
  const [themePreference, setThemePreference] = useState(readTheme);
  const [preferences, setPreferences] = useState(readPreferences);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  const [systemReducedMotion, setSystemReducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const theme = themePreference === 'system' ? (systemDark ? 'dark' : 'light') : themePreference;

  useEffect(() => {
    const colorQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onColor = event => setSystemDark(event.matches);
    const onMotion = event => setSystemReducedMotion(event.matches);
    const onStorage = event => {
      if (!event.key || event.key === 'theme-preference') setThemePreference(readTheme());
      if (!event.key || event.key === 'ui-preferences') setPreferences(readPreferences());
    };
    colorQuery.addEventListener('change', onColor);
    motionQuery.addEventListener('change', onMotion);
    window.addEventListener('storage', onStorage);
    return () => {
      colorQuery.removeEventListener('change', onColor);
      motionQuery.removeEventListener('change', onMotion);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
    root.dataset.uiTextSize = preferences.textSize;
    root.dataset.uiTableSpacing = preferences.tableSpacing;
    root.dataset.uiReducedMotion = String(preferences.motion === 'reduced' || systemReducedMotion);
    root.dataset.uiFont = preferences.font;
    root.dataset.uiContrast = preferences.contrast;
    root.dataset.uiContentWidth = preferences.contentWidth;
    root.dataset.uiLineSpacing = preferences.lineSpacing;
    root.dataset.uiLinkStyle = preferences.linkStyle;
    write('theme', theme);
    write('theme-preference', themePreference);
    write('ui-preferences', JSON.stringify(preferences));
  }, [theme, themePreference, preferences, systemReducedMotion]);

  const toggleTheme = () => setThemePreference(theme === 'dark' ? 'light' : 'dark');
  const updatePreference = (key, value) =>
    setPreferences(current => ({ ...current, [key]: value }));
  const resetPreferences = () => {
    setPreferences(defaults);
    setThemePreference('system');
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        toggleTheme,
        themePreference,
        setThemePreference,
        preferences,
        updatePreference,
        resetPreferences,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
