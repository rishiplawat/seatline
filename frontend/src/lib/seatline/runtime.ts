// A deliberate build mode, never a runtime fallback for a failing real API.
export const BROWSER_DEMO = import.meta.env.MODE === 'browser-demo'
