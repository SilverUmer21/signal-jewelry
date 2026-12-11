import { defineConfig } from 'vite';

// Three builds from one source:
//   npm run build             -> dist/              the open web build, stand-in ads
//   npm run build:android     -> dist-android/      the Capacitor app, AdMob and Remove ads
//   npm run build:crazygames  -> dist-crazygames/   the CrazyGames upload, their SDK
export default defineConfig(({ mode }) => ({
  base: './',
  build: {
    outDir: mode === 'android' ? 'dist-android' : mode === 'crazygames' ? 'dist-crazygames' : 'dist',
    target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1200,
    rollupOptions: { input: { main: 'index.html' } },
  },
  plugins: [{
    name: 'crazygames-sdk',
    // their SDK must load before the game; only the portal build gets it
    transformIndexHtml(html: string) {
      if (mode !== 'crazygames') return html;
      return html.replace('</head>', '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>\n</head>');
    },
  }],
}));
