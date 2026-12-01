import { appendFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const FIRST_FONTS = [/^inter-latin-wght-normal-[\w-]+\.woff2$/, /^jetbrains-mono-latin-wght-normal-[\w-]+\.woff2$/];

export default function fontPreloadPlugin() {
  return {
    name: 'font-preload',
    async postBuild({ outDir }) {
      const files = await readdir(join(outDir, 'assets/fonts'));
      const fonts = FIRST_FONTS.map((pattern) => files.find((file) => pattern.test(file)));

      if (fonts.some((file) => file === undefined)) {
        throw new Error(`font-preload: missing first-screen font in assets/fonts (${fonts.join(', ')})`);
      }

      const link = fonts
        .map((file) => `</assets/fonts/${file}>; rel=preload; as=font; type="font/woff2"; crossorigin`)
        .join(', ');

      await appendFile(join(outDir, '_headers'), `\n/\n  Link: ${link}\n\n/docs/*\n  Link: ${link}\n`);
    },
  };
}
