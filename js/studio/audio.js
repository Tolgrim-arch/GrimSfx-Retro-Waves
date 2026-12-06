import { synthesizeBuffer } from '../audio/synth-engine.js';
import { DEFAULT_PARAMS } from '../audio/presets.js';

export const RATE = 44100;
const TAU = Math.PI * 2;
const clip = (x, limit = 1) => Math.max(-limit, Math.min(limit, x));
const samples = ms => Math.round(ms * RATE / 1000);
export function seeded(seed) {
  let state = seed | 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

function oscillator(wave, phase, mod, duty, noise, index) {
  const p = phase % 1;
  switch (wave) {
    case 'noise': return noise;
    case 'triangle': return 1 - 4 * Math.abs(p - .5);
    case 'square': return p < duty ? 1 : -1;
    case 'saw': return 2 * p - 1;
    case 'fm': return Math.sin(TAU * p + Math.sin(TAU * mod) * index);
    default: return Math.sin(TAU * p);
  }
}

function synthesize(v, note, seed) {
  const rng = seeded(seed);
  if (v.wave === 'legacy') {
    const params = v.legacy ?? DEFAULT_PARAMS;
    const startFreq = Math.sqrt(Math.max(0, (params.startFreq ** 2 + .001) * 2 ** (note / 12) - .001));
    return synthesizeBuffer({...params, startFreq}, rng);
  }
  const attack = samples(v.attack), decay = samples(v.decay), hold = samples(v.hold), release = samples(v.release);
  const length = Math.max(32, attack + decay + hold + release);
  const output = new Float32Array(length);
  const sustain = v.sustain / 100;
  const start = v.freq * 2 ** (note / 12);
  const drive = 1 + v.drive / 8;
  const driveNorm = Math.tanh(drive);
  const levels = 2 ** (v.bits - 1);
  let phase = 0, mod = 0, pink = 0, brown = 0, held = 0, ic1 = 0, ic2 = 0;
  for (let i = 0; i < length; i++) {
    const progress = i / (length - 1);
    const t = v.curve === 'fast' ? 1 - (1 - progress) ** 3 : v.curve === 'slow' ? progress ** 3 : progress;
    const waveLfo = Math.sin(TAU * i * v.lfoRate / RATE);
    const lfo = waveLfo * v.lfoDepth / 100;
    const freq = Math.min(RATE * .4, start * 2 ** ((v.sweep * t + (v.lfoTarget === 'pitch' ? lfo * 12 : 0)) / 12));
    phase = (phase + freq / RATE) % 1;
    mod = (mod + freq * v.fmRatio / RATE) % 1;
    const white = rng() * 2 - 1;
    pink = .86 * pink + .14 * white;
    brown = .99 * brown + .04 * white;
    const noise = v.color === 'pink' ? clip(pink * 2.4) : v.color === 'brown' ? clip(brown * 2.7) : white;
    const duty = Math.max(.02, Math.min(.98, v.duty / 100 + (v.lfoTarget === 'duty' ? lfo * .45 : 0)));
    const dry = oscillator(v.wave, phase, mod, duty, noise, v.fmIndex);
    let x = dry + (noise - dry) * v.noise / 100;
    if (v.filter !== 'off') {
      const hz = Math.max(20, Math.min(RATE * .42, v.cutoff * 2 ** (v.filterSweep * progress / 12)));
      const g = Math.tan(Math.PI * hz / RATE);
      const k = 1 / v.resonance;
      const band = (ic1 + g * (x - ic2)) / (1 + g * (g + k));
      const low = ic2 + g * band;
      ic1 = 2 * band - ic1;
      ic2 = 2 * low - ic2;
      x = v.filter === 'low' ? low : v.filter === 'high' ? x - k * band - low : band;
    }
    if (v.drive) x = Math.tanh(x * drive) / driveNorm;
    if (i % v.downsample === 0) held = v.bits === 16 ? x : Math.round(clip(x) * levels) / levels;
    const env = i < attack ? i / attack : i < attack + decay ? 1 - (1 - sustain) * (i - attack) / decay :
      i < attack + decay + hold ? sustain : sustain * (1 - (i - attack - decay - hold) / Math.max(1, release));
    const edge = Math.min(1, i / 28, (length - 1 - i) / 56);
    output[i] = held * env * edge * (v.lfoTarget === 'gain' ? 1 - (1 + waveLfo) * v.lfoDepth / 200 : 1);
  }
  return v.reverse === 'yes' ? output.reverse() : output;
}

function voiceAudio(v, note, seed) {
  const tone = synthesize(v, note, seed);
  if (v.wave === 'legacy' && v.reverse === 'yes') tone.reverse();
  const interval = samples(v.interval);
  const delay = samples(v.echoTime);
  const echoes = v.echo ? Math.min(12, v.feedback ? 1 + Math.ceil(Math.log(.008) / Math.log(v.feedback / 100)) : 1) : 0;
  const dryLength = tone.length + (v.repeat - 1) * interval;
  const buffer = new Float32Array(dryLength + echoes * delay);
  for (let repeat = 0; repeat < v.repeat; repeat++) {
    const offset = repeat * interval;
    for (let i = 0; i < tone.length; i++) buffer[offset + i] += tone[i];
  }
  if (echoes) {
    const dry = buffer.slice(0, dryLength);
    for (let echo = 1; echo <= echoes; echo++) {
      const amount = v.echo / 100 * (v.feedback / 100) ** (echo - 1);
      for (let i = 0; i < dryLength; i++) buffer[echo * delay + i] += dry[i] * amount;
    }
  }
  return buffer;
}

export function render(project) {
  const beat = 60 / project.bpm;
  const tick = beat / project.division;
  const ticks = project.mode ? project.steps.map((step, index) => ({
    ...step, offset:Math.round((index + (index % 2) * project.swing / 100) * tick * RATE)
  })) : [{on:true, note:0, vel:100, offset:0}];
  const clips = [];
  let length = project.mode ? Math.round(tick * 16 * RATE) : Math.round(.1 * RATE);
  const hasSolo = project.layers.some(v => v.solo && !v.mute);
  project.layers.forEach((v, index) => {
    if (v.mute || (hasSolo && !v.solo)) return;
    const gain = 10 ** (v.gain / 20);
    const angle = (v.pan + 100) * Math.PI / 400;
    const notes = new Map();
    for (const step of ticks.filter(s => s.on)) {
      if (!notes.has(step.note)) notes.set(step.note, voiceAudio(v, step.note, (project.seed + index * 127) | 0));
      const data = notes.get(step.note);
      const offset = step.offset + samples(v.offset);
      const count = project.mode && project.gate < 100 ? Math.min(data.length, Math.round(tick * RATE * project.gate / 100)) : data.length;
      length = Math.max(length, offset + count);
      clips.push({data, offset, count, left:Math.cos(angle) * gain * step.vel / 100, right:Math.sin(angle) * gain * step.vel / 100});
    }
  });
  const channels = Array.from({length:project.channels}, () => new Float32Array(length));
  for (const {data, offset, count, left, right} of clips) {
    for (let i = 0; i < count; i++) {
      const x = data[i] * (count < data.length ? Math.min(1, (count - 1 - i) / 120) : 1);
      if (channels.length === 1) channels[0][offset + i] += x * (left + right) / Math.SQRT2;
      else {
        channels[0][offset + i] += x * left;
        channels[1][offset + i] += x * right;
      }
    }
  }
  let rawPeak = 0;
  for (const channel of channels) for (const x of channel) rawPeak = Math.max(rawPeak, Math.abs(x));
  const gain = project.normalize && rawPeak > 0 ? .92 / rawPeak : 1;
  let peak = 0;
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i++) {
      channel[i] = clip(channel[i] * gain);
      peak = Math.max(peak, Math.abs(channel[i]));
    }
  }
  return {channels, peak, rawPeak, duration:length / RATE, ticks};
}

