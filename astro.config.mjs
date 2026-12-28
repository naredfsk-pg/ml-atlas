import { mkdirSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { unified } from '@astrojs/markdown-remark';
import { defineConfig } from 'astro/config';
import rehypeKatex from 'rehype-katex';
import remarkDirective from 'remark-directive';
import remarkMath from 'remark-math';
import remarkLesson from './src/lessons/remark-lesson.ts';

// The chat index is built from the same catalog as the pages but must never be served by the web image,
// so it is moved out of dist/ once the static output exists.
function chatIndexOutput() {
  let root;
  return {
    name: 'ml-atlas:chat-index',
    hooks: {
      'astro:config:done': ({ config }) => {
        root = config.root;
      },
      'astro:build:done': ({ dir }) => {
        const target = new URL('dist-chat/', root);
        mkdirSync(target, { recursive: true });
        renameSync(fileURLToPath(new URL('chat-index.json', dir)), fileURLToPath(new URL('chat-index.json', target)));
      },
    },
  };
}

export default defineConfig({
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
  cacheDir: './.cache/astro',
  integrations: [chatIndexOutput()],
  markdown: {
    processor: unified({ remarkPlugins: [remarkMath, remarkDirective, remarkLesson], rehypePlugins: [rehypeKatex] }),
    // The high-contrast theme keeps every token above WCAG AA on a white code background.
    shikiConfig: { theme: 'github-light-high-contrast' },
  },
});
