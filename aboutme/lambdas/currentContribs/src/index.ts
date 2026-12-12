import { Octokit } from '@octokit/rest';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import createDebug from 'debug';

import { getRecentContributions } from './contributions.js';
import type { RepoContribution, QueryStringParameters, ErrorResponse } from './types.js';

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
        return lambdaResponse(500, { error: errorMessage });
    }
};

const getReposLimit = (queryStringParameters: QueryStringParameters): number => {
    const limit = parseInt(queryStringParameters?.limit ?? '', 10);
    return isNaN(limit) ? DEFAULT_REPOS_LIMIT : limit;
};

const lambdaResponse = (
    statusCode: number,
    body: RepoContribution[] | ErrorResponse,
): APIGatewayProxyResult => ({
    statusCode: statusCode,
    headers: {
        'Access-Control-Allow-Origin': '*',
    },
    body: JSON.stringify(body),
    isBase64Encoded: false,
});
