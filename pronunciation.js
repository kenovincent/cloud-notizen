// Timing in seconds for the generated Lebanese Arabic clips.
const cues = {
  "hello": [0.0, 0.9397],
  "thanks": [1.0897, 0.8952],
  "how-man": [2.135, 0.7909],
  "how-woman": [3.0759, 0.8069],
  "your-name": [4.0328, 0.9847],
  "my-name": [5.1675, 1.1435],
  "from-where": [6.461, 1.3143],
  "from-germany": [7.9254, 1.4676],
  "water": [9.543, 0.6365],
  "want-water": [10.3295, 1.0154],
  "want-coffee": [11.4948, 1.0525],
  "no-tea": [12.6973, 1.258],
  "schu": [14.1054, 0.5801],
  "esmak": [14.8355, 0.7311],
  "esmi": [15.7166, 0.8397],
  "ana": [16.7063, 0.6311],
  "men": [17.4874, 0.5965],
  "wen": [18.2339, 0.7467],
  "enta": [19.1306, 0.6783],
  "almanya": [19.9589, 0.9825],
  "ahwe": [21.0914, 0.66],
  "schay": [21.9014, 0.7043],
  "baddi": [22.7557, 0.7814],
  "ma": [23.6871, 0.404],
};

export function createPronunciation(showStatus) {
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  let context;
  let buffer;
  let source;
  let pending;
  let loading;

  function stop() {
    pending = undefined;
    if (source) {
      source.stop();
      source = undefined;
    }
    showStatus('');
  }

  async function startPending() {
    if (loading || !pending || context?.state !== 'running') return;
    loading = true;
    try {
      if (!buffer) {
        const response = await fetch(new URL('./pronunciation.mp3', import.meta.url));
        if (!response.ok) throw new Error('Audio unavailable');
        buffer = await context.decodeAudioData(await response.arrayBuffer());
      }
      if (!pending || context.state !== 'running') return;
      const [offset, duration] = pending;
      const clip = context.createBufferSource();
      clip.buffer = buffer;
      clip.connect(context.destination);
      clip.onended = () => {
        clip.disconnect();
        if (source === clip) source = undefined;
      };
      clip.start(0, offset, duration);
      pending = undefined;
      source = clip;
      showStatus('');
    } catch {
      if (pending) {
        pending = undefined;
        showStatus('Die Aussprache konnte nicht geladen werden. Tippe zum Wiederholen auf den Lautsprecher.');
      }
    } finally {
      loading = false;
    }
  }

  function unlock() {
    if (!AudioContext) return;
    try {
      context ??= new AudioContext();
      if (context.state === 'running') {
        startPending();
      } else {
        context.resume().then(startPending).catch(() => {
          if (pending) showStatus('Tippe auf den Lautsprecher, um den Ton zu starten.');
        });
      }
    } catch {
      if (pending) showStatus('Audio ist in diesem Browser gerade nicht verfügbar.');
    }
  }

  function play(id) {
    stop();
    pending = cues[id];
    if (!pending) return;
    if (!AudioContext) {
      showStatus('Audio ist in diesem Browser gerade nicht verfügbar.');
    } else if (context?.state !== 'running') {
      showStatus('Tippe auf den Lautsprecher, um den Ton zu starten.');
    } else {
      startPending();
    }
  }

  return { play, stop, unlock };
}
