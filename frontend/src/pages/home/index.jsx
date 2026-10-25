import './landing.css';

import {
  ArrowDown,
  ArrowRight,
  BarChart3,
  CalendarDays,
  Check,
  CheckCheck,
  Clock3,
  Layers3,
  Menu,
  Moon,
  Pause,
  Play,
  ShieldCheck,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

// import/order conflicts with this repository's simple-import-sort grouping here.
// eslint-disable-next-line import/order
import { useTheme } from '../../context/themeContext';
import { chapters, faqs, features, screenshots } from './content';

const Scene = lazy(() => import('../../components/landing/scene'));
const icons = {
  users: Users,
  clock: Clock3,
  calendar: CalendarDays,
  tasks: CheckCheck,
  wallet: Wallet,
};

class SceneBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
function WorkspaceLink() {
  return (
    <Link className="lp-button" to="/login">
      Enter your workspace
      <ArrowRight size={17} />
    </Link>
  );
}
function Brand() {
  return (
    <a href="#top" className="lp-brand" aria-label="OneBranding home">
      <span className="lp-brand-mark">
        <Layers3 size={22} />
      </span>
      <span>
        one<span className="lp-brand-light">branding</span>
        <small>THE PEOPLE WORKSPACE</small>
      </span>
    </a>
  );
}
function Screenshot({ item, compact = false }) {
  const [failedImage, setFailedImage] = useState('');
  return (
    <div className={`lp-screen ${compact ? 'lp-screen-compact' : ''}`}>
      <div className="lp-screen-toolbar">
        <span className="lp-window-dots">
          <i />
          <i />
          <i />
        </span>
        <span>onebranding / {item.label.toLowerCase()}</span>
        <ShieldCheck size={12} />
      </div>
      {item.image && failedImage !== item.image ? (
        <img
          src={item.image}
          alt={item.alt}
          loading="lazy"
          onError={() => setFailedImage(item.image)}
        />
      ) : (
        <div
          className="lp-screen-placeholder"
          role="img"
          aria-label={`${item.alt} — screenshot placeholder`}
        >
          <div className="lp-mock-sidebar">
            <Layers3 size={18} />
            {[0, 1, 2, 3, 4].map(n => (
              <i key={n} />
            ))}
          </div>
          <div className="lp-mock-content">
            <div className="lp-mock-heading">
              <span>{item.label}</span>
              <i />
            </div>
            <div className="lp-mock-stats">
              {[0, 1, 2].map(n => (
                <div key={n}>
                  <i />
                  <b />
                  <i />
                </div>
              ))}
            </div>
            <div className="lp-mock-chart">
              {[38, 65, 46, 80, 59, 92, 72, 100, 82, 110, 96, 125].map((height, n) => (
                <i key={n} style={{ height: `${height / (compact ? 1.7 : 1)}px` }} />
              ))}
            </div>
            <div className="lp-placeholder-label">
              <span>YOUR PRODUCT, IN FOCUS</span>
              <strong>{item.label} screenshot</strong>
              <small>Reserved for your product capture</small>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
function Showcase() {
  const [active, setActive] = useState(0);
  const tabs = useRef([]);
  const selectWithKeyboard = event => {
    let next = active;
    if (event.key === 'ArrowRight') next = (active + 1) % screenshots.length;
    else if (event.key === 'ArrowLeft')
      next = (active + screenshots.length - 1) % screenshots.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = screenshots.length - 1;
    else return;
    event.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  };
  return (
    <section className="lp-section lp-showcase" id="platform">
      <div className="lp-container">
        <div className="lp-section-heading">
          <span className="lp-eyebrow">A CLOSER LOOK</span>
          <h2>
            See the bigger picture.
            <br />
            <span>Keep every detail.</span>
          </h2>
          <p>Explore the views that bring your everyday operations together.</p>
        </div>
        <div
          className="lp-tabs"
          role="tablist"
          aria-label="Product screenshots"
          onKeyDown={selectWithKeyboard}
        >
          {screenshots.map((item, index) => (
            <button
              key={item.id}
              ref={node => {
                tabs.current[index] = node;
              }}
              id={`tab-${item.id}`}
              role="tab"
              aria-selected={active === index}
              aria-controls={`panel-${item.id}`}
              tabIndex={active === index ? 0 : -1}
              onClick={() => setActive(index)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {screenshots.map((item, index) => (
          <div
            key={item.id}
            role="tabpanel"
            id={`panel-${item.id}`}
            aria-labelledby={`tab-${item.id}`}
            hidden={active !== index}
            tabIndex={0}
          >
            <Screenshot item={item} />
            <div className="lp-showcase-caption">
              <h3>{item.caption}</h3>
              <p>{item.description}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
export default function Home() {
  const { theme, toggleTheme, preferences } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [systemReduced, setSystemReduced] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [sceneReady, setSceneReady] = useState(false);
  const stage = useRef(null);
  const reduced = systemReduced || preferences.motion === 'reduced';
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = event => setSystemReduced(event.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    const oldTitle = document.title;
    document.title = 'OneBranding | A clearer workday';
    const existing = document.querySelector('meta[name="description"]');
    const meta = existing || document.createElement('meta');
    const previous = meta.getAttribute('content');
    meta.name = 'description';
    meta.content =
      'Bring employee records, attendance, leave, tasks, and payroll into one connected workspace. Discover a clearer workday with OneBranding.';
    if (!existing) document.head.appendChild(meta);
    return () => {
      document.title = oldTitle;
      if (!existing) meta.remove();
      else if (previous === null) meta.removeAttribute('content');
      else meta.content = previous;
    };
  }, []);
  useEffect(() => {
    const close = event => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, []);
  return (
    <div className="lp" id="top">
      <a className="lp-skip" href="#landing-content">
        Skip to content
      </a>
      <header className="lp-header">
        <div className="lp-nav lp-container">
          <Brand />
          <nav
            className={menuOpen ? 'lp-navigation is-open' : 'lp-navigation'}
            id="landing-navigation"
            aria-label="Main navigation"
          >
            <a href="#story" onClick={() => setMenuOpen(false)}>
              The story
            </a>
            <a href="#features" onClick={() => setMenuOpen(false)}>
              Features
            </a>
            <a href="#platform" onClick={() => setMenuOpen(false)}>
              Platform
            </a>
            <a href="#faq" onClick={() => setMenuOpen(false)}>
              FAQ
            </a>
            <Link className="lp-mobile-login" to="/login">
              Enter your workspace <ArrowRight size={16} />
            </Link>
          </nav>
          <div className="lp-nav-actions">
            <button
              className="lp-icon-button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <Link className="lp-nav-login" to="/login">
              Workspace <ArrowRight size={15} />
            </Link>
            <button
              className="lp-icon-button lp-menu-toggle"
              aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={menuOpen}
              aria-controls="landing-navigation"
              onClick={() => setMenuOpen(value => !value)}
            >
              {menuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
      </header>
      <div id="landing-content">
        <div className="lp-opening" ref={stage}>
          <div className="lp-stage" aria-hidden="true">
            <div className={`lp-static-art ${sceneReady ? 'is-rendered' : ''}`}>
              <div />
              <div />
              <div />
            </div>
            <SceneBoundary>
              <Suspense fallback={null}>
                <Scene
                  stageRef={stage}
                  paused={paused}
                  reduced={reduced}
                  theme={theme}
                  onReady={setSceneReady}
                />
              </Suspense>
            </SceneBoundary>
          </div>
          <section className="lp-hero">
            <div className="lp-container lp-hero-inner">
              <div className="lp-hero-copy">
                <span className="lp-eyebrow">
                  <i /> PEOPLE. PROCESS. POSSIBILITY.
                </span>
                <h1>
                  Great teams
                  <br />
                  deserve a<br />
                  <span>clearer workday.</span>
                </h1>
                <p>
                  Less scattered work. More shared momentum. Bring your people, attendance, and
                  everyday operations into one connected workspace.
                </p>
                <div className="lp-hero-ctas">
                  <WorkspaceLink />
                  <a className="lp-text-link" href="#story">
                    Explore the platform <ArrowDown size={16} />
                  </a>
                </div>
                <div className="lp-hero-note">
                  <span className="lp-mini-line" /> Built around people. Designed for the everyday.
                </div>
              </div>
              <div className="lp-art-caption">
                <span className="lp-orbit-label lp-orbit-label-one">
                  <i /> People
                </span>
                <span className="lp-orbit-label lp-orbit-label-two">
                  <i /> Work
                </span>
                <span className="lp-orbit-label lp-orbit-label-three">
                  <i /> Together
                </span>
                <span className="lp-art-index">01 — EVERYTHING CONNECTED</span>
              </div>
              <div className="lp-hero-bottom">
                <span>ONE WORKSPACE. A BETTER RHYTHM.</span>
                <a href="#story">
                  Scroll to discover <ArrowDown size={13} />
                </a>
                <button
                  className="lp-motion"
                  aria-pressed={paused || reduced}
                  disabled={reduced}
                  onClick={() => setPaused(value => !value)}
                >
                  {paused || reduced ? <Play size={12} /> : <Pause size={12} />}
                  {reduced ? 'Reduced motion' : paused ? 'Resume motion' : 'Pause motion'}
                </button>
              </div>
            </div>
          </section>
          <section className="lp-challenge lp-container" id="story">
            <span className="lp-eyebrow">THE EVERYDAY DISCONNECT</span>
            <h2>
              Your people are connected.
              <br />
              <span>Your processes should be, too.</span>
            </h2>
            <p>
              A check-in here. A leave request there. Another spreadsheet before payday. When work
              lives in different places, the bigger picture gets lost.
            </p>
            <div className="lp-fragments">
              <span>
                <Clock3 size={16} /> Attendance records
              </span>
              <span>
                <CalendarDays size={16} /> Leave requests
              </span>
              <span>
                <CheckCheck size={16} /> Daily tasks
              </span>
              <span>
                <Wallet size={16} /> Payroll details
              </span>
            </div>
            <div className="lp-story-divider">
              <span>LET’S BRING IT TOGETHER</span>
              <ArrowDown size={22} />
            </div>
          </section>
          <section className="lp-transformation lp-container">
            <div className="lp-section-heading">
              <span className="lp-eyebrow">FROM SCATTERED TO SYNCHRONIZED</span>
              <h2>
                Bring every workday
                <br />
                <span>into focus.</span>
              </h2>
            </div>
            {chapters.map(chapter => (
              <article className="lp-chapter" key={chapter.number}>
                <div className="lp-chapter-copy">
                  <span className="lp-chapter-number">/ {chapter.number}</span>
                  <h3>{chapter.title}</h3>
                  <p>{chapter.text}</p>
                  <ul>
                    {chapter.tags.map(tag => (
                      <li key={tag}>
                        <Check size={14} />
                        {tag}
                      </li>
                    ))}
                  </ul>
                </div>
                <Screenshot
                  item={screenshots.find(item => item.id === chapter.screenshot)}
                  compact
                />
              </article>
            ))}
          </section>
        </div>
        <section className="lp-section lp-features" id="features">
          <div className="lp-container">
            <div className="lp-split-heading">
              <div>
                <span className="lp-eyebrow">BUILT FOR THE WHOLE WORKDAY</span>
                <h2>
                  One workspace.
                  <br />
                  <span>Every moving part.</span>
                </h2>
              </div>
              <p>The essentials your team needs, connected in a place that feels simple to use.</p>
            </div>
            <div className="lp-feature-grid">
              {features.map((feature, index) => {
                const Icon = icons[feature.icon];
                return (
                  <article
                    key={feature.label}
                    className={`lp-feature ${feature.wide ? 'lp-feature-wide' : ''}`}
                  >
                    <div className="lp-feature-top">
                      <span className="lp-feature-icon">
                        <Icon size={23} />
                      </span>
                      <span className="lp-feature-index">0{index + 1}</span>
                    </div>
                    <span className="lp-feature-label">{feature.label}</span>
                    <h3>{feature.title}</h3>
                    <p>{feature.text}</p>
                    {feature.wide && (
                      <div className="lp-feature-decoration" aria-hidden="true">
                        {[0, 1, 2, 3, 4, 5].map(n => (
                          <i key={n} />
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </section>
        <Showcase />
        <section className="lp-section lp-roles">
          <div className="lp-container">
            <div className="lp-section-heading">
              <span className="lp-eyebrow">SAME TEAM. SHARED MOMENTUM.</span>
              <h2>
                A shared workspace.
                <br />
                <span>The right view for everyone.</span>
              </h2>
            </div>
            <div className="lp-role-grid">
              <article>
                <span className="lp-role-icon">
                  <BarChart3 size={26} />
                </span>
                <span className="lp-eyebrow">FOR ADMINISTRATORS</span>
                <h3>See the whole picture.</h3>
                <p>
                  Bring people and operations into view. Review attendance, manage requests,
                  organize tasks, and keep payroll details close at hand.
                </p>
                <span className="lp-role-footer">
                  <Check size={15} /> Clarity to make the next decision.
                </span>
              </article>
              <article>
                <span className="lp-role-icon">
                  <Users size={26} />
                </span>
                <span className="lp-eyebrow">FOR EMPLOYEES</span>
                <h3>Make the everyday easier.</h3>
                <p>
                  Check in, request leave, share work updates, and keep your profile up to date.
                  Your essentials, in your own workspace.
                </p>
                <span className="lp-role-footer">
                  <Check size={15} /> More ownership of your workday.
                </span>
              </article>
            </div>
          </div>
        </section>
        <section className="lp-section lp-faq" id="faq">
          <div className="lp-container lp-faq-layout">
            <div>
              <span className="lp-eyebrow">GOOD QUESTIONS. CLEAR ANSWERS.</span>
              <h2>
                A little clarity
                <br />
                <span>before you step inside.</span>
              </h2>
            </div>
            <div>
              {faqs.map((faq, index) => (
                <details key={faq.question}>
                  <summary>
                    <span className="lp-faq-number">0{index + 1}</span>
                    {faq.question}
                    <span className="lp-faq-plus" aria-hidden="true">
                      +
                    </span>
                  </summary>
                  <p>{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
        <section className="lp-final">
          <div className="lp-container">
            <span className="lp-eyebrow">YOUR NEXT CHAPTER STARTS HERE</span>
            <h2>
              Less chasing updates.
              <br />
              <span>More moving forward.</span>
            </h2>
            <p>Give your people and processes a place to come together.</p>
            <WorkspaceLink />
            <div className="lp-final-orbit" aria-hidden="true" />
          </div>
        </section>
      </div>
      <footer className="lp-footer lp-container">
        <Brand />
        <p>People at the center. Everything connected.</p>
        <nav aria-label="Footer navigation">
          <a href="#story">The story</a>
          <a href="#features">Features</a>
          <Link to="/login">
            Workspace <ArrowRight size={12} />
          </Link>
        </nav>
        <div className="lp-footer-bottom">
          <span>© {new Date().getFullYear()} OneBranding</span>
          <span>A clearer way to work, together.</span>
        </div>
      </footer>
    </div>
  );
}
