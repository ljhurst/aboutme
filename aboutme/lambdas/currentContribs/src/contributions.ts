import type { Octokit } from '@octokit/rest';

import type { RepoContribution } from './types.js';

const EVENTS_PER_PAGE = 100;
// GitHub serves at most 300 events, and issues and pull requests can crowd pushes out of a page
const EVENT_PAGES = [1, 2, 3];
const COMMITS_PER_REPO = 3;
// Deleted, renamed or private repos answer 404 and empty ones 409
const UNAVAILABLE_REPO_STATUSES = [404, 409];

/**
 * The most recently pushed repos, each with the user's latest commits on its default branch.
 */
export const getRecentContributions = async (
    client: Octokit,
    username: string,
    limit: number,
): Promise<RepoContribution[]> => {
    const candidates = await getPushedRepos(client, username);
    const contributions: RepoContribution[] = [];

    // A pushed repo can have none of the user's commits, so keep going until the limit is filled
    while (contributions.length < limit && candidates.length > 0) {
        const batch = candidates.splice(0, limit - contributions.length);
        const results = await Promise.all(
            batch.map((fullName) => getRepoContribution(client, username, fullName)),
        );

        contributions.push(...results.filter((result) => result !== null));
    }

    return contributions.sort((a, b) => b.last_committed_at.localeCompare(a.last_committed_at));
};

const getPushedRepos = async (client: Octokit, username: string): Promise<string[]> => {
    const pages = await Promise.all(
        EVENT_PAGES.map((page) =>
            client.rest.activity.listPublicEventsForUser({
                username,
                per_page: EVENTS_PER_PAGE,
                page,
            }),
        ),
    );

    const pushes = pages
        .flatMap((result) => result.data)
        .filter((event) => event.type === 'PushEvent')
        .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));

    return [...new Set(pushes.map((push) => push.repo.name))];
};

const getRepoContribution = async (
    client: Octokit,
    username: string,
    fullName: string,
): Promise<RepoContribution | null> => {
    const commits = await listUserCommits(client, username, fullName);

    if (commits.length === 0) {
        return null;
    }

    return {
        repo: { name: fullName.split('/')[1], html_url: `https://github.com/${fullName}` },
        last_committed_at: commits[0].commit.committer?.date ?? '',
        commits: commits.map(({ sha, commit, html_url }) => ({
            sha,
            subject: commit.message.split('\n')[0],
            html_url,
        })),
    };
};

const listUserCommits = async (client: Octokit, username: string, fullName: string) => {
    const [owner, repo] = fullName.split('/');

    try {
        const result = await client.rest.repos.listCommits({
            owner,
            repo,
            author: username,
            per_page: COMMITS_PER_REPO,
        });
        return result.data;
    } catch (error) {
        if (isUnavailableRepo(error)) {
            return [];
        }
        throw error;
    }
};

const isUnavailableRepo = (error: unknown): boolean =>
    error instanceof Error &&
    'status' in error &&
    UNAVAILABLE_REPO_STATUSES.includes(Number(error.status));
