let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function unlockOrderAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  } catch {
    // Ignore audio context unlock failure
  }
}

export async function registerNotificationSW(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('./sw.js');
  } catch {
    return null;
  }
}

export function playOrderChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    const now = ctx.currentTime;

    const notes = [587.33, 880.0]; // Warm boutique two-tone chime (D5 -> A5)
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.45);
    });
  } catch {
    // Audio playback blocked before user gesture
  }
}

async function getActiveSWRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const ready = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1500)),
    ]);
    if (ready) return ready;
  } catch {
    // Fallback below
  }
  try {
    return (await navigator.serviceWorker.getRegistration()) || null;
  } catch {
    return null;
  }
}

export async function triggerOrderNotification(
  title: string,
  body: string,
  tag: string
): Promise<boolean> {
  playOrderChime();
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([220, 100, 220]);
    } catch {
      // Ignore vibration errors
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const options = {
    body,
    icon: './pwa-192x192.png',
    badge: './pwa-192x192.png',
    tag,
    renotify: true,
    requireInteraction: true,
    vibrate: [220, 100, 220],
    data: { url: './#admin' },
  } as NotificationOptions;

  try {
    const reg = await getActiveSWRegistration();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title, options);
      return true;
    }
    new Notification(title, { body, icon: './pwa-192x192.png', tag });
    return true;
  } catch {
    try {
      new Notification(title, { body, icon: './pwa-192x192.png', tag });
      return true;
    } catch {
      return false;
    }
  }
}

export async function sendTestOrderNotification(): Promise<boolean> {
  unlockOrderAudio();
  return triggerOrderNotification(
    'MS Glowing Test Alert',
    'Order sound & phone notification are working.',
    `test-alert-${Date.now()}`
  );
}

export async function requestOrderNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  unlockOrderAudio();
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  await registerNotificationSW();
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}
