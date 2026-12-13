import { build, transform } from 'esbuild';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
process.chdir(resolve(import.meta.dirname, '..'));
await mkdir('dist', { recursive: true });
const source = f => readFile(join('src', f), 'utf8');
const [page, css, js] = await Promise.all([
  source('index.html'),
  source('ui.css').then(css =>
    transform(css, { loader: 'css', minify: true, target: ['safari16', 'chrome108'] }),
  ),
  build({
    entryPoints: ['src/main.ts'],
    loader: { '.wgsl': 'text' },
    target: 'es2020',
    format: 'iife',
    platform: 'browser',
    bundle: true,
    minify: true,
    legalComments: 'none',
    write: false,
    charset: 'utf8',
    define: { BUILD_BYTES: '999999' },
  }),
]);
let html = page.replace('/*STYLE*/', () => css.code).replace('/*SCRIPT*/', () => js.outputFiles[0].text);
if (html.match(/999999/g)?.length !== 1) throw Error('Expected one bundle marker');
const size = Buffer.byteLength(html);
html = html.replace('999999', String(size).padEnd(6, ' '));
if (size !== Buffer.byteLength(html)) throw Error('Invalid byte counter');
await writeFile('dist/.index.tmp', html);
await rename('dist/.index.tmp', 'dist/index.html');
const zip = spawnSync(
  'python3',
  [
    '-c',
    `
from pathlib import Path
from zipfile import ZipFile,ZipInfo,ZIP_DEFLATED
data=Path('dist/index.html').read_bytes()
entry=ZipInfo('index.html',(2026,12,13,0,0,0));entry.external_attr=0o100644<<16
tmp=Path('dist/.prism.tmp')
with ZipFile(tmp,'w') as f:f.writestr(entry,data,compress_type=ZIP_DEFLATED,compresslevel=9)
with ZipFile(tmp) as f:
 assert f.namelist()==['index.html'] and f.read('index.html')==data and not f.testzip()
assert len(data)+tmp.stat().st_size<=350_000
tmp.replace('dist/prism-core-3d.zip')
`,
  ],
  { stdio: 'inherit' },
);
if (zip.status !== 0) throw Error('Archive check failed');
for (const file of ['index.html', 'prism-core-3d.zip']) {
  const content = await readFile('dist/' + file);
  console.log(file, content.length, 'bytes', createHash('sha256').update(content).digest('hex'));
}
