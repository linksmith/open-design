import { Buffer } from 'node:buffer';
import { inferLegacyManifest } from './artifact-manifest.js';

type JsonObject = Record<string, unknown>;

export interface CreateProjectArtifactInput {
  name: string;
  content: string;
  encoding?: 'utf8' | 'base64' | string;
  artifactManifest?: unknown;
}

export interface CreateProjectArtifactOptions {
  projectsRoot: string;
  projectId: string;
  input: CreateProjectArtifactInput;
  metadata?: unknown;
  writeProjectFile: (
    projectsRoot: string,
    projectId: string,
    name: string,
    body: Buffer,
    options: { overwrite: false; artifactManifest: unknown },
    metadata?: unknown,
  ) => Promise<unknown>;
}

export function buildCreateArtifactRequestBody(input: CreateProjectArtifactInput): JsonObject {
  return {
    name: input.name,
    content: input.content,
    encoding: input.encoding === 'base64' ? 'base64' : 'utf8',
    artifact: true,
    overwrite: false,
    ...(input.artifactManifest === undefined ? {} : { artifactManifest: input.artifactManifest }),
  };
}

export function resolveCreateArtifactManifest(input: CreateProjectArtifactInput): unknown {
  return input.artifactManifest === undefined ? inferLegacyManifest(input.name) : input.artifactManifest;
}

export async function createProjectArtifactFile(options: CreateProjectArtifactOptions): Promise<unknown> {
  const { input } = options;
  const body = input.encoding === 'base64'
    ? Buffer.from(input.content, 'base64')
    : Buffer.from(input.content, 'utf8');
  return await options.writeProjectFile(
    options.projectsRoot,
    options.projectId,
    input.name,
    body,
    {
      overwrite: false,
      artifactManifest: resolveCreateArtifactManifest(input),
    },
    options.metadata,
  );
}

export async function postCreateArtifactRequest(args: {
  baseUrl: string;
  projectId: string;
  input: CreateProjectArtifactInput;
}): Promise<unknown> {
  const response = await fetch(
    `${args.baseUrl.replace(/\/$/, '')}/api/projects/${encodeURIComponent(args.projectId)}/files`,
    {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify(buildCreateArtifactRequestBody(args.input)),
    },
  );
  const text = await response.text();
  let body: unknown = text;
  if (text.length > 0) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = { message: text };
    }
  }
  if (!response.ok) {
    const error = new Error(`daemon artifact endpoint failed with ${response.status}`);
    (error as Error & { details?: unknown; status?: number }).details = body;
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }
  return body;
}
