import pkg from './package.json' with { type: 'json' };

export const KIT_NAME = pkg.name;
export const KIT_VERSION = pkg.version;

// SemVer 2.0.0, with a bound on untrusted header lengths.
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*))*)?(?:\+[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/;

export const isKitVersion = (value) => typeof value === 'string' && value.length <= 128 && value === value.trim() && SEMVER.test(value);
