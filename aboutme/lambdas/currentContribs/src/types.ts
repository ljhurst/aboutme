import type { APIGatewayProxyEvent } from 'aws-lambda';

type RepoContribution = {
    repo: {
        name: string;
        html_url: string;
    };
    last_committed_at: string;
    commits: Array<{
        sha: string;
        subject: string;
        html_url: string;
    }>;
};

type QueryStringParameters = APIGatewayProxyEvent['queryStringParameters'];

type ErrorResponse = {
    error: string;
};

type RateLimitErrorResponse = ErrorResponse & {
    error: 'rate_limited';
    retryAt: string;
};

type GitHubFailure = {
    status?: number;
    response?: { headers: Record<string, string | undefined> };
};

export type {
    RepoContribution,
    QueryStringParameters,
    ErrorResponse,
    RateLimitErrorResponse,
    GitHubFailure,
};
