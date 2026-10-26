// Pure story rules. World poses use a stable origin so reverse scrolling is deterministic.
import { story } from '../../pages/home/content';

export const sceneOrder = story.map(chapter => chapter.id);
export function locateChapter(positions, scrollPosition) {
  if (!positions.length) return { index: 0, next: 0, blend: 0 };
  let index = 0;
  while (index < positions.length - 1 && scrollPosition >= positions[index + 1]) index++;
  const next = Math.min(index + 1, positions.length - 1);
  const span = positions[next] - positions[index];
  const blend = span > 0 ? Math.max(0, Math.min(1, (scrollPosition - positions[index]) / span)) : 0;
  return { index, next, blend: blend * blend * (3 - 2 * blend) };
}
const poses = [
  [
    [-1.45, 0.2, -0.3, -0.12],
    [0, -0.05, 0.4, 0.04],
    [1.45, 0.15, -0.3, 0.1],
  ],
  [
    [-2.35, 0.65, -0.1, -0.2],
    [0, -0.65, 0.3, 0.15],
    [2.35, 0.55, -0.2, 0.2],
  ],
  [
    [-1.65, 0, 0, 0],
    [0, 0, 0, 0],
    [1.65, 0, 0, 0],
  ],
  [
    [0, 0.15, 0.8, 0, 1.2],
    [-1.95, 0.2, -0.8, -0.12, 0.65],
    [1.95, 0.2, -0.8, 0.12, 0.65],
  ],
  [
    [-1.95, 0.2, -0.8, -0.12, 0.65],
    [0, 0.15, 0.8, 0, 1.2],
    [1.95, 0.2, -0.8, 0.12, 0.65],
  ],
  [
    [-1.95, 0.25, -0.8, -0.1, 0.65],
    [1.95, 0.25, -0.8, 0.1, 0.65],
    [0, 0.1, 0.8, 0, 1.2],
  ],
  [
    [-1.6, 0, 0, 0],
    [0, 0, 0, 0],
    [1.6, 0, 0, 0],
  ],
];
export function getStoryPose(phase) {
  const value = Math.max(0, Math.min(poses.length - 1, phase));
  const start = Math.floor(value);
  const end = Math.min(poses.length - 1, start + 1);
  const blend = value - start;
  const interpolate = values => values[start] + (values[end] - values[start]) * blend;
  return {
    cards: poses[start].map((card, index) =>
      Array.from({ length: 5 }, (_, axis) => {
        const component = card[axis] ?? 1;
        return component + ((poses[end][index][axis] ?? 1) - component) * blend;
      })
    ),
    joined: interpolate([0.35, 0, 1, 0.25, 0.25, 0.6, 1]),
    attendance: Math.max(0, 1 - Math.abs(value - 3)),
    tasks: Math.max(0, 1 - Math.abs(value - 4)),
    payroll: Math.max(0, 1 - Math.abs(value - 5)),
    progress: Math.max(0, Math.min(1, value - 3.5)),
  };
}
export function fitDistance(size, aspect, fovDegrees, padding = 1.2) {
  const tangent = Math.tan((fovDegrees * Math.PI) / 360);
  return (
    Math.max(size.height / (2 * tangent), size.width / (2 * tangent * Math.max(aspect, 0.1))) *
      padding +
    size.depth / 2
  );
}
