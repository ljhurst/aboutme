import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';

import type { APIGatewayProxyEvent } from 'aws-lambda';

import { handler } from './index.js';

const event = { queryStringParameters: null } as APIGatewayProxyEvent;

const answerWith = (status: number, headers: Record<string, string>) => {
    mock.method(globalThis, 'fetch', async () =>
        Response.json({ message: 'GitHub said no' }, { status, headers }),
    );
};

afterEach(() => mock.restoreAll());

test('reports when an exhausted rate limit resets', async () => {
    answerWith(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1797071525' });

    const result = await handler(event);

    assert.equal(result.statusCode, 429);
    assert.deepEqual(JSON.parse(result.body), {
        error: 'rate_limited',
        retryAt: new Date(1797071525 * 1000).toISOString(),
    });
});

test('keeps a refusal with calls remaining as a server error', async () => {
    answerWith(403, { 'x-ratelimit-remaining': '12', 'x-ratelimit-reset': '1797071525' });

    const result = await handler(event);

    assert.equal(result.statusCode, 500);
});
