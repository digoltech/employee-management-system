/* eslint-disable import/order -- simple-import-sort owns the grouping of these imports. */
import './landing.css';

import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { useTheme } from '../../context/themeContext';
import { actions, closing, hero, product, screenshots, story } from './content';

const Scene = lazy(() => import('../../components/landing/scene'));
class SceneBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
function Brand() {
  return (
    <a className="ml-brand" href="#top" aria-label="OneBranding home">
      <svg
        width="28"
        height="28"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        aria-hidden="true"
      >
        <path d="m3 8 9-5 9 5-9 5-9-5Zm0 4 9 5 9-5M3 16l9 5 9-5" />
      </svg>
      <span>
        one<span>branding</span>
      </span>
    </a>
  );
}
function CTA() {
  return (
    <Link className="ml-button" to="/login">
      {actions.workspace} <span aria-hidden="true">↗</span>
    </Link>
  );
}
function Hero() {
  return (
    <section className="ml-intro" id="top" aria-labelledby="ml-intro-title">
      <div className="ml-container">
        <div className="ml-intro-copy">
          <span className="ml-chapter-label">{hero.label}</span>
          <h1 id="ml-intro-title">
            {hero.title[0]}
            <span>{hero.title[1]}</span>
          </h1>
          <p>{hero.text}</p>
          <div className="ml-actions">
            <CTA />
            <a href="#opening" className="ml-text-link">
              {hero.link}
              <span aria-hidden="true">↓</span>
            </a>
          </div>
          <p className="ml-intro-audience">{hero.audience}</p>
        </div>
        <div
          className="ml-intro-art"
          role="img"
          aria-label="Illustrative connected workspace with people, attendance, tasks, leave, payroll and reports"
        >
          <div className="ml-intro-plinth ml-intro-plinth-back" />
          <div className="ml-intro-plinth ml-intro-plinth-front" />
          <div className="ml-intro-window">
            <div className="ml-intro-window-bar">
              <span>onebranding</span>
              <span>Illustrative workspace</span>
              <i />
            </div>
            <div className="ml-intro-workspace">
              <div className="ml-intro-sidebar" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
                <i />
              </div>
              <div className="ml-intro-dashboard">
                <div className="ml-intro-dashboard-heading">
                  <div>
                    <strong>{hero.previewTitle}</strong>
                    <p>{hero.previewText}</p>
                  </div>
                  <span aria-hidden="true">OB</span>
                </div>
                <div className="ml-intro-modules">
                  {hero.modules.map(module => (
                    <div
                      className={`ml-intro-module ml-intro-module-${module.style}`}
                      key={module.label}
                    >
                      <div className="ml-intro-symbol" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </div>
                      <strong>{module.label}</strong>
                      <span>{module.text}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
        <a className="ml-intro-next" href="#opening">
          <span>{hero.scrollLabel}</span>
          <span aria-hidden="true">Scroll to explore ↓</span>
        </a>
      </div>
    </section>
  );
}
function Header() {
  const { themePreference, setThemePreference } = useTheme();
  const [open, setOpen] = useState(false);
  const dialog = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const node = dialog.current;
    const trigger = document.activeElement;
    const previous = document.body.style.overflow;
    node.showModal();
    document.body.style.overflow = 'hidden';
    const media = window.matchMedia('(min-width:768px)');
    const onChange = event => {
      if (event.matches) setOpen(false);
    };
    media.addEventListener('change', onChange);
    return () => {
      media.removeEventListener('change', onChange);
      node.close();
      document.body.style.overflow = previous;
      trigger?.focus();
    };
  }, [open]);
  const links = [
    ['#how-it-works', 'How it works'],
    ['#product', 'Product preview'],
  ];
  return (
    <>
      <header className="ml-header">
        <div className="ml-container ml-nav">
          <Brand />
          <nav className="ml-desktop-nav" aria-label="Main navigation">
            {links.map(([href, label]) => (
              <a href={href} key={href}>
                {label}
              </a>
            ))}
          </nav>
          <div className="ml-nav-actions">
            <select
              aria-label="Appearance"
              value={themePreference}
              onChange={event => setThemePreference(event.target.value)}
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
            <Link className="ml-login" to="/login">
              {actions.login} <span aria-hidden="true">↗</span>
            </Link>
            <button
              className="ml-menu-button"
              aria-label="Open navigation"
              aria-expanded={open}
              aria-controls="ml-mobile-menu"
              aria-haspopup="dialog"
              onClick={() => setOpen(true)}
            >
              <span />
              <span />
            </button>
          </div>
        </div>
      </header>
      <dialog
        id="ml-mobile-menu"
        className="ml-menu"
        ref={dialog}
        aria-labelledby="ml-menu-heading"
        onCancel={() => setOpen(false)}
      >
        <div className="ml-menu-top">
          <span id="ml-menu-heading">OneBranding</span>
          <button aria-label="Close navigation" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
        <nav aria-label="Mobile navigation">
          {links.map(([href, label]) => (
            <a key={href} href={href} onClick={() => setOpen(false)}>
              {label}
              <span aria-hidden="true">↗</span>
            </a>
          ))}
          <Link to="/login">
            {actions.workspace} <span aria-hidden="true">↗</span>
          </Link>
        </nav>
      </dialog>
    </>
  );
}
function FallbackArt({ phase }) {
  return (
    <div className={`ml-fallback ml-fallback-${phase}`} aria-hidden="true">
      <div className="ml-fallback-base" />
      {['Attendance', 'Tasks', 'Payroll'].map((label, index) => (
        <div key={label} className={`ml-fallback-card ml-fallback-card-${index}`}>
          <strong>{label}</strong>
          <i />
          <i />
          <i />
        </div>
      ))}
    </div>
  );
}
function ProductIllustration({ item }) {
  return (
    <div
      className="ml-product-illustration"
      role="img"
      aria-label={`${item.alt}; illustrative screenshot placeholder`}
    >
      <aside className="ml-illustration-nav" aria-hidden="true">
        <span>Workspace</span>
        {product.features.map(feature => (
          <span className={feature === item.label ? 'is-active' : ''} key={feature}>
            {feature}
          </span>
        ))}
      </aside>
      <div className="ml-illustration-main">
        <div className="ml-illustration-heading">
          <div>
            <span className="ml-illustrative-label">Illustrative preview</span>
            <strong>{item.previewTitle}</strong>
          </div>
          <span className="ml-illustration-avatar" aria-hidden="true">
            OB
          </span>
        </div>
        <div className="ml-illustration-summaries">
          {item.previewCards.map((card, index) => (
            <div key={card}>
              <span>{card}</span>
              <div className={`ml-mini-graphic ml-mini-graphic-${index}`} aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </div>
            </div>
          ))}
        </div>
        <div className="ml-illustration-list">
          <span>Explore this view</span>
          {item.previewRows.map(([title, detail]) => (
            <div key={title}>
              <span className="ml-row-marker" aria-hidden="true" />
              <div>
                <strong>{title}</strong>
                <span>{detail}</span>
              </div>
              <span aria-hidden="true">↗</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
function ProductPreview() {
  const [selected, setSelected] = useState(0);
  const [failed, setFailed] = useState('');
  const refs = useRef([]);
  const onKey = event => {
    const next = {
      ArrowRight: (selected + 1) % screenshots.length,
      ArrowLeft: (selected + screenshots.length - 1) % screenshots.length,
      Home: 0,
      End: screenshots.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setSelected(next);
    refs.current[next]?.focus();
  };
  return (
    <section className="ml-product" id="product">
      <div className="ml-container">
        <div className="ml-product-heading">
          <h2>{product.title}</h2>
          <p>{product.text}</p>
        </div>
        <div className="ml-tabs" role="tablist" aria-label="Workspace previews" onKeyDown={onKey}>
          {screenshots.map((entry, index) => (
            <button
              key={entry.id}
              id={`ml-tab-${entry.id}`}
              role="tab"
              aria-selected={selected === index}
              aria-controls={`ml-panel-${entry.id}`}
              tabIndex={selected === index ? 0 : -1}
              onClick={() => setSelected(index)}
              ref={node => {
                refs.current[index] = node;
              }}
            >
              {entry.label}
            </button>
          ))}
        </div>
        {screenshots.map((item, index) => (
          <div
            className="ml-preview"
            key={item.id}
            id={`ml-panel-${item.id}`}
            role="tabpanel"
            aria-labelledby={`ml-tab-${item.id}`}
            hidden={selected !== index}
            tabIndex={0}
          >
            <div className="ml-preview-bar">
              <span className="ml-window-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>OneBranding / {item.label}</span>
            </div>
            {item.image && failed !== item.image ? (
              <img
                src={item.image}
                alt={item.alt}
                loading="lazy"
                onError={() => setFailed(item.image)}
              />
            ) : (
              <ProductIllustration item={item} />
            )}
            <p className="ml-preview-caption">{item.caption}</p>
          </div>
        ))}
        <ul className="ml-features" aria-label="Workspace features">
          {product.features.map(feature => (
            <li key={feature}>{feature}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
export default function Home() {
  const { theme, preferences } = useTheme();
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const [activeChapter, setActiveChapter] = useState(0);
  const [systemReduced, setSystemReduced] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const storyRef = useRef(null);
  const reduced = systemReduced || preferences.motion === 'reduced';
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = event => setSystemReduced(event.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    const previous = document.title;
    document.title = 'OneBranding | Your team. Working as one.';
    const existing = document.querySelector('meta[name="description"]');
    const meta = existing || document.createElement('meta');
    const old = meta.getAttribute('content');
    meta.name = 'description';
    meta.content =
      'Manage attendance, leave, tasks, and payroll in one employee workspace. See who’s here, follow daily work, and review the details behind every salary with OneBranding.';
    if (!existing) document.head.appendChild(meta);
    return () => {
      document.title = previous;
      if (!existing) meta.remove();
      else if (old === null) meta.removeAttribute('content');
      else meta.content = old;
    };
  }, []);
  return (
    <div className={`ml ${ready ? 'is-scene-ready' : ''}`} data-theme={theme}>
      <a className="ml-skip" href="#top">
        Skip to content
      </a>
      <Header />
      <Hero />
      <div className="ml-story" ref={storyRef}>
        {story.map((chapter, index) => (
          <section
            className={`ml-chapter ${index === 0 ? 'ml-hero' : ''}`}
            id={chapter.id}
            key={chapter.id}
          >
            <div className="ml-container ml-chapter-grid">
              <div className="ml-copy">
                <span className="ml-chapter-label">{chapter.label}</span>
                <h2 className={index === 0 ? 'ml-story-opening-title' : undefined}>
                  {chapter.title}
                </h2>
                <p>{chapter.text}</p>
                {chapter.contrast && (
                  <div className="ml-problem-solution">
                    <div>
                      <span>{actions.friction}</span>
                      <p>{chapter.contrast.problem}</p>
                    </div>
                    <div>
                      <span>{actions.solution}</span>
                      <p>{chapter.contrast.solution}</p>
                    </div>
                    <small>{chapter.detail}</small>
                  </div>
                )}
                {index === 0 && (
                  <>
                    <div className="ml-actions">
                      <CTA />
                      <a href="#how-it-works" className="ml-text-link">
                        {actions.explore} <span aria-hidden="true">↓</span>
                      </a>
                    </div>
                    <button
                      className="ml-pause"
                      onClick={() => setPaused(value => !value)}
                      aria-pressed={paused || reduced}
                      disabled={reduced}
                    >
                      {reduced ? 'Reduced motion' : paused ? 'Resume animation' : 'Pause animation'}
                    </button>
                  </>
                )}
                {chapter.labels && (
                  <ul className="ml-labels">
                    {chapter.labels.map(label => (
                      <li key={label}>{label}</li>
                    ))}
                  </ul>
                )}
                {chapter.steps && (
                  <ol className="ml-process">
                    {chapter.steps.map((step, stepIndex) => (
                      <li key={step.title}>
                        <span>0{stepIndex + 1}</span>
                        <div>
                          <strong>{step.title}</strong>
                          <p>{step.text}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
                {chapter.benefits && (
                  <ul className="ml-benefits">
                    {chapter.benefits.map(benefit => (
                      <li key={benefit.title}>
                        <strong>{benefit.title}</strong>
                        <span>{benefit.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        ))}
        <div className="ml-travel-track" aria-hidden="true">
          <div className="ml-container ml-travel-rail">
            <div className="ml-travel-stage">
              <FallbackArt phase={Math.min(activeChapter, 3)} />
              <SceneBoundary>
                <Suspense fallback={null}>
                  <Scene
                    storyRef={storyRef}
                    paused={paused}
                    reduced={reduced}
                    onReady={setReady}
                    onChapter={setActiveChapter}
                  />
                </Suspense>
              </SceneBoundary>
              <span className="ml-art-caption">
                {story[activeChapter].sceneLabel}
                <span>
                  {String(activeChapter + 1).padStart(2, '0')} /{' '}
                  {String(story.length).padStart(2, '0')}
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>
      <ProductPreview />
      <section className="ml-closing" id="start">
        <div className="ml-container">
          <h2>{closing.title}</h2>
          <p>{closing.text}</p>
          <CTA />
          <p className="ml-closing-note">{closing.note}</p>
        </div>
      </section>
      <footer className="ml-footer">
        <div className="ml-container">
          <Brand />
          <span>© {new Date().getFullYear()} OneBranding</span>
          <nav aria-label="Footer navigation">
            <Link to="/login">{actions.login}</Link>
            <a href="#top">Back to top ↑</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
