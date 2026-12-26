import { FireService } from './fires.service.js';
import { Municipalities } from './geo/municipalities.js';
import { type CollectorOptions, InpeCollector } from './inpe/collector.js';
import { HotspotStore } from './store.js';

export const MESH_FILE = new URL('../../data/municipalities.json.gz', import.meta.url);

export interface Core {
  fires: FireService;
  collector: InpeCollector;
}

export function createCore(
  options: CollectorOptions,
  places = Municipalities.fromFile(MESH_FILE),
): Core {
  const store = new HotspotStore();
  const collector = new InpeCollector(store, places, options);
  return { collector, fires: new FireService(store, places, collector, options.now) };
}
