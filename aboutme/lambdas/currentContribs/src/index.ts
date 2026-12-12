import { Octokit } from '@octokit/rest';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import createDebug from 'debug';

import { getRecentContributions } from './contributions.js';
import { getParameters, parameterNameFromEnv } from './ssm.js';
import type { RepoContribution, QueryStringParameters, ErrorResponse } from './types.js';

const log = createDebug('current-contribs:lambda');

const GITHUB_USERNAME = 'ljhurst';
// Every repo costs a GitHub call and the endpoint is public
const MAX_REPOS_LIMIT = 5;

let octokit: Octokit | undefined;

export const handler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    log(`Received event: ${JSON.stringify(event)}`);

    try {
        const reposLimit = getReposLimit(event.queryStringParameters);
        const contributions = await getRecentContributions(
            await getClient(),
            GITHUB_USERNAME,
            reposLimit,
        );

        return lambdaResponse(200, contributions);
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        log(`Error: ${errorMessage}`);
        return lambdaResponse(500, { error: errorMessage });
    }
};

const getClient = async (): Promise<Octokit> => {
    if (!octokit) {
        const tokenParam = parameterNameFromEnv('GITHUB_TOKEN_SSM_PARAM');
        const parameters = await getParameters([tokenParam]);

        octokit = new Octokit({ auth: parameters.get(tokenParam) });
    }

    return octokit;
};

const getReposLimit = (queryStringParameters: QueryStringParameters): number => {
    const limit = parseInt(queryStringParameters?.limit ?? '', 10);
    return isNaN(limit) ? MAX_REPOS_LIMIT : Math.min(Math.max(limit, 1), MAX_REPOS_LIMIT);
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
