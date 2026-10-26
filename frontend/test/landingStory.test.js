import { describe, expect, test } from 'bun:test';
import {
  fitDistance,
  getStoryPose,
  locateChapter,
  sceneOrder,
} from '../src/components/landing/timeline';
import { story } from '../src/pages/home/content';

describe('minimal landing story', () => {
  test('timeline handles reverse scrolling, direct anchors and endpoints', () => {
    expect(locateChapter([0, 600, 1200], 300)).toEqual({ index: 0, next: 1, blend: 0.5 });
    expect(locateChapter([0, 600, 1200], 1200)).toEqual({ index: 2, next: 2, blend: 0 });
    expect(locateChapter([0, 600, 1200], -100).blend).toBe(0);
    expect(locateChapter([0, 600, 1200], 600).index).toBe(1);
    expect(locateChapter([], 500).index).toBe(0);
  });
  test('camera fitting protects wide subjects in narrow viewports', () => {
    const size = { width: 6, height: 3, depth: 1 };
    expect(fitDistance(size, 0.5, 35)).toBeGreaterThan(fitDistance(size, 2, 35));
    expect(Number.isFinite(fitDistance(size, 0, 35))).toBe(true);
  });
  test('problem separates the objects and the solution aligns them deterministically', () => {
    const problem = getStoryPose(1);
    const solution = getStoryPose(6);
    expect(problem.cards[2][0] - problem.cards[0][0]).toBeGreaterThan(
      solution.cards[2][0] - solution.cards[0][0]
    );
    expect(solution.cards.every(card => card[1] === 0 && card[3] === 0)).toBe(true);
    expect(problem.joined).toBe(0);
    expect(solution.joined).toBe(1);
    expect(getStoryPose(-1)).toEqual(getStoryPose(0));
    expect(getStoryPose(10)).toEqual(solution);
    expect(getStoryPose(1.5)).toEqual(getStoryPose(1.5));
  });
  test('each product chapter foregrounds its subject and returns to the shared workspace', () => {
    expect(sceneOrder).toEqual(story.map(chapter => chapter.id));
    [3, 4, 5].forEach((chapter, subject) => {
      const pose = getStoryPose(chapter);
      expect(pose.cards[subject][2]).toBeGreaterThan(pose.cards[(subject + 1) % 3][2]);
      expect(pose.cards[subject][4]).toBeGreaterThan(1);
    });
    expect(getStoryPose(3).attendance).toBe(1);
    expect(getStoryPose(4).tasks).toBe(1);
    expect(getStoryPose(5).payroll).toBe(1);
    expect(getStoryPose(3.5).progress).toBe(0);
    expect(getStoryPose(4.5).progress).toBe(1);
    expect(getStoryPose(6).cards.every(card => card[4] === 1)).toBe(true);
  });
});
