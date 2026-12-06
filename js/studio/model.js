import { DEFAULT_PARAMS, PRESET_GENERATORS } from '../audio/presets.js';

export const MAX_LAYERS = 8;
export const WAVES = { sine:'Seno', triangle:'Triángulo', square:'Pulso', saw:'Sierra', noise:'Ruido', fm:'FM', legacy:'Clásico' };

export const GROUPS = {
  'Síntesis': {
    Oscilador: {
      wave: ['Forma', WAVES], freq: ['Frecuencia', 20, 3200, 1, ' Hz'],
      sweep: ['Barrido', -48, 48, 1, ' st'], curve: ['Curva', { linear:'Lineal', fast:'Rápida', slow:'Lenta' }],
      duty: ['Ancho de pulso', 5, 95, 1, '%'], fmIndex: ['Índice FM', 0, 10, .1], fmRatio: ['Relación FM', .25, 8, .25]
    },
    Ruido: { noise: ['Mezcla', 0, 100, 1, '%'], color: ['Color', { white:'Blanco', pink:'Rosa', brown:'Marrón' }] },
    Modulación: { lfoTarget: ['Destino LFO', { pitch:'Tono', gain:'Volumen', duty:'Pulso' }], lfoRate: ['Frecuencia LFO', .1, 40, .1, ' Hz'], lfoDepth: ['Profundidad', 0, 100, 1, '%'] }
  },
  Envolvente: {
    Amplitud: { attack:['Ataque', 0, 1500, 1, ' ms'], decay:['Caída', 0, 1500, 1, ' ms'], hold:['Sostén', 0, 3000, 1, ' ms'], sustain:['Nivel de sostén', 0, 100, 1, '%'], release:['Liberación', 0, 2500, 1, ' ms'] },
    Tiempo: { offset:['Inicio de capa', 0, 2500, 1, ' ms'], repeat:['Repeticiones', 1, 8, 1], interval:['Intervalo', 30, 750, 1, ' ms'] }
  },
  FX: {
    Filtro: { filter:['Tipo', { off:'Desactivado', low:'Paso bajo', high:'Paso alto', band:'Paso banda' }], cutoff:['Corte', 40, 18000, 1, ' Hz'], filterSweep:['Barrido', -48, 48, 1, ' st'], resonance:['Resonancia', .5, 12, .1] },
    Digital: { drive:['Saturación', 0, 100, 1, '%'], bits:['Profundidad', 2, 16, 1, ' bit'], downsample:['Retención', 1, 32, 1, ' muestras'], reverse:['Invertir audio', { no:'No', yes:'Sí' }] },
    Eco: { echo:['Mezcla', 0, 70, 1, '%'], echoTime:['Intervalo', 30, 650, 1, ' ms'], feedback:['Realimentación', 0, 75, 1, '%'] }
  }
};

export function layer(overrides = {}) {
  return {
    name:'Oscilador', wave:'triangle', freq:440, sweep:0, curve:'linear', duty:50, fmIndex:2, fmRatio:2,
    noise:0, color:'white', lfoTarget:'pitch', lfoRate:8, lfoDepth:0,
    attack:5, decay:70, hold:100, sustain:35, release:160, offset:0, repeat:1, interval:100,
    filter:'off', cutoff:4500, filterSweep:0, resonance:.7, drive:0, bits:16, downsample:1,
    reverse:'no', echo:0, echoTime:120, feedback:30, gain:-6, pan:0, mute:false, solo:false,
    ...overrides
  };
}

const item = (id, name, family, icon, layers) => ({ id, name, family, icon, layers });
export const presets = [
  item('laser','Láser','Disparo','↯',[
    {name:'Emisor',wave:'saw',freq:980,sweep:-34,curve:'fast',hold:30,release:280,filter:'low',cutoff:6200,filterSweep:-22},
    {name:'Chasquido',wave:'noise',attack:1,decay:12,hold:0,release:25,gain:-15,filter:'high',cutoff:1700,pan:-20},
    {name:'Cola',wave:'sine',freq:170,sweep:-12,hold:0,release:210,gain:-15,offset:70,pan:23}
  ]),
  item('jump','Salto','Movimiento','↑',[{wave:'square',freq:190,sweep:23,curve:'slow',decay:80,hold:65,release:85,duty:27}]),
  item('coin','Moneda','Interfaz','◈',[{wave:'square',freq:740,sweep:2,hold:0,release:105},{wave:'triangle',freq:1110,offset:65,hold:80,release:150,gain:-9}]),
  item('blast','Explosión','Impacto','✷',[{wave:'noise',color:'pink',filter:'low',cutoff:2800,filterSweep:-28,decay:125,hold:80,release:850},{wave:'sine',freq:95,sweep:-14,release:430,drive:35}]),
  item('motor','Motor','Ambiente','⚙',[{wave:'saw',freq:59,sweep:5,attack:130,hold:950,sustain:75,release:370,lfoRate:14,lfoDepth:15,lfoTarget:'gain',filter:'low',cutoff:550}]),
  item('hit','Golpe','Impacto','◆',[{wave:'noise',color:'brown',attack:0,decay:20,hold:0,release:130,drive:48},{wave:'triangle',freq:150,sweep:-14,decay:20,hold:0,release:130}]),
  item('magic','Hechizo','Magia','✧',[{wave:'fm',freq:370,fmRatio:2.5,fmIndex:4,sweep:18,attack:35,repeat:3,interval:63,echo:31,feedback:48}]),
  item('teleport','Teletransporte','Magia','◉',[{wave:'fm',freq:220,fmIndex:5,sweep:30,attack:55,hold:320,release:375,lfoRate:17,lfoDepth:19,echo:25}]),
  item('confirm','Confirmación','Interfaz','✓',[{wave:'sine',freq:523,hold:0,release:90},{wave:'triangle',freq:784,hold:35,release:110,offset:90,gain:-8}]),
  item('error','Error','Interfaz','×',[{wave:'square',freq:180,sweep:-6,hold:0,release:80,repeat:2,interval:115,bits:6}]),
  item('step','Paso','Movimiento','▣',[{wave:'noise',color:'brown',filter:'band',cutoff:420,decay:14,hold:0,release:105},{wave:'sine',freq:83,decay:22,hold:0,release:80,gain:-13}]),
  item('wind','Viento','Ambiente','≋',[{wave:'noise',color:'pink',filter:'band',cutoff:610,filterSweep:-17,attack:650,hold:1100,sustain:72,release:850,lfoRate:1.2,lfoDepth:50,lfoTarget:'gain'}]),
  ...Object.keys(PRESET_GENERATORS).map(id => item('classic-'+id, 'Clásico / '+id, 'Clásico', '▧', null))
];

