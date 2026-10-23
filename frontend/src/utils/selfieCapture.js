/** Device signals are a UX hint, not a guarantee against spoofing. */
export function isMobileDevice(device = navigator) {
  if (typeof device.userAgentData?.mobile === 'boolean') return device.userAgentData.mobile;
  return (
    /Android|iPhone|iPod|iPad/i.test(device.userAgent || '') ||
    (/Macintosh/i.test(device.userAgent || '') && device.maxTouchPoints > 1)
  );
}

export const evidenceIsFresh = (capture, now) =>
  Boolean(
    capture &&
      [capture.capturedAt, capture.locationObservedAt].every(value => {
        const age = now - new Date(value).getTime();
        return age >= -5000 && age <= 60000;
      })
  );

export function stopCamera(stream) {
  stream?.getTracks().forEach(track => track.stop());
}

export function requestFreshLocation(clockOffset) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation)
      return reject(
        new Error('This browser has no location support. Open in Chrome or Safari on your phone.')
      );
    return navigator.geolocation.getCurrentPosition(
      position =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          // Correct device time to server time, keeping the age reported by the position fix.
          locationObservedAt: new Date(position.timestamp + clockOffset).toISOString(),
        }),
      error => {
        const messages = {
          1: 'Location permission denied. Enable location for this site in browser settings, then retry.',
          2: 'GPS unavailable. Enable phone location services and try near a window or outdoors.',
          3: 'GPS timed out. Move near a window or outdoors and retry.',
        };
        reject(new Error(messages[error.code] || 'Could not get your location. Please retry.'));
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  });
}

export function cameraJpeg(video) {
  if (!video?.videoWidth || !video?.videoHeight)
    throw new Error('Camera is still starting. Wait for the preview, then capture.');
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      blob => {
        if (blob) resolve(blob);
        else reject(new Error('Could not capture the camera. Please retry.'));
      },
      'image/jpeg',
      0.85
    )
  );
}
