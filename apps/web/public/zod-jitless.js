// Runs before the module graph. Zod treats an existing jitless config as
// final and does not probe `new Function`, which a strict content security
// policy would report even though the probe is caught.
globalThis.__zod_globalConfig = { jitless: true };
