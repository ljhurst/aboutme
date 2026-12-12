import { Octokit } from '@octokit/rest';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import createDebug from 'debug';

import { getRecentContributions } from './contributions.js';
import type {
    RepoContribution,
    QueryStringParameters,
    ErrorResponse,
    RateLimitErrorResponse,
    GitHubFailure,
} from './types.js';

const log = createDebug('current-contribs:lambda');

const octokit = new Octokit();

const GITHUB_USERNAME = 'ljhurst';
const DEFAULT_REPOS_LIMIT = 5;

export const handler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    log(`Received event: ${JSON.stringify(event)}`);

    try {
        const reposLimit = getReposLimit(event.queryStringParameters);
        const contributions = await getRecentContributions(octokit, GITHUB_USERNAME, reposLimit);

        return lambdaResponse(200, contributions);
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        log(`Error: ${errorMessage}`);

        const retryAt = getRetryAt(error);
        if (retryAt) {
            return lambdaResponse(429, { error: 'rate_limited', retryAt });
        }

        return lambdaResponse(500, { error: errorMessage });
    }
};

const getReposLimit = (queryStringParameters: QueryStringParameters): number => {
    const limit = parseInt(queryStringParameters?.limit ?? '', 10);
    return isNaN(limit) ? DEFAULT_REPOS_LIMIT : limit;
};

const getRetryAt = (error: unknown): string | null => {
    const { status, response } = (error ?? {}) as GitHubFailure;
    const reset = Number(response?.headers['x-ratelimit-reset']);
    const isRateLimit =
        status === 429 || (status === 403 && response?.headers['x-ratelimit-remaining'] === '0');

    return isRateLimit && reset ? new Date(reset * 1000).toISOString() : null;
};

const lambdaResponse = (
    statusCode: number,
    body: RepoContribution[] | ErrorResponse | RateLimitErrorResponse,
): APIGatewayProxyResult => ({
    statusCode: statusCode,
    headers: {
        'Access-Control-Allow-Origin': '*',
    },
    body: JSON.stringify(body),
    isBase64Encoded: false,
});
