import { feedStatus, type FireService, NOTICE } from './fires.service.js';
import type { SourceMeta } from './freshness.js';
import type { Quake } from './usp/source.js';
import type { Warning } from './inmet/source.js';
import type { QuakeService } from './quakes.service.js';
import type { SnapshotCollector } from './snapshot.js';
import type { WarningService } from './warnings.service.js';

/** Age and health of everything Vigia holds. */
export class StatusService {
  constructor(
    private readonly fires: FireService,
    private readonly quakes: QuakeService,
    private readonly warnings: WarningService,
    private readonly usp: SnapshotCollector<Quake>,
    private readonly inmet: SnapshotCollector<Warning>,
  ) {}

  read() {
    const fire = this.fires.status();
    const sources: SourceMeta[] = [
      ...fire.meta.sources,
      this.quakes.source(),
      this.warnings.source(),
    ];
    const held = <T>(source: SourceMeta, count: () => T) =>
      source.status === 'unavailable' ? null : count();
    return {
      hotspots: fire.hotspots,
      earthquakes: held(sources[1]!, () => this.usp.items.length),
      warnings: held(sources[2]!, () => this.warnings.match({}).length),
      rejected_lines: fire.rejected_lines,
      rejected_entries: { usp: this.usp.rejected, inmet: this.inmet.rejected },
      feeds: {
        ...fire.feeds,
        earthquakes: feedStatus(this.usp.feed),
        warnings: feedStatus(this.inmet.feed),
      },
      meta: { ...fire.meta, sources, notice: NOTICE },
    };
  }
}