export function wav(channels, rate, depth) {
  const stride = depth / 8 * channels.length;
  const length = Math.round(channels[0].length * rate / RATE);
  const bytes = length * stride;
  const buffer = new ArrayBuffer(44 + bytes + bytes % 2);
  const view = new DataView(buffer);
  for (const [offset, text] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']]) {
    [...text].forEach((char,i) => view.setUint8(offset+i,char.charCodeAt(0)));
  }
  view.setUint32(4,buffer.byteLength-8,true);
  view.setUint32(16,16,true);
  view.setUint16(20,1,true);
  view.setUint16(22,channels.length,true);
  view.setUint32(24,rate,true);
  view.setUint32(28,rate*stride,true);
  view.setUint16(32,stride,true);
  view.setUint16(34,depth,true);
  view.setUint32(40,bytes,true);
  let cursor = 44;
  for (let i = 0; i < length; i++) {
    const pos = i * RATE / rate;
    const index = Math.floor(pos);
    for (const channel of channels) {
      const a = channel[index] ?? 0, b = channel[index+1] ?? a;
      const x = clip(a + (b-a) * (pos-index));
      const limit = 2 ** (depth - 1);
      const pcm = Math.round(x < 0 ? x * limit : x * (limit - 1));
      if (depth === 8) view.setUint8(cursor,pcm+128);
      else {
        view.setInt16(cursor,pcm & 65535,true);
        if (depth === 24) view.setUint8(cursor+2,(pcm >> 16) & 255);
      }
      cursor += depth / 8;
    }
  }
  return new Blob([buffer],{type:'audio/wav'});
}
