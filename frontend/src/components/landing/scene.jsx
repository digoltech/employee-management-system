import { useEffect, useRef } from 'react';
import {
  ACESFilmicToneMapping,
  AmbientLight,
  DirectionalLight,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';

import { createWorkspace } from './models';
import { fitDistance, getStoryPose, locateChapter, sceneOrder } from './timeline';

export default function LandingScene({ storyRef, paused, reduced, onReady, onChapter }) {
  const host = useRef(null);
  const state = useRef({ paused, reduced });
  const refresh = useRef(() => {});
  useEffect(() => {
    state.current = { paused, reduced };
    refresh.current();
  }, [paused, reduced]);
  useEffect(() => {
    const element = host.current;
    const region = storyRef.current;
    if (!element || !region) return undefined;
    let renderer;
    try {
      renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    } catch {
      return undefined;
    }
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.info.autoReset = false;
    element.appendChild(renderer.domElement);
    const scene = new Scene();
    const camera = new PerspectiveCamera(32, 1, 0.1, 60);
    const target = new Vector3(0, -0.05, 0);
    scene.add(new AmbientLight('#dce9f8', 2));
    const key = new DirectionalLight('#ffffff', 3);
    key.position.set(-3, 5, 6);
    scene.add(key);
    const fill = new DirectionalLight('#85bdff', 1.1);
    fill.position.set(4, 1, -2);
    scene.add(fill);
    const workspace = createWorkspace();
    scene.add(workspace.world);
    let positions = [];
    let frame = 0;
    let visible = true;
    let disposed = false;
    let lost = false;
    let ready = false;
    let time = 0;
    let last = 0;
    let phase = 0;
    let width = 1;
    let height = 1;
    let metricsTime = 0;
    let activeChapter = -1;
    const markReady = value => {
      if (value !== ready) {
        ready = value;
        onReady(value);
      }
    };
    const wake = () => {
      if (!frame && !disposed && !lost && visible && !document.hidden)
        frame = requestAnimationFrame(render);
    };
    const applyPose = value => {
      const pose = getStoryPose(value);
      workspace.cards.forEach((card, index) => {
        const [x, y, z, rotation, scale] = pose.cards[index];
        card.position.set(x, y, z);
        card.scale.setScalar(scale);
        if (!state.current.paused && !state.current.reduced)
          card.position.y += Math.sin(time * 0.45 + index) * 0.025;
        card.rotation.set(
          -0.035 * (1 - pose.joined),
          (index === 1 ? 0.035 : -0.07) * (1 - pose.joined),
          rotation
        );
      });
      workspace.joined.opacity = pose.joined * 0.45;
      workspace.base.visible = pose.joined > 0;
      workspace.lines.forEach(line => {
        line.visible = pose.joined > 0;
      });
      workspace.attendanceSignal.scale.setScalar(pose.attendance);
      workspace.attendanceSignal.position.z = (1 - pose.attendance) * 0.6;
      workspace.taskFlow.scale.setScalar(pose.tasks);
      workspace.taskToken.position.x = -0.5 + pose.progress;
      workspace.payrollLayers.forEach((layer, index) => {
        layer.position.set(
          0.08 + index * 0.06 + pose.payroll * (index + 1) * 0.22,
          -0.06 - index * 0.04 + pose.payroll * (index + 1) * 0.18,
          -0.12 - index * 0.08 - pose.payroll * (index + 1) * 0.2
        );
        layer.rotation.z = -0.05 - index * 0.03 - pose.payroll * (index + 1) * 0.08;
      });
      const chapter = Math.round(value);
      if (chapter !== activeChapter) {
        activeChapter = chapter;
        onChapter(chapter);
      }
    };
    const render = now => {
      frame = 0;
      if (disposed || lost || !visible || document.hidden) {
        last = 0;
        return;
      }
      const delta = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      const settings = state.current;
      if (!settings.paused && !settings.reduced) {
        time += delta;
        const chapter = locateChapter(positions, window.scrollY);
        phase = chapter.index + chapter.blend;
      } else if (settings.reduced) {
        const chapter = locateChapter(positions, window.scrollY);
        phase = chapter.blend > 0.5 ? chapter.next : chapter.index;
      }
      applyPose(phase);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
      renderer.clear();
      renderer.info.reset();
      try {
        camera.aspect = width / height;
        const distance = fitDistance(
          { width: 6.4, height: 3.6, depth: 1.8 },
          camera.aspect,
          camera.fov,
          1.05
        );
        camera.position.set(0.3, 1.0, distance);
        camera.lookAt(target);
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      } catch {
        lost = true;
        markReady(false);
        return;
      }
      renderer.setScissorTest(false);
      if (lost) return;
      markReady(true);
      if (now - metricsTime > 900) {
        metricsTime = now;
        element.dataset.sceneMetrics = JSON.stringify({
          phase: Math.round(phase * 100) / 100,
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          dpr: renderer.getPixelRatio(),
          time: Math.round(time * 100) / 100,
        });
      }
      if (!settings.paused && !settings.reduced) frame = requestAnimationFrame(render);
    };
    const measure = () => {
      width = element.clientWidth;
      height = element.clientHeight;
      if (!width || !height) return;
      renderer.setPixelRatio(
        Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1 : 1.5)
      );
      renderer.setSize(width, height, false);
      positions = sceneOrder.map(id => {
        const node = region.querySelector(`#${id}`);
        return node
          ? node.getBoundingClientRect().top +
              window.scrollY +
              node.clientHeight / 2 -
              window.innerHeight / 2
          : 0;
      });
      wake();
    };
    const resize = new window.ResizeObserver(measure);
    resize.observe(region);
    resize.observe(element);
    window.addEventListener('resize', measure);
    const observer = new window.IntersectionObserver(
      entries => {
        visible = entries[0].isIntersecting;
        if (visible) wake();
        else {
          cancelAnimationFrame(frame);
          frame = 0;
          last = 0;
        }
      },
      { rootMargin: '-80px 0px 0px 0px' }
    );
    observer.observe(element);
    const visibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
        last = 0;
      } else wake();
    };
    const contextLost = event => {
      event.preventDefault();
      lost = true;
      cancelAnimationFrame(frame);
      frame = 0;
      markReady(false);
    };
    const contextRestored = () => {
      lost = false;
      wake();
    };
    renderer.debug.onShaderError = () => {
      lost = true;
      markReady(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', contextLost);
    renderer.domElement.addEventListener('webglcontextrestored', contextRestored);
    window.addEventListener('scroll', wake, { passive: true });
    document.addEventListener('visibilitychange', visibility);
    refresh.current = wake;
    measure();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      observer.disconnect();
      refresh.current = () => {};
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', wake);
      document.removeEventListener('visibilitychange', visibility);
      renderer.domElement.removeEventListener('webglcontextlost', contextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', contextRestored);
      workspace.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      markReady(false);
    };
  }, [storyRef, onReady, onChapter]);
  return <div className="ml-scene-layer" ref={host} aria-hidden="true" />;
}
