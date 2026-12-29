import { defineConfig } from 'astro/config';

// Pages are written with root-absolute links ("/research/"). scripts/postbuild.mjs
// rewrites them as relative links, so the built site works at any address:
// username.github.io, username.github.io/repository, or a custom domain.
export default defineConfig({
  trailingSlash: 'always',
  // Not the default "_astro": GitHub Pages skips folders that start with an underscore
  // when the hidden .nojekyll file is missing.
  build: { format: 'directory', inlineStylesheets: 'never', assets: 'assets' },
  devToolbar: { enabled: false },
  // Keeps media queries in the form that phones from 2021 understand.
  vite: { build: { cssTarget: ['chrome100', 'safari15', 'firefox100'] } },
});
