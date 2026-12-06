# GrimSfx - Retro Waves

[![Live Demo](https://img.shields.io/badge/LIVE_DEMO-GrimSfx_Retro_Waves-0284c7?style=for-the-badge&labelColor=090a0f&logo=githubpages&logoColor=00f0ff)](https://tolgrim-arch.github.io/GrimSfx-Retro-Waves/)

> **Prueba la app en vivo:** [https://tolgrim-arch.github.io/GrimSfx-Retro-Waves/](https://tolgrim-arch.github.io/GrimSfx-Retro-Waves/)

## Laboratorio SFX

Editor de efectos de sonido para videojuegos con interfaz pixelada y síntesis en el navegador. La portada abre el estudio. El enlace **Modo clásico** abre el editor original en español e inglés.

- **Biblioteca** de presets por familia, búsqueda, favoritos, variaciones y generación aleatoria.
- **Mezclador** de hasta ocho capas con volumen, panorama, solo y silencio. Cada capa admite inicio y repeticiones independientes.
- **Síntesis** por osciladores, FM o ruido con tres colores. Incluye barrido de tono, modulación LFO y envolvente de amplitud.
- **Procesamiento** por capa con filtros resonantes de corte variable, saturación, reducción de bits y de frecuencia efectiva, inversión y eco.
- **Secuenciador** de 16 pasos con nota relativa en semitonos, velocidad, tempo, resolución, swing y gate. Un gate inferior al 100 % acorta cada disparo. Al 100 % las colas se superponen.
- **Exportación PCM WAV** mono o estéreo a 22.05, 44.1 o 48 kHz y 8, 16 o 24 bits. La normalización es opcional. El nivel de monitor afecta solo a la escucha.
- **Proyectos JSON** con autoguardado local y deshacer/rehacer. También puedes importar el JSON de parámetros del editor clásico.

### Ejecutar localmente

El repositorio es estático y no tiene dependencias de compilación. Ejecuta un servidor HTTP en su raíz y abre la dirección que imprime.

```sh
python3 -m http.server 3000
```

El estudio se abre en `http://localhost:3000/` y la versión clásica en `http://localhost:3000/classic.html`. Los módulos y el worker necesitan HTTP o HTTPS.

### Código

- `js/studio/model.js` define presets, parámetros y validación de proyectos.
- `js/studio/audio.js` sintetiza y mezcla en PCM y codifica la salida WAV.
- `js/studio/render-worker.js` calcula el audio fuera del hilo de la interfaz.
- `js/studio/app.js` conecta el editor, el transporte y el almacenamiento local.
- `js/audio/`, `js/ui/` y `js/i18n/` contienen el motor y componentes clásicos.
