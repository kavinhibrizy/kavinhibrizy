const LOGIN = "kavinhibrizy";
const TOKEN = process.env.GITHUB_TOKEN;
if (!TOKEN) throw new Error("GITHUB_TOKEN is required to fetch live GitHub profile data.");

const now = new Date();
const from = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
const iso = (d) => d.toISOString();

async function graphql(query, variables = {}) {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      authorization: `bearer ${TOKEN}`,
      "content-type": "application/json",
      "user-agent": "kavinhibrizy-profile-cards",
    },
    body: JSON.stringify({ query, variables }),
  });
  const body = await response.json();
  if (!response.ok || body.errors?.length) {
    throw new Error(`GitHub GraphQL error: ${JSON.stringify(body.errors ?? body.message)}`);
  }
  return body.data;
}

const profileQuery = `
  query($login: String!, $from: DateTime!, $to: DateTime!, $cursor: String) {
    user(login: $login) {
      pullRequests { totalCount }
      issues { totalCount }
      contributionsCollection(from: $from, to: $to) {
        totalCommitContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
      }
      repositories(first: 100, after: $cursor, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes {
          stargazerCount
          languages(first: 20, orderBy: {field: SIZE, direction: DESC}) {
            edges { size node { name } }
          }
        }
      }
    }
  }
`;

let cursor = null;
let repos = 0;
let stars = 0;
const languageBytes = {};
let user = null;
let calendar = null;
let commits = 0;
let pullRequests = 0;
let issues = 0;

do {
  const data = await graphql(profileQuery, {
    login: LOGIN,
    from: iso(from),
    to: iso(now),
    cursor,
  });
  user = data.user;
  if (!user) throw new Error(`GitHub user not found: ${LOGIN}`);
  const page = user.repositories;
  repos = page.totalCount;
  for (const repo of page.nodes) {
    stars += repo.stargazerCount;
    for (const edge of repo.languages.edges) {
      languageBytes[edge.node.name] = (languageBytes[edge.node.name] ?? 0) + edge.size;
    }
  }
  cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  calendar = user.contributionsCollection.contributionCalendar;
  commits = user.contributionsCollection.totalCommitContributions;
  pullRequests = user.pullRequests.totalCount;
  issues = user.issues.totalCount;
} while (cursor);

const totalContributions = calendar.totalContributions;
const todayUtc = now.toISOString().slice(0, 10);
const days = calendar.weeks.flatMap((week) => week.contributionDays).filter((day) => day.date <= todayUtc);
let longest = 0;
let run = 0;
for (const day of days) {
  run = day.contributionCount > 0 ? run + 1 : 0;
  longest = Math.max(longest, run);
}
const currentDays = [...days];
if (currentDays.at(-1)?.contributionCount === 0) currentDays.pop();
let current = 0;
for (let i = currentDays.length - 1; i >= 0 && currentDays[i].contributionCount > 0; i--) current++;

const fmt = (n) => Number(n).toLocaleString("en-US");
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
const accent = "#55E6C1";
const text = "#F3F7FA";
const muted = "#A8BAC8";
const panel = "#0B1220";
const border = "#23473F";

