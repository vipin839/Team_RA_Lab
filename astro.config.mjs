import { defineConfig } from 'astro/config';

// Pages are written with root-absolute links ("/research/"). scripts/postbuild.mjs
// rewrites them as relative links, so the built site works at any address:
// username.github.io, username.github.io/repository, or a custom domain.
export default defineConfig({
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'never' },
  devToolbar: { enabled: false },
});
