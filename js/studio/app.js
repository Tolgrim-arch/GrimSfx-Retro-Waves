import { GROUPS, WAVES, MAX_LAYERS, layer, presets, fromPreset, newProject, parseProject } from './model.js';
import { DEFAULT_PARAMS, mutateParams } from '../audio/presets.js';
import { RATE, wav } from './audio.js';
import { drawWave } from './scope.js';

const $ = id => document.getElementById(id);
const key = 'grimsfx.studio.v1';
const historyKey = 'grimsfx.studio.history.v1';
const help = {
  wave:'Forma básica que genera la capa. FM crea tonos metálicos.', freq:'Altura inicial del sonido. Más Hz producen un tono más agudo.', sweep:'Cambia el tono a lo largo del sonido. Un valor negativo lo hace descender.', curve:'Determina cuándo se concentra el barrido del tono.', duty:'Proporción de cada ciclo en que el pulso está encendido.', fmIndex:'Intensidad de la modulación FM.', fmRatio:'Relación entre el tono principal y el modulador FM.', noise:'Cantidad de ruido mezclado con el oscilador.', color:'Textura del ruido: blanco brillante, rosa suave o marrón grave.', lfoTarget:'Parámetro que mueve el oscilador de baja frecuencia.', lfoRate:'Velocidad de la oscilación periódica.', lfoDepth:'Intensidad de la oscilación periódica.', attack:'Tiempo que tarda en alcanzar el volumen máximo.', decay:'Tiempo de descenso hasta el nivel de sostén.', hold:'Duración del nivel de sostén.', sustain:'Volumen durante el tramo de sostén.', release:'Tiempo que tarda en apagarse el sonido.', offset:'Retrasa el comienzo de esta capa.', repeat:'Número de veces que se dispara esta capa.', interval:'Tiempo entre las repeticiones de la capa.', filter:'Selecciona qué frecuencias conserva el filtro.', cutoff:'Frecuencia a partir de la cual actúa el filtro.', filterSweep:'Mueve la frecuencia de corte durante el sonido.', resonance:'Realza las frecuencias cercanas al corte.', drive:'Añade distorsión y armónicos.', bits:'Reduce la resolución para una textura digital.', downsample:'Mantiene cada muestra durante más tiempo para un sonido áspero.', reverse:'Reproduce esta capa al revés.', echo:'Volumen de las repeticiones del eco.', echoTime:'Separación temporal entre ecos.', feedback:'Cuánto de cada eco alimenta el siguiente.'
};
const copy = value => structuredClone(value);
const status = message => { $('status').textContent = message; };
const time = value => value.toFixed(3) + ' s';
const db = value => value > 0 ? (20 * Math.log10(value)).toFixed(1) + ' dBFS' : '−∞ dBFS';
const seed = () => 1 + Math.floor(Math.random() * 2147483646);
let project = newProject();
try {
  const saved = localStorage.getItem(key);
  if (saved) project = parseProject(JSON.parse(saved));
} catch { status('Se abrió un proyecto nuevo.'); }

let active = 0, tab = 'Síntesis', favoritesOnly = false;
const past = [], future = [];
try {
  const history = JSON.parse(sessionStorage.getItem(historyKey));
  if (history?.current === JSON.stringify(project)) {
    past.push(...history.past.map(parseProject));
    future.push(...history.future.map(parseProject));
  }
} catch { /* El historial de sesión es opcional. */ }
let lastSaved = copy(project);
let worker, inFlight = 0, requested = 0, renderTimer, result, resultId = 0;
const pendingAudio = new Map();
let ctx, monitor, source, playToken = 0, startTime, animation, loop = false, playback, lastStep;

function node(tag, text, attrs = {}) {
  const element = document.createElement(tag);
  if (text !== null) element.textContent = text;
  for (const [name,value] of Object.entries(attrs)) element.setAttribute(name,value);
  return element;
}
function button(text, action, attrs = {}) {
  const el = node('button',text,{type:'button',...attrs});
  el.onclick = action;
  return el;
}
function select(options, value, action, label) {
  const el = node('select',null,{'aria-label':label});
  for (const [key, text] of Object.entries(options)) el.append(node('option',text,{value:key}));
  el.value = value;
  el.onchange = () => action(el.value);
  return el;
}
function field(label, control) {
  const el = node('label',null,{class:'field'});
  el.append(node('span',label),control);
  return el;
}
function slider(label, value, min, max, step, unit, action) {
  const el = node('input',null,{type:'range',min,max,step,'aria-label':label});
  el.value = value;
  const format = () => Number(el.value) + unit;
  const out = node('output',format());
  const row = node('label',null,{class:'slider'});
  row.append(node('span',label),el,out);
  el.oninput = () => {
    out.textContent = format();
    action(Number(el.value));
    schedule();
  };
  el.onchange = () => remember();
  return row;
}
function number(label, value, min, max, action) {
  const el = node('input',null,{type:'number',min,max,'aria-label':label});
  el.value = value;
  el.onchange = () => {
    const next = Number.isFinite(el.valueAsNumber) ? Math.max(min,Math.min(max,Math.round(el.valueAsNumber))) : value;
    el.value = next;
    action(next);
  };
  return el;
}

