import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

const IGNORED_DIRS = new Set(['node_modules', 'dist', '.git', 'data', '.aistudio']);
const IGNORED_FILES = new Set(['.env', '.env.local', 'krikbuzz-live.zip']);

function collectFiles(rootDir: string, currentDir: string, zip: JSZip): void {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name) || IGNORED_FILES.has(entry.name)) continue;
    const fullPath = path.join(currentDir, entry.name);
    const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      collectFiles(rootDir, fullPath, zip);
    } else if (entry.isFile()) {
      zip.file(relPath, fs.readFileSync(fullPath));
    }
  }
}

export async function buildProjectZipBuffer(): Promise<Buffer> {
  const rootDir = path.resolve(process.cwd());
  const zip = new JSZip();
  const folder = zip.folder('krikbuzz-live');
  if (!folder) {
    throw new Error('Failed to initialize ZIP archive folder');
  }
  collectFiles(rootDir, rootDir, folder);
  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
