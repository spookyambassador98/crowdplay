import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import MCR from 'monocart-coverage-reports';
import { AnyMap, encodedMap } from '@jridgewell/trace-mapping';

const chunks = join(__dirname, '..', '.next', 'static', 'chunks');

const options = {
  name: 'Crowdplay web E2E coverage',
  outputDir: '../coverage/web',
  reports: ['json-summary', 'console-summary', 'html'],
  entryFilter: (entry: { url: string }) => entry.url.includes('/_next/static/chunks/'),
  // Only our own code, not React/Next/three from node_modules.
  sourceFilter: (path: string) => /(^|\/)src\//.test(path) && !path.includes('node_modules'),
  // Read the production source maps from disk and flatten Turbopack's sectioned
  // index maps into plain maps, which the coverage converter understands.
  sourceMapResolver: async (url: string) => {
    const file = join(chunks, basename(new URL(url).pathname));
    if (!existsSync(file)) return null;
    const map = encodedMap(new AnyMap(readFileSync(file, 'utf8')));
    return { ...map, sources: map.sources.map((s) => (s ?? '').replace(/^turbopack:\/\/\/\[project\]\//, '')) };
  },
  cleanCache: false,
};

export const coverageReport = () => MCR(options as any);

export function addCoverageReport(data: unknown[]) {
  if (!data.length) return;
  return coverageReport().add(data as any);
}
