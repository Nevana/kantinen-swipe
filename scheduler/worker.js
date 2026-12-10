// Cloudflare Worker: stößt per Cron den Workflow „Speiseplan aktualisieren“ auf GitHub an.
// Ersetzt den unzuverlässigen GitHub-Zeitplan. Der Worker hat keine URL und reagiert nur auf den Cron.
// Benötigt das Secret GITHUB_TOKEN (fine-grained PAT, nur dieses Repo, Berechtigung „Actions: Read and write“).

export async function dispatch(env, fetchFn = fetch) {
  const { GITHUB_TOKEN: token, GITHUB_REPO: repo, WORKFLOW_FILE: workflow, BRANCH: ref } = env;
  if (!token) throw new Error('Secret GITHUB_TOKEN fehlt (npx wrangler secret put GITHUB_TOKEN)');
  if (!repo || !workflow || !ref) throw new Error('GITHUB_REPO, WORKFLOW_FILE oder BRANCH fehlt in wrangler.toml');

  const url = `https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`;
  const res = await fetchFn(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'kantinen-swipe-scheduler',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ref }),
  });
  if (res.status !== 204) {
    const text = (await res.text()).replaceAll(token, '***').slice(0, 300);
    throw new Error(`GitHub antwortete ${res.status}: ${text}`);
  }
}

export default {
  async scheduled(_event, env) {
    await dispatch(env);
  },
};
