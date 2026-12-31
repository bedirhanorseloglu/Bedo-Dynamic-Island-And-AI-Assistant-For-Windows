// Device enumeration can finish after playback starts. Only an explicit
// switch should change the requested camera and restart the stream.
export function nextCameraId(devices, current) {
  if (devices.length < 2) return current;
  const index = devices.findIndex(device => device.deviceId === current);
  return devices[(Math.max(0, index) + 1) % devices.length].deviceId;
}

export function waitForMirrorFrame(video, onReady, onError, timeout = 10000) {
  let pending = true;
  let frame;
  const timer = setTimeout(() => finish(onError), timeout);
  function cancel() {
    pending = false;
    clearTimeout(timer);
    if (frame != null) video.cancelVideoFrameCallback?.(frame);
    video.removeEventListener('loadeddata', check);
    video.removeEventListener('playing', check);
    video.removeEventListener('error', fail);
  }
  function finish(callback) {
    if (!pending) return;
    cancel();
    callback();
  }
  function check() {
    if (video.readyState >= 2 && video.videoWidth && video.videoHeight) finish(onReady);
  }
  function fail() { finish(onError); }
  video.addEventListener('error', fail);
  if (video.requestVideoFrameCallback) {
    frame = video.requestVideoFrameCallback(() => finish(onReady));
  } else {
    video.addEventListener('loadeddata', check);
    video.addEventListener('playing', check);
    check();
  }
  video.play()?.catch(fail);
  return cancel;
}
