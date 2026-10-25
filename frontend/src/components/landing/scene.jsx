import { useEffect, useRef } from 'react';
import {
  ACESFilmicToneMapping,
  AmbientLight,
  BoxGeometry,
  DirectionalLight,
  Group,
  IcosahedronGeometry,
  MathUtils,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  TorusGeometry,
  WebGLRenderer,
} from 'three';

// Owns all GPU resources; the landing content never imports Three.js directly.
export default function LandingScene({ stageRef, paused, reduced, theme, onReady }) {
  const host = useRef(null);
  const controls = useRef({ paused, reduced, theme });
  const redraw = useRef(() => {});
  useEffect(() => {
    controls.current = { paused, reduced, theme };
    redraw.current();
  }, [paused, reduced, theme]);
  useEffect(() => {
    const container = host.current;
    const stage = stageRef.current;
    if (!container || !stage) return undefined;
    let renderer;
    try {
      renderer = new WebGLRenderer({
        alpha: true,
        antialias: window.innerWidth >= 768,
        powerPreference: 'low-power',
      });
    } catch {
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);
    const scene = new Scene();
    const camera = new PerspectiveCamera(34, 1, 0.1, 60);
    camera.position.set(0, 0, 13);
    const sculpture = new Group();
    scene.add(sculpture);
    const materials = [
      new MeshPhysicalMaterial({
        color: '#1565c0',
        metalness: 0.55,
        roughness: 0.23,
        clearcoat: 1,
      }),
      new MeshPhysicalMaterial({
        color: '#8ccaff',
        metalness: 0.35,
        roughness: 0.19,
        clearcoat: 1,
      }),
      new MeshPhysicalMaterial({ color: '#3184dd', metalness: 0.4, roughness: 0.24, clearcoat: 1 }),
    ];
    const mobile = window.innerWidth < 768;
    const rings = [];
    const geometries = [];
    for (let i = 0; i < 3; i++) {
      const geometry = new TorusGeometry(
        1.5 + i * 0.12,
        0.22 - i * 0.025,
        mobile ? 12 : 24,
        mobile ? 72 : 120,
        Math.PI * 1.77
      );
      geometries.push(geometry);
      const ring = new Mesh(geometry, materials[i]);
      ring.rotation.set(0.55 + i * 0.75, 0.3 + i * 0.8, -0.4 + i * 0.65);
      sculpture.add(ring);
      rings.push(ring);
    }
    const coreGeometry = new IcosahedronGeometry(0.64, 1);
    geometries.push(coreGeometry);
    const core = new Mesh(coreGeometry, materials[1]);
    sculpture.add(core);
    const tileGeometry = new BoxGeometry(0.22, 0.34, 0.1, 1, 1, 1);
    geometries.push(tileGeometry);
    const tiles = Array.from({ length: mobile ? 8 : 14 }, (_, i) => {
      const tile = new Mesh(tileGeometry, materials[i % 3]);
      const angle = (i * Math.PI * 2) / (mobile ? 8 : 14);
      tile.userData = { angle, radius: 2.5 + (i % 3) * 0.22 };
      sculpture.add(tile);
      return tile;
    });
    scene.add(new AmbientLight('#b6d6ff', 2.3));
    const key = new DirectionalLight('#ffffff', 5);
    key.position.set(-3, 5, 5);
    scene.add(key);
    const rim = new PointLight('#5ca6ff', 45, 20);
    rim.position.set(4, 0, 3);
    scene.add(rim);
    const fill = new DirectionalLight('#8abaff', 3);
    fill.position.set(2, -4, -2);
    scene.add(fill);
    let frame = 0;
    let visible = true;
    let lost = false;
    let disposed = false;
    let time = 0;
    let previous = 0;
    let width = 1;
    let height = 1;
    let progress = 0;
    const pointer = { x: 0, y: 0 };
    const render = now => {
      frame = 0;
      if (disposed || lost || !visible || document.hidden) {
        previous = 0;
        return;
      }
      const state = controls.current;
      const still = state.paused || state.reduced;
      const delta = previous ? Math.min((now - previous) / 1000, 0.05) : 0;
      previous = now;
      if (!still) time += delta;
      const bounds = stage.getBoundingClientRect();
      if (state.reduced) progress = 0.8;
      else if (!state.paused)
        progress = MathUtils.clamp(-bounds.top / Math.max(1, bounds.height - height), 0, 1);
      const aspect = width / height;
      const portraitLayout = window.innerWidth < 768;
      sculpture.position.set(portraitLayout ? 0 : aspect * 1.32, portraitLayout ? -3.6 : 0.15, 0);
      const scale = portraitLayout ? 0.65 : Math.min(0.98, aspect * 0.85);
      sculpture.scale.setScalar(scale);
      if (!still) {
        sculpture.rotation.y = Math.sin(time * 0.16) * 0.2 + pointer.x * 0.1 + progress * 0.65;
        sculpture.rotation.z = -0.18 + Math.sin(time * 0.12) * 0.05;
        sculpture.rotation.x = pointer.y * 0.07;
        core.rotation.y = time * 0.16;
      }
      rings.forEach((ring, index) => {
        ring.position.x = (1 - progress) * Math.sin(index * 2) * 0.35;
      });
      tiles.forEach((tile, index) => {
        const angle = tile.userData.angle + time * 0.045;
        const radius = MathUtils.lerp(tile.userData.radius, 1.95, progress);
        tile.position.set(
          Math.cos(angle) * radius,
          Math.sin(angle) * radius,
          Math.sin(angle * 2) * 0.65
        );
        tile.rotation.set(angle * 0.3, angle, angle + Math.PI / 4);
        tile.scale.setScalar(1 - progress * 0.45);
        if (index % 3 === 0) tile.position.z += 0.4;
      });
      const dark = state.theme === 'dark';
      materials[0].color.set(dark ? '#267cdb' : '#1565c0');
      renderer.render(scene, camera);
      onReady(true);
      if (!still) frame = requestAnimationFrame(render);
    };
    const wake = () => {
      if (!frame && !disposed && !lost) frame = requestAnimationFrame(render);
    };
    redraw.current = wake;
    const resize = () => {
      width = container.clientWidth;
      height = container.clientHeight;
      renderer.setSize(width, height);
      camera.aspect = width / Math.max(1, height);
      // Portrait needs more vertical room for the sculpture below the hero copy.
      camera.fov = window.innerWidth < 768 ? 46 : 34;
      camera.updateProjectionMatrix();
      wake();
    };
    const observer = new window.ResizeObserver(resize);
    observer.observe(container);
    const intersection = new window.IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      if (!visible) {
        cancelAnimationFrame(frame);
        frame = 0;
        previous = 0;
      } else wake();
    });
    intersection.observe(container);
    const move = event => {
      if (controls.current.reduced || controls.current.paused) return;
      pointer.x = event.clientX / window.innerWidth - 0.5;
      pointer.y = event.clientY / window.innerHeight - 0.5;
    };
    const visibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
        previous = 0;
      } else wake();
    };
    const contextLost = event => {
      event.preventDefault();
      lost = true;
      cancelAnimationFrame(frame);
      frame = 0;
      onReady(false);
    };
    const contextRestored = () => {
      lost = false;
      wake();
    };
    renderer.domElement.addEventListener('webglcontextlost', contextLost);
    renderer.domElement.addEventListener('webglcontextrestored', contextRestored);
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('scroll', wake, { passive: true });
    document.addEventListener('visibilitychange', visibility);
    resize();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      intersection.disconnect();
      redraw.current = () => {};
      window.removeEventListener('pointermove', move);
      window.removeEventListener('scroll', wake);
      document.removeEventListener('visibilitychange', visibility);
      renderer.domElement.removeEventListener('webglcontextlost', contextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', contextRestored);
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
      renderer.dispose();
      renderer.domElement.remove();
      onReady(false);
    };
  }, [stageRef, onReady]);
  return <div ref={host} style={{ width: '100%', height: '100%' }} />;
}
