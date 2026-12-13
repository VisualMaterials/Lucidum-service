// Every link and fetch goes through these: Next.js basePath doesn't rewrite hand-written paths (DC0 notes).
export const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "/s/sorrel-and-fig";
export const href = (path: string) => `${BASE}${path === "/" ? "" : path}` || "/";
