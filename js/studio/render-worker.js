import { render } from './audio.js';

self.onmessage = ({data}) => {
  try {
    const result = render(data.project);
    self.postMessage({id:data.id, result}, result.channels.map(channel => channel.buffer));
  } catch (error) {
    self.postMessage({id:data.id, error:error.message});
  }
};
