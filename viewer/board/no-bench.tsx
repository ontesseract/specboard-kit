// The standalone spec view has no test story data.
export function hasBenchStories(_specPath: string): boolean {
  return false;
}

export function benchStoriesFor(_specPath: string, _id: string): string[] {
  return [];
}

export function StoriesCiting(_props: { specPath: string; id: string; kind?: 'requirement' | 'scenario' }) {
  return null;
}

export function BenchSpecCoverage(_props: { specPath: string }) {
  return null;
}
