import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

const WINDOWS_ILLEGAL_RE = /[\x00-\x1f<>:"/\\|?*]/;
const WINDOWS_RESERVED_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

async function loadImporterModule() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'get-importer-test-'));
  const outfile = path.join(tmpDir, 'importer.cjs');
  await esbuild.build({
    entryPoints: [path.resolve('lib/get/importer.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['obsidian'],
    outfile,
  });
  const mod = await import(`file://${outfile}`);
  return { mod: mod.default ?? mod, tmpDir };
}

test('importMemos sanitizes Windows-illegal characters in note titles (issue #1)', async () => {
  const { mod, tmpDir } = await loadImporterModule();
  try {
    const writtenPaths = [];
    const mockApp = {
      vault: {
        adapter: {
          mkdir: async () => {},
          write: async (filePath) => {
            writtenPaths.push(filePath);
          },
        },
      },
    };

    const importer = new mod.GetImporter(mockApp, {
      getTarget: 'Get',
      memoTarget: 'notes',
      mergeByDate: false,
      expOptionAllowbilink: false,
    });

    const fakeCore = {
      memos: [
        {
          id: 'n1',
          title: '从"知识消费"到"能力生产线"的xxxx',
          date: '2026-02-21',
          content: 'body 1',
        },
        {
          id: 'n2',
          title: 'A<B>C:D/E\\F|G?H*I... ',
          date: '2026-02-21',
          content: 'body 2',
        },
        {
          id: 'n3',
          title: 'CON',
          date: '2026-02-21',
          content: 'body 3',
        },
        {
          id: 'n4',
          title: '???',
          date: '2026-02-21',
          content: 'body 4',
        },
      ],
      files: {},
    };

    await importer.importMemos(fakeCore);

    assert.equal(writtenPaths.length, 4);
    for (const fullPath of writtenPaths) {
      const base = path.posix.basename(fullPath);
      assert.ok(base.endsWith('.md'), `expected .md filename, got: ${base}`);
      assert.equal(
        WINDOWS_ILLEGAL_RE.test(base),
        false,
        `filename contains Windows-illegal characters: ${base}`,
      );
      const stem = base.slice(0, -3);
      assert.ok(stem.length > 0 && !/[. ]$/.test(stem), `invalid filename stem: ${stem}`);
      assert.equal(
        WINDOWS_RESERVED_RE.test(stem),
        false,
        `filename uses Windows reserved name: ${stem}`,
      );
    }
    assert.ok(
      writtenPaths[0].includes('知识消费') && !path.posix.basename(writtenPaths[0]).includes('"'),
      `expected sanitized Chinese title without quotes, got: ${writtenPaths[0]}`,
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('sanitizeFileName handles illegal chars, trailing dots/spaces, reserved names, and fallback', async () => {
  const { mod, tmpDir } = await loadImporterModule();
  try {
    assert.equal(
      mod.sanitizeFileName('从"知识消费"到"能力生产线"的xxxx'),
      '从_知识消费_到_能力生产线_的xxxx',
    );
    assert.equal(mod.sanitizeFileName('A<B>C:D/E\\F|G?H*I... '), 'A_B_C_D_E_F_G_H_I');
    assert.equal(mod.sanitizeFileName('CON'), '_CON');
    assert.equal(mod.sanitizeFileName('nul'), '_nul');
    assert.equal(mod.sanitizeFileName('???'), 'Untitled');
    assert.equal(mod.sanitizeFileName('   '), 'Untitled');
    assert.equal(mod.sanitizeFileName('正常中文标题'), '正常中文标题');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
