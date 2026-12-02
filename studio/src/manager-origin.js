// Where Studio compositions load uploaded assets and rendered outputs from
// (the ReelNex Manager server). Remotion exposes .env variables to the bundle,
// so set REMOTION_MANAGER_ORIGIN there when the Manager runs on a port other
// than 3001 (keep it in sync with PORT).
export const MANAGER_ORIGIN =
  process.env.REMOTION_MANAGER_ORIGIN || "http://localhost:3001";
