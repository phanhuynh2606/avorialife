/** Yield loading work even when Chrome stops painting an occluded window.
 * Real warm-up draws must still use the renderer's visible frame loop.
 */
export function schedulePreparation(callback: () => void, maxDelayMs = 100) {
  let active = true;
  let frame = 0;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let channel: MessageChannel | undefined;
  const cancel = () => {
    active = false;
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
    channel?.port1.close();
    channel?.port2.close();
  };
  const run = () => {
    if (!active) return;
    cancel();
    callback();
  };
  if (document.hidden) {
    // Hidden-page timers can run only once a second. Message tasks let a
    // bounded preparation batch proceed without waiting for a painted frame.
    channel = new MessageChannel();
    channel.port1.onmessage = run;
    channel.port2.postMessage(null);
  } else {
    frame = requestAnimationFrame(run);
    timeout = setTimeout(run, maxDelayMs);
  }
  return cancel;
}
