import { describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { buildCreateArtifactRequestBody, createProjectArtifactFile } from '../src/artifact-create.js';
import { listFiles, writeProjectFile } from '../src/projects.js';

describe('normal artifact create helper', () => {
  it('builds the non-overwrite HTTP request body used by MCP and CLI', () => {
    expect(buildCreateArtifactRequestBody({
      name: 'index.html',
      content: '<!doctype html>',
    })).toEqual({
      name: 'index.html',
      content: '<!doctype html>',
      encoding: 'utf8',
      artifact: true,
      overwrite: false,
    });
  });

  it('infers an artifact manifest and writes with overwrite disabled', async () => {
    const writeProjectFile = vi.fn(async () => ({ name: 'deck.html' }));

    await createProjectArtifactFile({
      projectsRoot: '/tmp/projects',
      projectId: 'project-1',
      input: {
        name: 'deck.html',
        content: '<!doctype html><h1>Deck</h1>',
      },
      writeProjectFile,
    });

    expect(writeProjectFile).toHaveBeenCalledWith(
      '/tmp/projects',
      'project-1',
      'deck.html',
      Buffer.from('<!doctype html><h1>Deck</h1>', 'utf8'),
      {
        overwrite: false,
        artifactManifest: expect.objectContaining({
          kind: 'deck',
          renderer: 'deck-html',
          entry: 'deck.html',
        }),
      },
      undefined,
    );
  });

  it('passes existing target errors through to callers', async () => {
    const err = new Error('file already exists') as Error & { code?: string };
    err.code = 'EEXIST';
    const writeProjectFile = vi.fn(async () => {
      throw err;
    });

    await expect(createProjectArtifactFile({
      projectsRoot: '/tmp/projects',
      projectId: 'project-1',
      input: {
        name: 'index.html',
        content: '<!doctype html>',
      },
      writeProjectFile,
    })).rejects.toMatchObject({ code: 'EEXIST' });
  });

  it('lists explicit manifests for nested artifact entry files', async () => {
    const projectsRoot = await mkdtemp(path.join(tmpdir(), 'od-artifact-create-'));
    try {
      await createProjectArtifactFile({
        projectsRoot,
        projectId: 'project-1',
        input: {
          name: 'dry-run/deck.html',
          content: '<!doctype html><h1>Deck</h1>',
          artifactManifest: {
            kind: 'deck',
            renderer: 'deck-html',
            exports: ['html', 'pdf'],
            title: 'Nested Deck',
          },
        },
        writeProjectFile: writeProjectFile as any,
      });

      const files = await listFiles(projectsRoot, 'project-1');
      expect(files).toEqual([
        expect.objectContaining({
          name: 'dry-run/deck.html',
          artifactKind: 'deck',
          artifactManifest: expect.objectContaining({
            kind: 'deck',
            renderer: 'deck-html',
            title: 'Nested Deck',
            entry: 'dry-run/deck.html',
          }),
        }),
      ]);
    } finally {
      await rm(projectsRoot, { recursive: true, force: true });
    }
  });
});
