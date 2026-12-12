import type { Octokit } from '@octokit/rest';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { getRecentContributions } from './contributions.js';

interface Commit {
    sha: string;
    message: string;
    date: string;
}

const push = (repo: string, created_at: string) => ({
    type: 'PushEvent',
    repo: { name: `octo/${repo}` },
    created_at,
});

const commit = (date: string, message = 'Change something'): Commit => ({
    sha: `sha-${date}`,
    message,
    date,
});

const fakeClient = (
    events: unknown[],
    commits: Record<string, Commit[]>,
    failures: Record<string, number> = {},
    laterPages: unknown[][] = [],
) => {
    const requested: string[] = [];
    const client = {
        rest: {
            activity: {
                listPublicEventsForUser: async ({ page }: { page: number }) => ({
                    data: [events, ...laterPages][page - 1] ?? [],
                }),
            },
            repos: {
                listCommits: async ({ repo }: { repo: string }) => {
                    requested.push(repo);
                    if (repo in failures) {
                        throw Object.assign(new Error('failed'), { status: failures[repo] });
                    }
                    return {
                        data: (commits[repo] ?? []).map(({ sha, message, date }) => ({
                            sha,
                            html_url: `https://github.com/octo/${repo}/commit/${sha}`,
                            commit: { message, committer: { date } },
                        })),
                    };
                },
            },
        },
    };
    return { client: client as unknown as Octokit, requested };
};

describe('getRecentContributions', () => {
    it('returns each pushed repo once, newest commit first', async () => {
        const { client, requested } = fakeClient(
            [
                push('old', '2026-01-01'),
                { type: 'WatchEvent', repo: { name: 'octo/starred' }, created_at: '2026-01-04' },
                push('new', '2026-01-03'),
                push('new', '2026-01-02'),
            ],
            { old: [commit('2026-01-01')], new: [commit('2026-01-03')] },
        );

        const result = await getRecentContributions(client, 'octo', 5);

        assert.deepEqual(
            result.map((contribution) => contribution.repo),
            [
                { name: 'new', html_url: 'https://github.com/octo/new' },
                { name: 'old', html_url: 'https://github.com/octo/old' },
            ],
        );
        assert.deepEqual(requested, ['new', 'old']);
    });

    it('finds a repo pushed only on the third page of events', async () => {
        const { client } = fakeClient(
            [push('a', '2026-01-03')],
            { a: [commit('2026-01-03')], c: [commit('2026-01-01')] },
            {},
            [[], [push('c', '2026-01-01')]],
        );

        const result = await getRecentContributions(client, 'octo', 5);

        assert.deepEqual(
            result.map((contribution) => contribution.repo.name),
            ['a', 'c'],
        );
    });

    it('keeps only the subject line of each message', async () => {
        const { client } = fakeClient([push('a', '2026-01-01')], {
            a: [commit('2026-01-01', 'Add a thing\n\nA long body\n\nCo-Authored-By: someone')],
        });

        const [result] = await getRecentContributions(client, 'octo', 5);

        assert.equal(result.commits[0].subject, 'Add a thing');
        assert.equal(result.last_committed_at, '2026-01-01');
    });

    it('stops at the limit without fetching further repos', async () => {
        const { client, requested } = fakeClient(
            [push('a', '2026-01-03'), push('b', '2026-01-02'), push('c', '2026-01-01')],
            { a: [commit('2026-01-03')], b: [commit('2026-01-02')], c: [commit('2026-01-01')] },
        );

        const result = await getRecentContributions(client, 'octo', 2);

        assert.equal(result.length, 2);
        assert.deepEqual(requested, ['a', 'b']);
    });

    it('fills the limit past a repo with none of the commits', async () => {
        const { client, requested } = fakeClient(
            [push('a', '2026-01-03'), push('empty', '2026-01-02'), push('c', '2026-01-01')],
            { a: [commit('2026-01-03')], c: [commit('2026-01-01')] },
        );

        const result = await getRecentContributions(client, 'octo', 2);

        assert.deepEqual(
            result.map((contribution) => contribution.repo.name),
            ['a', 'c'],
        );
        assert.deepEqual(requested, ['a', 'empty', 'c']);
    });

    for (const status of [404, 409]) {
        it(`skips a repo that answers ${status}`, async () => {
            const { client } = fakeClient(
                [push('gone', '2026-01-02'), push('a', '2026-01-01')],
                { a: [commit('2026-01-01')] },
                { gone: status },
            );

            const result = await getRecentContributions(client, 'octo', 5);

            assert.deepEqual(
                result.map((contribution) => contribution.repo.name),
                ['a'],
            );
        });
    }

    it('fails on any other error', async () => {
        const { client } = fakeClient([push('a', '2026-01-01')], {}, { a: 403 });

        await assert.rejects(getRecentContributions(client, 'octo', 5), { status: 403 });
    });
});
