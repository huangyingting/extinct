import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function googleTagManagerContainerId(raw: string | undefined) {
  const value = raw?.trim();
  return value && /^GTM-[A-Z0-9]+$/.test(value) ? value : null;
}

function googleTagManager(containerId: string | null): Plugin {
  return {
    name: 'google-tag-manager',
    transformIndexHtml(html) {
      if (!containerId) return html;

      const encodedId = encodeURIComponent(containerId);
      const init = `<script>window.dataLayer=window.dataLayer||[];window.dataLayer.push({'gtm.start':new Date().getTime(),'event':'gtm.js'});</script>`;
      const loader = `<script async src="https://www.googletagmanager.com/gtm.js?id=${encodedId}&l=dataLayer"></script>`;
      const noscript = `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${encodedId}&l=dataLayer" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>`;

      return html
        .replace('</head>', `${init}${loader}</head>`)
        .replace('<body>', `<body>${noscript}`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const containerId = googleTagManagerContainerId(env.VITE_GTM_ID ?? process.env.VITE_GTM_ID);

  return {
    base: './',
    plugins: [react(), googleTagManager(containerId)],
    build: {
      assetsDir: 'bundle',
      chunkSizeWarningLimit: 1800,
    },
  };
});
