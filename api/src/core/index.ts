import { FireService } from './fires.service.js';
import { Municipalities } from './geo/municipalities.js';
import { readInmet } from './inmet/source.js';
import { type CollectorOptions, InpeCollector } from './inpe/collector.js';
import { BreachLists } from './leaks/lists.js';
import { type LeakTiming, LeakService } from './leaks/service.js';
import { NearbyService } from './nearby.service.js';
import { QuakeService } from './quakes.service.js';
import { SnapshotCollector } from './snapshot.js';
import { StatusService } from './status.service.js';
import { HotspotStore } from './store.js';
import { readUsp } from './usp/source.js';
import { WarningService } from './warnings.service.js';

export const MESH_FILE = new URL('../../data/municipalities.json.gz', import.meta.url);

export type Core = ReturnType<typeof createCore>;

export function createCore(
  options: CollectorOptions & { leakTiming?: LeakTiming },
  places = Municipalities.fromFile(MESH_FILE),
) {
  const { now, onError } = options;
  const store = new HotspotStore();
  const collector = new InpeCollector(store, places, options);
  const usp = new SnapshotCollector('usp', () => readUsp({ ...options, places }), now, onError);
  const inmet = new SnapshotCollector(
    'inmet',
    () => readInmet({ ...options, places }),
    now,
    onError,
  );
  const fires = new FireService(store, places, collector, now);
  const quakes = new QuakeService(usp, now);
  const warnings = new WarningService(inmet, places, now);
  const breachLists = new BreachLists(options);
  return {
    breachLists,
    leaks: new LeakService(breachLists, options, options.leakTiming),
    collector,
    usp,
    inmet,
    fires,
    quakes,
    warnings,
    nearby: new NearbyService(fires, quakes, warnings, places, now),
    status: new StatusService(fires, quakes, warnings, usp, inmet),
  };
}
