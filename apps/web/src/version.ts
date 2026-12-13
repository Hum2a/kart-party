declare const __APP_VERSION__: string;
declare const __BUILD_COMMIT__: string;

/** Release version from the repository root package.json, injected by Vite. */
export const appVersion = __APP_VERSION__;
/** Short commit the web build came from, injected by Vite ("unknown" if absent). */
export const buildCommit = __BUILD_COMMIT__;