function remember(audio = true) {
  if (JSON.stringify(lastSaved) === JSON.stringify(project)) return;
  past.push(lastSaved);
  if (past.length > 60) past.shift();
  future.length = 0;
  persist();
  if (audio) schedule();
}
function persist() {
  lastSaved = copy(project);
  try { localStorage.setItem(key,JSON.stringify(project)); } catch { status('No se pudo guardar en este navegador.'); }
  $('undo').disabled = !past.length;
  $('redo').disabled = $('redo-top').disabled = !future.length;
  $('undo-top').disabled = !past.length;
  try { sessionStorage.setItem(historyKey,JSON.stringify({current:JSON.stringify(project),past,future})); } catch { /* La sesión puede estar llena. */ }
}
function restore(from,to) {
  if (!from.length) return;
  to.push(copy(project));
  project = from.pop();
  active = Math.min(active,project.layers.length-1);
  persist();
  refresh();
  schedule();
}
function change(action) {
  action();
  remember();
  refresh();
}
function setProject(name,value) {
  project[name] = value;
  remember(!['name','sound','sampleRate','depth'].includes(name));
  updateMeta();
}

function renderNow() {
  clearTimeout(renderTimer);
  if (inFlight) return;
  try {
    worker ??= new Worker(new URL('./render-worker.js',import.meta.url),{type:'module'});
    worker.onmessage = ({data}) => {
      inFlight = 0;
      if (data.id !== requested) { renderNow(); return; }
      if (data.error) {
        status('Error al generar audio: '+data.error);
        pendingAudio.clear();
        return;
      }
      result = data.result;
      resultId = data.id;
      updateMeta();
      if (!source) paint();
      else if (loop) start(true);
      const actions = [...pendingAudio.values()];
      pendingAudio.clear();
      actions.forEach(action => action(result));
    };
    worker.onerror = () => {
      inFlight = 0;
      status('No se pudo iniciar el motor de audio.');
      pendingAudio.clear();
      worker.terminate();
      worker = null;
    };
    worker.postMessage({project,id:requested});
    inFlight = requested;
  } catch {
    status('Abre el estudio desde un servidor web para generar audio.');
  }
}
function schedule() {
  requested++;
  clearTimeout(renderTimer);
  renderTimer = setTimeout(renderNow,75);
}
function withAudio(key, action) {
  if (result && resultId === requested) action(result);
  else {
    pendingAudio.set(key,action);
    renderNow();
  }
}

