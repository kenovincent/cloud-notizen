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

const effects = {
  correct: [523, 659],
  wrong: [330, 262],
  reveal: [392],
  complete: [523, 659, 784],
};

export function createPronunciation(showStatus,lookup=()=>null,getDb=()=>null) {
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  let context;
  let buffer;
  let source;
  let pending;
  let loading;
  const cache=new Map();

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
      const request=pending;
      const spec=request.queue[0];
      let custom;
      if(typeof spec==='string'){
        custom=cache.get(spec);
        if(!custom){
          const {data,error}=await getDb().storage.from('course-audio').download(spec);
          if(error)throw error;
          custom=await context.decodeAudioData(await data.arrayBuffer());
          if(cache.size>=30)cache.delete(cache.keys().next().value);
          cache.set(spec,custom);
        }
      }else if (!buffer) {
        const response = await fetch(new URL('./pronunciation.mp3', import.meta.url));
        if (!response.ok) throw new Error('Audio unavailable');
        buffer = await context.decodeAudioData(await response.arrayBuffer());
      }
      if (pending!==request || context.state !== 'running') return;
      const { queue, delay } = pending;
      const [offset, duration] = custom?[0,custom.duration]:spec;
      const clip = context.createBufferSource();
      clip.buffer = custom??buffer;
      clip.connect(context.destination);
      clip.onended = () => {
        clip.disconnect();
        if (source !== clip) return;
        source = undefined;
        if (queue.length > 1) {
          pending = { queue: queue.slice(1), delay: .32 };
          startPending();
        }
      };
      clip.start(context.currentTime + delay, offset, duration);
      pending = undefined;
      source = clip;
      showStatus('');
    } catch {
      if (pending) {
        pending = undefined;
        showStatus('Die Aussprache konnte nicht geladen werden. Tippe zum Wiederholen auf den Lautsprecher.');
      }
    } finally {
      loading = false; if(pending&&context?.state==='running')startPending();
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
          if (pending) showStatus('');
        });
      }
    } catch {
      if (pending) showStatus('Audio ist in diesem Browser gerade nicht verfügbar.');
    }
  }

  function play(id, delay = 0) {
    stop();
    const queue = (Array.isArray(id) ? id : [id]).map(key=>{const x=lookup(key);return x?.file??cues[x?.builtin??key]});
    if (!queue.length || queue.some(cue => !cue)) return;
    pending = { queue, delay };
    if (!AudioContext) {
      showStatus('Audio ist in diesem Browser gerade nicht verfügbar.');
    } else if (context?.state !== 'running') {
      showStatus('');
    } else {
      startPending();
    }
  }

  function effect(name) {
    if (context?.state !== 'running') return;
    for (const [index, frequency] of effects[name].entries()) {
      const start = context.currentTime + index * .08;
      const tone = context.createOscillator();
      const volume = context.createGain();
      tone.type = 'sine';
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(.001, start);
      volume.gain.linearRampToValueAtTime(.075, start + .018);
      volume.gain.exponentialRampToValueAtTime(.001, start + .105);
      tone.connect(volume).connect(context.destination);
      tone.start(start);
      tone.stop(start + .115);
      tone.onended = () => { tone.disconnect(); volume.disconnect(); };
    }
  }

  return { play, stop, unlock, effect };
}
