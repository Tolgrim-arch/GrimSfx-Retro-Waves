const cache = new WeakMap();

export function drawWave(canvas, audio, position) {
  const width = Math.max(1,Math.floor(canvas.clientWidth));
  const height = Math.max(1,Math.floor(canvas.clientHeight));
  const ratio = window.devicePixelRatio || 1;
  let layer = cache.get(canvas);
  if (layer?.audio !== audio || layer.width !== width || layer.height !== height || layer.ratio !== ratio) {
    const background = document.createElement('canvas');
    background.width = canvas.width = Math.round(width * ratio);
    background.height = canvas.height = Math.round(height * ratio);
    const ctx = background.getContext('2d');
    ctx.scale(ratio,ratio);
    ctx.fillStyle = '#080c14';
    ctx.fillRect(0,0,width,height);
    ctx.fillStyle = '#24344a';
    for (let i = 0; i <= 24; i++) ctx.fillRect(Math.floor((width-1)*i/24),0,1,height);
    for (let i = 0; i <= 4; i++) ctx.fillRect(0,Math.floor((height-1)*i/4),width,1);
    const length = audio.channels[0].length;
    const columns = Math.max(1,Math.floor(width/3));
    ctx.fillStyle = '#79f6ac';
    for (let x = 0; x < columns; x++) {
      const start = Math.floor(length*x/columns);
      const end = Math.floor(length*(x+1)/columns);
      let lo = 0, hi = 0;
      for (const channel of audio.channels) {
        for (let i = start; i < end; i++) {
          lo = Math.min(lo,channel[i]);
          hi = Math.max(hi,channel[i]);
        }
      }
      const y = Math.floor(height/2 - hi * height * .47);
      const span = Math.max(2,Math.ceil((hi-lo)*height*.47));
      ctx.fillRect(x*3,y,2,span);
    }
    layer = {audio,width,height,ratio,background};
    cache.set(canvas,layer);
  }
  const ctx = canvas.getContext('2d');
  ctx.drawImage(layer.background,0,0);
  if (position > 0) {
    ctx.fillStyle = '#f4bcff';
    ctx.fillRect(Math.min(canvas.width-2,Math.floor(canvas.width * position / audio.duration)),0,Math.ceil(ratio),canvas.height);
  }
}
