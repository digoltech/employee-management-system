import { describe, expect, test } from 'bun:test';
import {
  cameraJpeg,
  evidenceIsFresh,
  isMobileDevice,
  requestFreshLocation,
  stopCamera,
} from '../src/utils/selfieCapture.js';

describe('selfie capture', () => {
  test('uses mobile signals rather than screen width', () => {
    expect(isMobileDevice({ userAgent: 'Windows NT Chrome', maxTouchPoints: 0 })).toBe(false);
    expect(isMobileDevice({ userAgent: 'iPhone Safari' })).toBe(true);
    expect(isMobileDevice({ userAgent: 'Android Chrome' })).toBe(true);
    expect(isMobileDevice({ userAgent: 'Macintosh Safari', maxTouchPoints: 5 })).toBe(true);
    expect(isMobileDevice({ userAgentData: { mobile: false }, userAgent: 'Windows' })).toBe(false);
  });

  test('requires fresh capture and GPS, and closes all camera tracks', () => {
    const now = Date.now();
    expect(evidenceIsFresh(null, now)).toBe(false);
    expect(
      evidenceIsFresh({ capturedAt: new Date(now), locationObservedAt: new Date(now - 60001) }, now)
    ).toBe(false);
    expect(
      evidenceIsFresh({ capturedAt: new Date(now - 60001), locationObservedAt: new Date(now) }, now)
    ).toBe(false);
    expect(
      evidenceIsFresh({ capturedAt: new Date(now), locationObservedAt: new Date(now) }, now)
    ).toBe(true);
    let stopped = 0;
    stopCamera({ getTracks: () => [{ stop: () => stopped++ }, { stop: () => stopped++ }] });
    expect(stopped).toBe(2);
    expect(() => cameraJpeg({ videoWidth: 0 })).toThrow('Camera is still starting');
  });

  test('permission denial and GPS errors provide actionable retry messages', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    try {
      for (const [code, message] of [
        [1, 'permission denied'],
        [2, 'GPS unavailable'],
        [3, 'timed out'],
      ]) {
        Object.defineProperty(globalThis, 'navigator', {
          configurable: true,
          value: {
            geolocation: {
              getCurrentPosition: (_resolve, reject, options) => {
                expect(options.maximumAge).toBe(0);
                expect(options.enableHighAccuracy).toBe(true);
                reject({ code });
              },
            },
          },
        });
        await expect(requestFreshLocation(0)).rejects.toThrow(message);
      }
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'navigator', descriptor);
      else delete globalThis.navigator;
    }
  });

  test('corrects GPS observation time using server clock offset', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const timestamp = Date.now();
    try {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {
          geolocation: {
            getCurrentPosition: resolve =>
              resolve({ coords: { latitude: 0, longitude: 0, accuracy: 20 }, timestamp }),
          },
        },
      });
      const position = await requestFreshLocation(5000);
      expect(position.latitude).toBe(0);
      expect(new Date(position.locationObservedAt).getTime()).toBe(timestamp + 5000);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'navigator', descriptor);
      else delete globalThis.navigator;
    }
  });
});
