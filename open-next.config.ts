import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import staticAssetsIncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache';

const previewConfig = defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});

const production = defineCloudflareConfig();

export default process.env.ORLINA_PAGES_PRODUCTION === '1'
  ? {
      ...production,
      dangerous: { ...production.dangerous, disableIncrementalCache: true, disableTagCache: true },
    }
  : previewConfig;
