import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { assetsFor, inventory, manifestAt, manifestName, verifyAssets } from './pages-release-assets.mjs';
import { smokeProduction } from './smoke-pages-production.mjs';
import { RELEASE_STATE_PATH } from '../cloudflare-pages.mjs';

const repository = 'orlina220-png/orlina';
const branch = 'cloudflare-production';
const releaseLock = 'tags/orlina-production-release-lock';
const pagesName = 'orlina-store';
const account = '8f519e3f1a09dbf6803b96cf3e47fcdd';
const origin = 'https://orlina-store.pages.dev';
const destination = '.pages-dist';
const backendConfig = ['--config', 'wrangler.backend.jsonc', '--env='];
const switchBackend = [...backendConfig, '--durable-objects-code-update-mode', 'immediate'];
const [releaseBranch, bootstrapDirectory] = process.argv.slice(2);
const record = { startedAt: new Date().toISOString(), githubRepository: repository, productionBranch: branch };
let recordFile;

function command(file, args, { printed = false, env = process.env } = {}) {
  return execFileSync(file, args, { encoding: 'utf8', stdio: printed ? 'inherit' : ['ignore', 'pipe', 'pipe'], env })?.trim();
}

function wrangler(args, profile, printed) {
  return command(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args, ...(profile ? ['--profile', profile] : [])], {
    printed,
    env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: account },
  });
}

function github(args) {
  return command('gh', ['api', ...args]);
}

function workerStatus() {
  return JSON.parse(wrangler(['deployments', 'status', ...backendConfig, '--json'], process.env.ORLINA_WORKER_PROFILE));
}

function activeVersion(deployment) {
  assert.equal(deployment.versions.length, 1, 'Production Worker must have a single active version');
  assert.equal(deployment.versions[0].percentage, 100, 'Production Worker version must serve all traffic');
  return deployment.versions[0].version_id;
}

function pagesToken() {
  if (process.env.CLOUDFLARE_API_TOKEN) return process.env.CLOUDFLARE_API_TOKEN;
  if (process.env.ORLINA_PAGES_AUTH_FILE) {
    const token = /^oauth_token\s*=\s*"([^"]+)"/m.exec(readFileSync(process.env.ORLINA_PAGES_AUTH_FILE, 'utf8'))?.[1];
    if (token) return token;
  }
  throw new Error('Use the existing Pages Write token or set ORLINA_PAGES_AUTH_FILE to the existing OAuth profile file.');
}