export function fromPreset(preset) {
  return preset.layers?.map((voice, i) => layer({ name:'Capa '+(i+1), ...voice })) ??
    [layer({name:'Síntesis clásica', wave:'legacy', legacy:PRESET_GENERATORS[preset.id.slice(8)]()})];
}

export const defaultSteps = () => Array.from({length:16}, (_, i) => ({on:[0,3,5,8,11,14].includes(i), note:i === 14 ? 7 : 0, vel:i % 4 === 0 ? 100 : 72}));
export function newProject() {
  return {version:1, name:'Mi juego', sound:'Láser', preset:'laser', layers:fromPreset(presets[0]),
    steps:defaultSteps(), mode:false, bpm:120, division:4, swing:0, gate:100, normalize:false,
    sampleRate:44100, channels:2, depth:16, seed:187451, favorites:[]};
}

const number = (value, min, max, fallback) => typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
const oneOf = (value, values, fallback) => values.includes(value) ? value : fallback;
const name = (value, fallback) => typeof value === 'string' && value.trim() ? value.trim().slice(0, 60) : fallback;
const legacy = raw => Object.fromEntries(Object.entries(DEFAULT_PARAMS).map(([key, value]) =>
  [key, key === 'waveform' ? oneOf(raw[key], ['sine','triangle','square','sawtooth','noise'], value) :
    number(raw[key], ['slide','deltaSlide','dutySweep','arpMod','lpfSweep','hpfSweep','phaserOffset','phaserSweep'].includes(key) ? -1 : 0, 1, value)]));

function sanitizeLayer(raw) {
  const result = layer({name:name(raw.name,'Capa'), gain:number(raw.gain,-36,6,-6),
    pan:number(raw.pan,-100,100,0), mute:raw.mute === true, solo:raw.solo === true});
  for (const panel of Object.values(GROUPS)) {
    for (const fields of Object.values(panel)) {
      for (const [key, [, rule, max]] of Object.entries(fields)) {
        result[key] = typeof rule === 'object' ? oneOf(raw[key],Object.keys(rule),result[key]) : number(raw[key],rule,max,result[key]);
      }
    }
  }
  result.bits = Math.round(result.bits);
  result.repeat = Math.round(result.repeat);
  result.downsample = Math.round(result.downsample);
  if (result.wave === 'legacy') result.legacy = legacy(raw.legacy ?? {});
  return result;
}

export function parseProject(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('El archivo no contiene un proyecto.');
  if (typeof raw.waveform === 'string' && typeof raw.startFreq === 'number') {
    return {...newProject(), sound:'Sonido clásico', preset:'', layers:[layer({name:'Síntesis clásica', wave:'legacy', legacy:legacy(raw), gain:0})]};
  }
  if (raw.version !== 1 || !Array.isArray(raw.layers) || !raw.layers.length || !raw.layers.every(v => v && typeof v === 'object' && !Array.isArray(v))) {
    throw new Error('Formato de proyecto incompatible.');
  }
  const base = newProject();
  return {...base, name:name(raw.name,base.name), sound:name(raw.sound,base.sound), preset:oneOf(raw.preset,presets.map(p=>p.id),''),
    layers:raw.layers.slice(0,MAX_LAYERS).map(sanitizeLayer),
    steps:base.steps.map((fallback,i) => {
      const step = raw.steps?.[i];
      return step ? {on:step.on === true, note:Math.round(number(step.note,-24,24,0)), vel:number(step.vel,1,100,100)} : fallback;
    }),
    mode:raw.mode === true, normalize:raw.normalize === true, bpm:number(raw.bpm,40,240,120),
    swing:number(raw.swing,0,70,0), gate:number(raw.gate,10,100,100),
    seed:number(raw.seed,1,2147483647,base.seed),
    division:oneOf(raw.division,[2,4,8],4), channels:oneOf(raw.channels,[1,2],2),
    depth:oneOf(raw.depth,[8,16,24],16), sampleRate:oneOf(raw.sampleRate,[22050,44100,48000],44100),
    favorites:presets.filter(p => Array.isArray(raw.favorites) && raw.favorites.includes(p.id)).map(p => p.id)};
}