function baseSvg(width, height, title, desc) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc">
<title id="title">${esc(title)}</title><desc id="desc">${esc(desc)}</desc>
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0A101D"/><stop offset="1" stop-color="#142337"/></linearGradient><linearGradient id="mint" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#55E6C1"/><stop offset="1" stop-color="#A1FFE8"/></linearGradient></defs>
<rect width="100%" height="100%" rx="18" fill="url(#bg)" stroke="${border}" stroke-width="1.5"/>`;
}

const metrics = [
  ["CONTRIBUTIONS · 12M", totalContributions],
  ["COMMITS · 12M", commits],
  ["PULL REQUESTS", pullRequests],
  ["ISSUES", issues],
  ["STARS EARNED", stars],
  ["PUBLIC REPOSITORIES", repos],
];
let stats = baseSvg(600, 270, "Kavin's GitHub statistics", metrics.map(([k, v]) => `${k}: ${v}`).join("; "));
stats += `<text x="28" y="38" fill="${accent}" font-family="monospace" font-size="14" font-weight="700" letter-spacing="2">03 / GITHUB STATS</text>`;
metrics.forEach(([label, value], i) => {
  const col = i % 3;
  const row = Math.floor(i / 3);
  const x = 28 + col * 190;
  const y = 94 + row * 100;
  stats += `<text x="${x}" y="${y}" fill="${muted}" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing=".8">${label}</text>`;
  stats += `<text x="${x}" y="${y + 42}" fill="${text}" font-family="Arial,Helvetica,sans-serif" font-size="30" font-weight="700">${fmt(value)}</text>`;
  stats += `<rect x="${x}" y="${y + 55}" width="145" height="3" rx="1.5" fill="${accent}" opacity=".45"/>`;
});
stats += `<text x="572" y="252" text-anchor="end" fill="${muted}" font-family="monospace" font-size="10">LIVE PROFILE DATA · ${now.toISOString().slice(0, 10)}</text></svg>`;

const sortedLanguages = Object.entries(languageBytes).sort((a, b) => b[1] - a[1]);
const totalBytes = sortedLanguages.reduce((sum, [, value]) => sum + value, 0);
const topLanguages = sortedLanguages.slice(0, 6);
const others = sortedLanguages.slice(6).reduce((sum, [, value]) => sum + value, 0);
if (others > 0) topLanguages.push(["Other", others]);
const palette = ["#55E6C1", "#2FAE8C", "#287C70", "#367A9C", "#7186B5", "#71808D", "#465362"];
let languageSvg = baseSvg(600, 270, "Kavin's most used languages", topLanguages.map(([name, bytes]) => `${name} ${(bytes / totalBytes * 100).toFixed(1)}%`).join("; "));
languageSvg += `<text x="28" y="38" fill="${accent}" font-family="monospace" font-size="14" font-weight="700" letter-spacing="2">04 / LANGUAGE BREAKDOWN</text>`;
let barX = 28;
const barY = 70;
const barWidth = 544;
for (let i = 0; i < topLanguages.length; i++) {
  const [name, bytes] = topLanguages[i];
  const width = totalBytes ? (bytes / totalBytes) * barWidth : 0;
  languageSvg += `<rect x="${barX}" y="${barY}" width="${Math.max(0, width)}" height="14" rx="3" fill="${palette[i % palette.length]}"/>`;
  barX += width;
}
if (!topLanguages.length) {
  languageSvg += `<text x="28" y="110" fill="${muted}" font-family="Arial,Helvetica,sans-serif" font-size="16">No public language data available yet.</text>`;
}
topLanguages.forEach(([name, bytes], i) => {
  const col = i % 2;
  const row = Math.floor(i / 2);
  const x = 30 + col * 278;
  const y = 123 + row * 43;
  const pct = totalBytes ? (bytes / totalBytes) * 100 : 0;
  languageSvg += `<circle cx="${x + 6}" cy="${y - 5}" r="5" fill="${palette[i % palette.length]}"/>`;
  languageSvg += `<text x="${x + 20}" y="${y}" fill="${text}" font-family="Arial,Helvetica,sans-serif" font-size="14">${esc(name)}</text>`;
  languageSvg += `<text x="${x + 248}" y="${y}" fill="${muted}" text-anchor="end" font-family="monospace" font-size="13">${pct.toFixed(1)}%</text>`;
});
languageSvg += `<text x="572" y="252" text-anchor="end" fill="${muted}" font-family="monospace" font-size="10">BASED ON PUBLIC OWNED REPOSITORIES</text></svg>`;

const streakMetrics = [
  ["TOTAL CONTRIBUTIONS", fmt(totalContributions)],
  ["CURRENT STREAK", `${current} ${current === 1 ? "day" : "days"}`],
  ["LONGEST STREAK", `${longest} ${longest === 1 ? "day" : "days"}`],
];
let streak = baseSvg(1200, 145, "Kavin's contribution activity", streakMetrics.map(([k, v]) => `${k}: ${v}`).join("; "));
streak += `<text x="32" y="34" fill="${accent}" font-family="monospace" font-size="13" font-weight="700" letter-spacing="2">05 / CONTRIBUTION ACTIVITY · LAST 12 MONTHS</text>`;
streakMetrics.forEach(([label, value], i) => {
  const x = 34 + i * 390;
  streak += `<text x="${x}" y="76" fill="${muted}" font-family="Arial,Helvetica,sans-serif" font-size="12" letter-spacing="1">${label}</text>`;
  streak += `<text x="${x}" y="116" fill="${text}" font-family="Arial,Helvetica,sans-serif" font-size="28" font-weight="700">${value}</text>`;
});
streak += `</svg>`;

const { mkdir, writeFile } = await import("node:fs/promises");
const { dirname } = await import("node:path");
const outputs = [
  [".github/profile-assets/stats.svg", stats],
  [".github/profile-assets/languages.svg", languageSvg],
  [".github/profile-assets/streak.svg", streak],
];
for (const [path, svg] of outputs) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, svg, "utf8");
}
console.log(`Updated profile cards: ${fmt(totalContributions)} contributions, ${fmt(commits)} commits, ${fmt(stars)} stars, ${repos} public repositories.`);