async function pagesApi(suffix = '', method = 'GET') {
  const response = await fetch('https://api.cloudflare.com/client/v4/accounts/' + account + '/pages/projects/' + pagesName + suffix, {
    method,
    headers: { Authorization: 'Bearer ' + pagesToken() },
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json();
  if (!data.success) throw new Error('Cloudflare Pages API ' + method + ' failed (' + response.status + '): ' + data.errors?.map(error => error.code).join(', '));
  return data.result;
}

function save(phase) {
  record.phase = phase;
  writeFileSync(recordFile, JSON.stringify(record, null, 2) + '\n');
}

async function eventually(action, duration = 60000) {
  const deadline = Date.now() + duration;
  for (;;) {
    try {
      return await action();
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await delay(2000);
    }
  }
}

async function servingBuilds() {
  const response = await fetch(origin + RELEASE_STATE_PATH, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (response.status === 404) {
    await response.body?.cancel();
    return { pagesBuildId: null, backendBuildId: null };
  }
  assert.equal(response.status, 200, 'Public release state');
  return response.json();
}

async function previousBuilds(prior) {
  const archivedOrigin = new URL(prior.url);
  assert.match(archivedOrigin.hostname, /^[\da-f]+\.orlina-store\.pages\.dev$/, 'Prior Pages deployment hostname');
  const response = await fetch(new URL(manifestName, archivedOrigin), {
    redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (response.status === 200) {
    const archived = await response.json();
    assert.equal(archived.version, 1, 'Prior release inventory format');
    assert(archived.builds?.length && archived.builds.length <= 3, 'Prior release inventory count');
    assetsFor(archived.builds);
    return archived.builds;
  }
  await response.body?.cancel();
  assert.equal(response.status, 404, 'Prior release inventory response');
  assert(bootstrapDirectory, 'Supply the archived .pages-dist for the first Pages-first deployment.');
  const files = inventory(bootstrapDirectory);
  const ids = Object.keys(files).flatMap(asset => {
    const match = /^\/_next\/static\/([\w-]+)\/_buildManifest\.js$/.exec(asset);
    return match ? [match[1]] : [];
  });
  assert.equal(ids.length, 1, 'Archived Pages build identifier');
  return [{ buildId: ids[0], source: prior.deployment_trigger.metadata.commit_hash, files }];
}

async function deploy() {
  assert(/^[\w./-]+$/.test(releaseBranch ?? '') && releaseBranch !== branch, 'Usage: npm run deploy:pages -- <validated release branch> [archived .pages-dist]');
  assert.equal(command('git', ['status', '--porcelain']), '', 'Production release requires a clean checkout');
  const source = command('git', ['rev-parse', 'HEAD']);
  const manifest = manifestAt(destination);
  const [candidate] = manifest.builds;
  assert.equal(candidate.source, source, 'GitHub and the artifact must reference the same source');
  assert.equal(readFileSync('.open-next/orlina-build-status', 'utf8').trim(), 'clean', 'Production build input was dirty');
  assert.equal(readFileSync('.open-next/assets/BUILD_ID', 'utf8').trim(), candidate.buildId, 'Paired Worker and Pages build identifier');
  assert.deepEqual(inventory('.open-next/assets'), candidate.files, 'Paired Worker and Pages static artifacts');

  const remote = 'repos/' + repository;
  const remoteSha = ref => JSON.parse(github([remote + '/git/ref/' + ref])).object.sha;
  assert.equal(remoteSha('heads/' + releaseBranch), source, 'Release commit must be pushed to its GitHub branch');
  const runs = JSON.parse(command('gh', ['run', 'list', '--repo', repository, '--branch', releaseBranch, '--commit', source,
    '--workflow', 'validate.yml', '--limit', '1', '--json', 'conclusion']));
  assert.equal(runs[0]?.conclusion, 'success', 'GitHub validation must pass for the exact release commit');
  try {
    github(['--method', 'POST', remote + '/git/refs', '-f', 'ref=refs/' + releaseLock, '-f', 'sha=' + source]);
  } catch (error) {
    throw new Error('Could not acquire the GitHub production release lock. Check for an active release and repository permissions.', { cause: error });
  }

  try {
    const oldGit = remoteSha('heads/' + branch);
    command('git', ['merge-base', '--is-ancestor', oldGit, source]);
    command('git', ['push', '--dry-run', 'origin', source + ':refs/heads/' + branch]);
    wrangler(['pages', 'deployment', 'list', '--project-name', pagesName, '--environment', 'production', '--json'], process.env.ORLINA_PAGES_PROFILE);
    const project = await pagesApi();
    assert.equal(project.production_branch, branch, 'Cloudflare Pages production branch');
    assert.equal(project.source?.config?.production_deployments_enabled, false, 'Cloudflare automatic production deployments must be disabled');
    assert.equal(project.deployment_configs?.production?.services?.ORLINA_BACKEND?.service, 'orlina-backend', 'Pages must bind to the existing private backend');
    const priorPages = project.canonical_deployment;
    const priorWorker = workerStatus();
    const priorVersion = activeVersion(priorWorker);
    assert.equal(priorPages.latest_stage.status, 'success', 'Previous Pages deployment state');
    const priorServing = await servingBuilds();
    const oldBuilds = await previousBuilds(priorPages);
    const previousActive = priorServing.backendBuildId
      ? oldBuilds.find(build => build.buildId === priorServing.backendBuildId)
      : oldBuilds.find(build => build.source === oldGit);
    assert(previousActive, 'Public Pages assets must cover the active Worker build');
    const retained = [previousActive, ...oldBuilds.filter(build => build !== previousActive)]
      .filter(build => build.buildId !== candidate.buildId).slice(0, 2);
    const builds = [candidate, ...retained];
    assetsFor(builds);
    Object.assign(record, { source, buildId: candidate.buildId, previousGitCommit: oldGit, previousPages: priorPages.id,
      previousPagesCommit: priorPages.deployment_trigger.metadata.commit_hash, previousPagesUrl: priorPages.url,
      previousWorkerDeployment: priorWorker.id, previousWorkerVersion: priorVersion, retainedBuilds: retained.map(build => build.buildId) });
    mkdirSync('outputs', { recursive: true });
    recordFile = path.join('outputs', 'production-' + candidate.buildId + '.json');
    save('verifying-current-production');
    record.before = await smokeProduction();
    await verifyAssets(priorPages.url, retained, { destination });
    writeFileSync(path.join(destination, manifestName), JSON.stringify({ version: 1, builds }, null, 2));

    let pagesAttempted = false;
    let workerAttempted = false;
    try {
      const fresh = await pagesApi();
      assert.equal(fresh.canonical_deployment.id, priorPages.id, 'Production Pages moved during preparation');
      assert.equal(activeVersion(workerStatus()), priorVersion, 'Production Worker moved during preparation');
      pagesAttempted = true;
      save('uploading-pages-with-both-builds');
      wrangler(['pages', 'deploy', destination, '--project-name', pagesName, '--branch', branch, '--commit-hash', source,
        '--commit-message', 'ORLINA production ' + source.slice(0, 12), '--commit-dirty=false'], process.env.ORLINA_PAGES_PROFILE, true);
      const pages = (await pagesApi()).canonical_deployment;
      record.pagesDeployment = pages.id;
      record.pagesUrl = pages.url;
      assert.equal(pages.deployment_trigger.metadata.commit_hash, source, 'Cloudflare Pages source');
      assert.notEqual(pages.id, priorPages.id, 'New production Pages deployment');
      save('verifying-public-assets-before-worker-cutover');
      record.publicAssetsBeforeCutover = await eventually(async () => {
        const serving = await servingBuilds();
        assert.equal(serving.pagesBuildId, candidate.buildId, 'Public hostname must route to new Pages');
        assert.equal(serving.backendBuildId, priorServing.backendBuildId, 'Previous Worker must still serve the old application');
        return verifyAssets(origin, builds);
      }, 90000);
      record.beforeWorkerCutover = await smokeProduction();
      assert.equal(activeVersion(workerStatus()), priorVersion, 'Production Worker changed during Pages upload');
      assert.equal((await pagesApi()).canonical_deployment.id, pages.id, 'Production Pages changed before Worker cutover');
      assert.equal(remoteSha('heads/' + branch), oldGit, 'GitHub production branch changed before Worker cutover');

      workerAttempted = true;
      save('switching-worker');
      wrangler(['deploy', ...switchBackend, '--message', 'ORLINA production ' + source.slice(0, 12)], process.env.ORLINA_WORKER_PROFILE, true);
      const liveWorker = workerStatus();
      record.workerVersion = activeVersion(liveWorker);
      record.workerDeployment = liveWorker.id;
      assert.notEqual(record.workerVersion, priorVersion, 'New production Worker version');
      await eventually(async () => {
        const serving = await servingBuilds();
        assert.equal(serving.pagesBuildId, candidate.buildId, 'Public Pages build');
        assert.equal(serving.backendBuildId, candidate.buildId, 'Public backend build');
        // A stale administration Durable Object returns 405/404 for these new routes.
        // They reject an anonymous request before querying PostgreSQL.
        for (const route of ['/api/admin/products/list', '/api/admin/orders/catalog']) {
          const response = await fetch(origin + route, { signal: AbortSignal.timeout(5000), redirect: 'manual' });
          await response.body?.cancel();
          assert.equal(response.status, 401, 'Production admin renderer ' + route);
        }
      }, 20000);
      save('smoke-testing-live-release');
      record.after = await smokeProduction(candidate);
      command('git', ['push', 'origin', source + ':refs/heads/' + branch], { printed: true });
      assert.equal(remoteSha('heads/' + branch), source, 'GitHub production branch synchronization');
      save('live-verified');
      console.log('Production record: ' + recordFile);
    } catch (error) {
      record.failure = error.message;
      save('restoring-production');
      if (workerAttempted) {
        // Keep the superset Pages deployment so both builds still have assets during rollback.
        // The Pages version check bypasses shared HTML as soon as the prior Worker is restored.
        if (activeVersion(workerStatus()) !== priorVersion) {
          wrangler(['rollback', priorVersion, ...switchBackend, '--yes', '--message', 'Rollback ORLINA ' + source.slice(0, 12)],
            process.env.ORLINA_WORKER_PROFILE, true);
        }
        assert.equal(activeVersion(workerStatus()), priorVersion, 'Restored production Worker');
        assert.equal((await pagesApi()).canonical_deployment.id, record.pagesDeployment, 'Asset-preserving Pages deployment');
        record.rollback = await eventually(async () => {
          assert.equal((await servingBuilds()).backendBuildId, priorServing.backendBuildId, 'Prior Worker on the public hostname');
          return smokeProduction();
        });
      } else if (pagesAttempted) {
        const live = (await pagesApi()).canonical_deployment;
        if (live.id !== priorPages.id) {
          assert.equal(live.deployment_trigger.metadata.commit_hash, source, 'Pages rollback must target this release');
          await pagesApi('/deployments/' + priorPages.id + '/rollback', 'POST');
        }
        assert.equal((await pagesApi()).canonical_deployment.id, priorPages.id, 'Restored production Pages');
        record.rollback = await eventually(() => smokeProduction());
      }
      save('rolled-back');
      throw error;
    }
  } finally {
    assert.equal(remoteSha(releaseLock), source, 'Release lock ownership');
    github(['--method', 'DELETE', remote + '/git/refs/' + releaseLock]);
  }
}

deploy().catch(error => {
  console.error(error.message);
  if (recordFile) console.error('Production record: ' + recordFile);
  process.exitCode = 1;
});
