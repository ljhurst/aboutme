import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';

import { SSMClient } from '@aws-sdk/client-ssm';
import type { APIGatewayProxyEvent } from 'aws-lambda';

import { handler } from './index.js';

process.env.GITHUB_TOKEN_SSM_PARAM = '/test/token';

const push = (name: string) => ({
    type: 'PushEvent',
    created_at: '2026-01-01T00:00:00Z',
    repo: { name },
});
const commit = {
    sha: 'abc',
    html_url: 'https://github.com/x',
    commit: { message: 'Change', committer: { date: '2026-01-01T00:00:00Z' } },
};

afterEach(() => mock.restoreAll());

test('calls GitHub with the stored token and returns at most 5 repos', async () => {
    mock.method(SSMClient.prototype, 'send', async () => ({
        Parameters: [{ Name: '/test/token', Value: 'secret-token' }],
    }));
    const events = Array.from({ length: 9 }, (_, i) => push(`ljhurst/repo${i}`));
    const fetch = mock.method(globalThis, 'fetch', async (url: string) =>
        Response.json(url.includes('/events/') ? events : [commit]),
    );

    const result = await handler({
        queryStringParameters: { limit: '100' },
    } as unknown as APIGatewayProxyEvent);

    assert.equal(JSON.parse(result.body).length, 5);
    assert.equal(fetch.mock.callCount(), 6);
    for (const call of fetch.mock.calls) {
        const [, init] = call.arguments as unknown as [string, RequestInit];
        assert.equal((init.headers as Record<string, string>).authorization, 'token secret-token');
    }
});
