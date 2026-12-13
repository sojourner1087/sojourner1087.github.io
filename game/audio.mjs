// Short, spatial Web Audio voices. No audio context until the sound switch
// is pressed, and no timers or looping sources to carry over a pause.
let audio, master;
export let soundOn=false;

export function tone(frequency, seconds, shape='triangle', end=frequency, x=180, volume=.045) {
  if (!soundOn || audio?.state !== 'running') return;
  const oscillator=audio.createOscillator(), gain=audio.createGain(), now=audio.currentTime;
  oscillator.type=shape;
  oscillator.frequency.setValueAtTime(frequency,now);
  oscillator.frequency.exponentialRampToValueAtTime(end,now+seconds);
  gain.gain.setValueAtTime(.0001,now);
  gain.gain.exponentialRampToValueAtTime(volume,now+.005);
  gain.gain.exponentialRampToValueAtTime(.0001,now+seconds);
  oscillator.connect(gain);
  if(audio.createStereoPanner) {
    const pan=audio.createStereoPanner();
    pan.pan.value=Math.max(-1,Math.min(1,(x-180)/210));
    gain.connect(pan); pan.connect(master);
  } else gain.connect(master);
  oscillator.start(now); oscillator.stop(now+seconds);
}

export async function toggleSound(button,label) {
  if(!soundOn) {
    try {
      if(!audio) {
        const Audio=window.AudioContext||window.webkitAudioContext;
        audio=new Audio();
        master=audio.createGain();
        master.connect(audio.destination);
      }
      await audio.resume();
    } catch { label.textContent='Audio unavailable'; return; }
  }
  soundOn=!soundOn;
  master.gain.setTargetAtTime(soundOn?1:0,audio.currentTime,.012);
  label.textContent=soundOn?'Sound on':'Sound off';
  button.setAttribute('aria-pressed',String(soundOn));
  tone(440,.14,'triangle',660);
}

export function playEvent(e) {
  switch(e.kind) {
    case 'fire': tone(710,.083,'triangle',150,e.x,.035); break;
    case 'skim': tone(1550,.09,'sine',320,e.x,.012); break;
    case 'dispatch': tone(220,1.8,'sine',440); tone(330,1.6,'sine',660); break;
    case 'rupture': tone(122,.8,'sawtooth',36,e.x); break;
    case 'saved': tone(980,.37,'triangle',390,e.x); break;
    case 'pickup': tone(550,.4,'sine',1650,e.x); tone(825,.5,'sine',1650,e.x); break;
    case 'letter': tone(660,.32,'sine',1320,e.x); tone(990,.21,'sine',1980,e.x); break;
    case 'rock-hit': tone(400,.1,'triangle',95,e.x); break;
    case 'hit': tone(188,.48,'sawtooth',32,e.x,.05); break;
    default: tone(145,.28,'triangle',34,e.x,.11); tone(220,.13,'sawtooth',45,e.x,.02);
  }
}

export function soundscape(s) {
  if (!soundOn||s.interlude) return;
  const period=s.boss?15:s.station>=5?20:30;
  if (s.wave%period===0) {
    const beat=s.wave/period, pitch=[55,49,65.4,55,41.2,49,61.7,41.2][s.station];
    tone(pitch*(beat%4?1:2),.48,'sine',pitch,180,.042);
    if(beat%2===0) tone(pitch*[3,4,6,4,3,4,4.5,4][beat/2%8],.7,'sine',pitch*3,180,.014);
  }
  for(const e of s.threats) {
    if (e.kind==='nova'&&e.delay>0&&e.delay<=e.warning&&e.delay%30===0)
      tone(440,.26,'triangle',220,e.x);
    if (e.kind==='storm'&&e.delay===98) tone(155,.73,'triangle',320,e.x);
    if (e.kind==='well'&&e.delay===119) tone(240,1.1,'sine',42,e.x,.11);
  }
}
