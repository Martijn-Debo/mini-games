// Optionele ontwikkelserver. Het spel zelf heeft geen build-stap nodig (zie README.md).
// `npm run dev:lan` start https op het lokale netwerk, zodat ook een telefoon de camera mag gebruiken.
import basicSsl from '@vitejs/plugin-basic-ssl';

export default {
  root: '../..',                 // hele repo, zodat manifest en service worker meedoen
  cacheDir: 'games/bellenpret/node_modules/.vite',
  plugins: [basicSsl()],
  server: { open: '/games/bellenpret/', port: 5173 },
  optimizeDeps: { noDiscovery: true, include: [] },
};
