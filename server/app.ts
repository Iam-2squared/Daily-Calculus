import { createAppWithStore, type Options } from "./app-core.js";
import { configuredStore } from "./store.js";
export function createApp(databasePath?: string, options: Options = {}) {
  return createAppWithStore(options.store || configuredStore(databasePath), options);
}
