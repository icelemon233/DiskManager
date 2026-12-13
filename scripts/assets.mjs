import fs from 'node:fs/promises';
import path from 'node:path';
import { prepareIcons, sizes } from './cinna-icons.mjs';

const { info } = prepareIcons();
const assets = path.resolve(import.meta.dirname, '../assets');
const masterSha256 = info.files['1024.png'];
await fs.writeFile(
  path.join(assets, 'brand-manifest.json'),
  JSON.stringify(
    {
      product: info.app,
      variant: 'disk-analyzer',
      source: 'icon-master.png',
      sourceSha256: masterSha256,
      masterSha256,
      sizes,
      icons: info,
    },
    null,
    2,
  ) + '\n',
);
console.log('Verified DiskManager icons');
