// Starts the Morning Brief workflow on time. GitHub's own `schedule` trigger ran 6-21h late
// for this repo in December 2026; Cloudflare cron triggers fire within seconds.
// The workflow skips itself if today's edition is already published (skip_if_published).

function madridHour(date) {
	const hour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hour12: false }).format(date);
	return Number(hour);
}

async function dispatch(env) {
	const url = `https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/${env.WORKFLOW_FILE}/dispatches`;
	const body = JSON.stringify({ ref: 'main', inputs: { skip_if_published: 'true' } });
	for (let attempt = 1; attempt <= 3; attempt++) {
		const res = await fetch(url, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${env.GITHUB_TOKEN}`,
				Accept: 'application/vnd.github+json',
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'psi-morning-cron',
				'Content-Type': 'application/json',
			},
			body,
		});
		if (res.status === 204) {
			console.log(`Morning Brief dispatched (attempt ${attempt})`);
			return;
		}
		const text = await res.text();
		console.error(`Dispatch attempt ${attempt} failed: ${res.status} ${text}`);
		if (res.status < 500 && res.status !== 429) break;
		await new Promise((r) => setTimeout(r, 5000 * attempt));
	}
	throw new Error('Morning Brief dispatch failed');
}

// Crons run Mon-Fri at 08:00 and 09:00 UTC (10:00 Madrid in summer / winter); only the one that is 10:00 in Madrid dispatches.
export default {
	async scheduled(controller, env, ctx) {
		const when = new Date(controller.scheduledTime);
		const hour = madridHour(when);
		if (hour !== Number(env.TARGET_HOUR_MADRID)) {
			console.log(`Cron ${controller.cron}: ${hour}:00 in Madrid, not the target hour; skipping`);
			return;
		}
		if (!env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN secret is not set');
		await dispatch(env);
	},
};