function updateMeta() {
  const duration = result ? '  /  '+time(result.duration) : '';
  $('format').textContent = (project.sampleRate / 1000)+' kHz  /  '+project.depth+' bit  /  '+(project.channels === 2 ? 'Estéreo' : 'Mono')+duration;
  $('sound-name').textContent = ' / '+project.sound;
  $('peak').textContent = result ? 'Pico '+db(result.peak)+(result.rawPeak > 1 && !project.normalize ? ' · Recorte' : '') : 'Generando…';
}
function paint(position = 0) {
  const state = playback ?? result;
  if (!state) return;
  drawWave($('wave'),state,position);
  const axis = $('axis');
  if (axis.dataset.duration !== String(state.duration)) {
    axis.replaceChildren(...Array.from({length:5},(_,i) => node('span',time(state.duration * i / 4))));
    axis.dataset.duration = state.duration;
  }
  $('position').textContent = time(position)+' / '+time(state.duration);
  const current = playback?.ticks.length === 16 ? playback.ticks.findLastIndex(tick => tick.offset / RATE <= position) : -1;
  const step = $('steps').children[current];
  if (step !== lastStep) {
    lastStep?.classList.remove('playing');
    step?.classList.add('playing');
    lastStep = step;
  }
}
function start(live = false) {
  const token = ++playToken;
  const Audio = window.AudioContext ?? window.webkitAudioContext;
  if (!Audio) return status('Este navegador no admite Web Audio.');
  if (!ctx) {
    ctx = new Audio();
    monitor = ctx.createGain();
    monitor.gain.value = Number($('monitor').value);
    monitor.connect(ctx.destination);
  }
  ctx.resume().then(() => {
    if (token !== playToken) return;
    withAudio('play',audio => {
      if (token !== playToken) return;
      stop(false);
      try {
        const buffer = ctx.createBuffer(audio.channels.length,audio.channels[0].length,RATE);
        audio.channels.forEach((channel,i) => buffer.copyToChannel(channel,i));
        const next = ctx.createBufferSource();
        next.buffer = buffer;
        next.loop = loop;
        next.connect(monitor);
        next.onended = () => { if (source === next) stop(false); };
        source = next;
        playback = audio;
        startTime = ctx.currentTime;
        next.start();
        status(live ? 'Reproduciendo · cambios aplicados' : 'Reproduciendo');
        animate();
      } catch { status('No se pudo reproducir el audio.'); }
    });
  }).catch(() => status('El navegador bloqueó el audio.'));
}
function stop(cancel = true) {
  if (cancel) playToken++;
  cancelAnimationFrame(animation);
  if (source) {
    source.onended = null;
    source.stop();
    source.disconnect();
    source = null;
  }
  playback = null;
  paint();
  status('Listo');
}
function animate() {
  const elapsed = ctx.currentTime - startTime;
  paint(loop ? elapsed % playback.duration : Math.min(elapsed,playback.duration));
  animation = requestAnimationFrame(animate);
}

function showPresets() {
  const query = $('search').value.trim().toLocaleLowerCase();
  const family = $('family').value;
  const matches = presets.filter(p => (!family || p.family === family) && p.name.toLocaleLowerCase().includes(query)
    && (!favoritesOnly || project.favorites.includes(p.id)));
  $('presets').replaceChildren(...matches.map(p => {
    const row = node('div',null,{class:'preset-row'});
    const selected = p.id === project.preset;
    const saved = project.favorites.includes(p.id);
    row.append(
      button(p.icon+'  '+p.name,() => change(() => {
        project.layers = fromPreset(p);
        project.preset = p.id;
        project.sound = p.name;
        active = 0;
      }),{'aria-pressed':selected}),
      button(saved ? '★' : '☆',() => {
        project.favorites = saved ? project.favorites.filter(id => id !== p.id) : [...project.favorites,p.id];
        remember(false);
        showPresets();
      },{'aria-label':'Favorito: '+p.name,'aria-pressed':saved,class:'star'}));
    return row;
  }));
  if (!matches.length) $('presets').append(node('p','Sin resultados.',{class:'empty'}));
}

function showLayers() {
  const table = node('div',null,{class:'mixer'});
  project.layers.forEach((voice,i) => {
    const row = node('div',null,{class:'layer-row'});
    const title = node('input',null,{maxlength:60,'aria-label':'Nombre de capa '+(i+1)});
    title.value = voice.name;
    title.onchange = () => {
      voice.name = title.value.trim() || 'Capa '+(i+1);
      title.value = voice.name;
      remember(false);
      if (active === i) $('layer-name').textContent = ' / '+voice.name;
    };
    const selectLayer = button(String(i+1),() => {
      active = i;
      showLayers();
      showInspector();
    },{'aria-pressed':active === i,'aria-label':'Editar capa '+(i+1)});
    row.append(selectLayer,title,select(WAVES,voice.wave,value => change(() => { voice.wave = value; }), 'Forma de capa '+(i+1)),
      slider('Vol',voice.gain,-36,6,.5,' dB',value => { voice.gain = value; }),
      slider('Pan',voice.pan,-100,100,1,'%',value => { voice.pan = value; }),
      button('S',() => change(() => { voice.solo = !voice.solo; }),{'aria-label':'Solo capa '+(i+1),'aria-pressed':voice.solo}),
      button('M',() => change(() => { voice.mute = !voice.mute; }),{'aria-label':'Silenciar capa '+(i+1),'aria-pressed':voice.mute}));
    table.append(row);
  });
  $('layers').replaceChildren(table);
  $('add').disabled = $('duplicate').disabled = project.layers.length >= MAX_LAYERS;
  $('remove').disabled = project.layers.length <= 1;
}
function showInspector() {
  const voice = project.layers[active];
  $('layer-name').textContent = ' / '+voice.name;
  $('inspector-help').textContent = tab === 'Síntesis' ? 'Crea el tono y su movimiento. Cambia Forma para explorar otras texturas.' : tab === 'Envolvente' ? 'Controla cómo empieza, se mantiene y termina cada capa.' : 'Procesa la textura de la capa con filtros, distorsión y eco.';
  $('tabs').replaceChildren(...Object.keys(GROUPS).map(name =>
    button(name,() => { tab = name; showInspector(); },{'aria-pressed':name === tab})));
  const groups = Object.entries(GROUPS[tab]).map(([name, fields]) => {
    const box = node('fieldset',null);
    box.append(node('legend',name));
    for (const [key,[label,rule,max,step,unit = '']] of Object.entries(fields)) {
      if (voice.wave === 'legacy' && (tab === 'Síntesis' && key !== 'wave' || tab === 'FX' && key !== 'reverse' && name !== 'Eco' ||
        tab === 'Envolvente' && name === 'Amplitud')) continue;
      if (key.startsWith('fm') && voice.wave !== 'fm') continue;
      if (key === 'duty' && voice.wave !== 'square') continue;
      const description = help[key];
      if (typeof rule === 'object') {
        const control = select(rule,voice[key],value => {
          voice[key] = value;
          remember();
          if (key === 'wave') { showInspector(); showLayers(); }
        },label);
        control.title = description;
        control.addEventListener('focus',() => { $('inspector-help').textContent = description; });
        control.addEventListener('mouseenter',() => { $('inspector-help').textContent = description; });
        box.append(field(label,control));
      } else {
        const control = slider(label,voice[key],rule,max,step,unit,value => { voice[key] = value; });
        control.title = description;
        control.addEventListener('focusin',() => { $('inspector-help').textContent = description; });
        control.addEventListener('mouseenter',() => { $('inspector-help').textContent = description; });
        control.querySelector('input').setAttribute('aria-description',description);
        box.append(control);
      }
    }
    return box;
  });
  $('controls').replaceChildren(...groups.filter(group => group.children.length > 1));
}
function showSequence() {
  $('mode').setAttribute('aria-pressed',project.mode);
  $('mode').textContent = project.mode ? '◉ Secuencia activa' : '○ Activar secuencia';
  $('seq-options').replaceChildren(
    field('BPM',number('Tempo',project.bpm,40,240,x => setProject('bpm',x))),
    field('Resolución',select({2:'1/8',4:'1/16',8:'1/32'},project.division,x => setProject('division',+x),'Resolución')),
    slider('Swing',project.swing,0,70,1,'%',x => { project.swing = x; }),
    slider('Gate',project.gate,10,100,1,'%',x => { project.gate = x; })
  );
  $('steps').replaceChildren(...project.steps.map((step,i) => {
    const col = node('div',null,{class:'step'});
    col.append(node('span',String(i+1).padStart(2,'0')),button(step.on ? '■' : '□',event => {
      step.on = !step.on;
      project.mode = true;
      remember();
      event.currentTarget.textContent = step.on ? '■' : '□';
      event.currentTarget.setAttribute('aria-pressed',step.on);
      $('mode').setAttribute('aria-pressed',true);
      $('mode').textContent = '◉ Secuencia activa';
    },{'aria-label':'Paso '+(i+1),'aria-pressed':step.on}),
    number('Nota paso '+(i+1),step.note,-24,24,x => { step.note = x; remember(); }),
    number('Velocidad paso '+(i+1),step.vel,1,100,x => { step.vel = x; remember(); }));
    return col;
  }));
}
function refresh() {
  showPresets();
  showLayers();
  showInspector();
  showSequence();
  updateMeta();
}
function insert(voice) {
  if (project.layers.length >= MAX_LAYERS) return;
  change(() => {
    project.layers.push(voice);
    active = project.layers.length-1;
  });
}
function download(blob,name) {
  const url = URL.createObjectURL(blob);
  const link = node('a',null,{href:url,download:name});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
const filename = name => name.toLowerCase().replace(/[^\p{L}\p{N}-]+/gu,'-').replace(/^-|-$/g,'') || 'grimsfx';

$('family').append(node('option','Todas las familias',{value:''}),...[...new Set(presets.map(p => p.family))].map(p => node('option',p,{value:p})));
$('family').onchange = $('search').oninput = showPresets;
$('favorite').onclick = () => {
  favoritesOnly = !favoritesOnly;
  $('favorite').setAttribute('aria-pressed',favoritesOnly);
  showPresets();
};
$('random').onclick = () => change(() => {
  const candidates = presets.filter(p => p.layers);
  const choice = candidates[Math.floor(Math.random()*candidates.length)];
  project.layers = fromPreset(choice);
  project.sound = choice.name+' / aleatorio';
  project.preset = '';
  active = 0;
  vary(.42);
});
function vary(amount) {
  for (const voice of project.layers) {
    if (voice.wave === 'legacy') {
      voice.legacy = mutateParams(voice.legacy ?? DEFAULT_PARAMS,amount);
      continue;
    }
    voice.freq = Math.round(Math.max(20,Math.min(3200,voice.freq * 2 ** ((Math.random()-.5)*amount*2))));
    voice.sweep = Math.round(Math.max(-48,Math.min(48,voice.sweep+(Math.random()-.5)*amount*35)));
    voice.release = Math.round(Math.min(2500,voice.release * (1+(Math.random()-.5)*amount)));
  }
  project.seed = seed();
}
$('mutate').onclick = () => change(() => { vary(.22); project.preset = ''; });
$('add').onclick = () => insert(layer({name:'Capa '+(project.layers.length+1)}));
$('duplicate').onclick = () => insert({...copy(project.layers[active]),name:(project.layers[active].name+' copia').slice(0,60)});
$('remove').onclick = () => change(() => {
  if (project.layers.length <= 1) return;
  project.layers.splice(active,1);
  active = Math.min(active,project.layers.length-1);
});
$('mode').onclick = () => change(() => { project.mode = !project.mode; });
$('clear').onclick = () => change(() => { project.steps.forEach(step => { step.on = false; }); });
$('undo').onclick = $('undo-top').onclick = () => restore(past,future);
$('redo').onclick = $('redo-top').onclick = () => restore(future,past);
$('play').onclick = () => start();
$('stop').onclick = () => stop();
$('loop').onclick = () => {
  loop = !loop;
  if (source) source.loop = loop;
  $('loop').setAttribute('aria-pressed',loop);
};
$('monitor').oninput = () => { if (monitor) monitor.gain.value = Number($('monitor').value); };
$('project').onclick = () => {
  $('project-name').value = project.name;
  $('sound-title').value = project.sound;
  $('project-dialog').showModal();
};
$('project-name').onchange = () => {
  setProject('name',$('project-name').value.trim() || 'Mi juego');
  $('project-name').value = project.name;
};
$('sound-title').onchange = () => {
  setProject('sound',$('sound-title').value.trim() || 'Sonido');
  $('sound-title').value = project.sound;
};
$('save-json').onclick = () => download(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}),filename(project.name)+'.json');
$('import-json').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 1_000_000) throw new Error('El archivo supera 1 MB.');
    const next = parseProject(JSON.parse(await file.text()));
    stop();
    change(() => { project = next; active = 0; });
    $('project-dialog').close();
    status('Proyecto importado');
  } catch (error) {
    $('project-dialog').close();
    status(error instanceof SyntaxError ? 'JSON inválido.' : error.message);
  }
};
$('reset').onclick = () => {
  stop();
  change(() => { project = newProject(); active = 0; });
  $('project-dialog').close();
  status('Proyecto nuevo · Deshacer recupera el anterior');
};
$('export').onclick = () => {
  const normalize = node('input',null,{type:'checkbox'});
  normalize.checked = project.normalize;
  normalize.onchange = () => setProject('normalize',normalize.checked);
  $('export-settings').replaceChildren(
    field('Frecuencia',select({22050:'22.05 kHz',44100:'44.1 kHz',48000:'48 kHz'},project.sampleRate,x=>setProject('sampleRate',+x),'Frecuencia de exportación')),
    field('Profundidad',select({8:'8 bit',16:'16 bit',24:'24 bit'},project.depth,x=>setProject('depth',+x),'Profundidad de exportación')),
    field('Canales',select({1:'Mono',2:'Estéreo'},project.channels,x=>setProject('channels',+x),'Canales de exportación')),
    field('Normalizar a −0.7 dBFS',normalize)
  );
  $('export-dialog').showModal();
};
$('download').onclick = () => withAudio('export',audio => {
  download(wav(audio.channels,project.sampleRate,project.depth),filename(project.sound)+'.wav');
  $('export-dialog').close();
  status('WAV generado');
});
document.addEventListener('keydown',event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.target.closest('dialog')) {
    event.preventDefault();
    if (event.shiftKey) restore(future,past);
    else restore(past,future);
    return;
  }
  if (event.target.closest('input,select,textarea,dialog') || event.repeat) return;
  if (event.code === 'Space' && !event.target.closest('button,a')) {
    event.preventDefault();
    if (source) stop();
    else start();
  }

});
new ResizeObserver(() => { if (!source) paint(); }).observe($('wave'));
persist();
refresh();
schedule();
