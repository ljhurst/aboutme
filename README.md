# aboutme

A repository for my personal website

[![Frontend](https://github.com/ljhurst/aboutme/workflows/Frontend/badge.svg)](https://github.com/ljhurst/aboutme/actions/workflows/frontend.yml)
[![Backend](https://github.com/ljhurst/aboutme/workflows/Backend/badge.svg)](https://github.com/ljhurst/aboutme/actions/workflows/backend.yml)

## Where

My website is available at <https://aboutme.bylukehurst.com>

## Tour

```tree
.
├── aboutme
│   ├── lambdas    # <-- Backend Lambda source code
│   ├── public     # <-- Static site source code
│   └── terraform  # <-- Full stack infrastructure
└── README.md
```

## Tech Stack

- Static site hosted on [AWS S3](https://aws.amazon.com/s3/)
- TypeScript [Lambda](https://aws.amazon.com/lambda/) functions behind an [API Gateway](https://aws.amazon.com/api-gateway/)

## Deployment

Deployments run through [stych](https://github.com/ljhurst/stych)'s shared workflows:

- **Pull Requests**: `Check` runs the pre-commit hooks and unit tests; `Deploy` posts the Terraform plan and a site preview
- **Push to main**: `Deploy` applies Terraform (including the Lambda code) and syncs the site to S3

For manual deployments (useful for local testing), see the sections below.

### Authentication

We use [AWS IAM Identity Center](https://aws.amazon.com/iam/identity-center/) to
avoid long lived credentials.

There's a one time setup to configure an SSO session

```bash
aws configure sso
```

- Start URL: <https://d-90667971b8.awsapps.com/start>
- Region: `us-east-1`
- Profile: `aboutme-deploy`

Then you can log in whenever you need fresh creds

```
aws sso login --profile aboutme-deploy
```

And then export the profile for use with Terraform and AWS CLI

```bash
export AWS_PROFILE=aboutme-deploy
```

### Infrastructure

Infrastructure is managed by [Terraform](https://www.terraform.io/).

Go to `aboutme/terraform` and initialize Terraform

```bash
terraform init
```

Review the planned changes

```bash
terraform plan
```

Apply the changes

```bash
terraform apply
```

When making changes to the infrastructure be sure to format and validate

```bash
terraform fmt
terraform validate
```

### Frontend

**Automatic**: Pushes to `main` build and sync the site to S3.

**Manual**: Upload static assets to the S3 bucket at `s3://lj-aboutme/`.

Go to `aboutme/public` and build the static assets

```bash
npm run build
```

Deploy the static assets

```bash
aws --profile aboutme s3 sync dist/ s3://lj-aboutme/ --delete
```

### Backend

#### Lambda

**Automatic**: Pushes to `main` build the zips and Terraform updates the functions.

**Manual**: Build the zips, then apply Terraform from `aboutme/terraform`.

```bash
aboutme/scripts/build_lambdas.sh
```

If you need to update environment variables, modify them in `aboutme/terraform/terraform.tfvars`
and re-apply the Terraform configuration.

The Spotify client secret and refresh token, the Garmin login and the GitHub token are not environment variables:
the Lambdas read them from SSM SecureStrings under `/aboutme/` at runtime, and Terraform never sees them.
Store or rotate them with `aboutme/scripts/set-secrets.sh` (it prompts for each value without echoing it).

#### API Gateway

A `lj-aboutme` API Gateway exists to allow the browser to call the Lambda functions. There is a resource for each integration.

The API Gateway uses the [Lambda proxy integration](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-create-api-as-simple-proxy-for-lambda.html)
to allow the Lambda function to access request information like query parameters in the event delivered to the Lambda.
This means the Lambda response must be formatted in a specific way to pass through the API Gateway response.
See [here](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-create-api-as-simple-proxy-for-lambda.html#api-gateway-proxy-integration-lambda-function-nodejs)
for a JavaScript example. In general the response looks like this.

```json
{
    "statusCode": 200,
    "headers": {
        "Access-Control-Allow-Origin": "*"
    },
    "body": "{}",
    "isBase64Encoded": false
}
```

The API Gateway allows CORS so that the endpoints can be invoked directly from the browser.
CORS in enabled in Terraform

## Integrations

The data the site surfaces is powered by various API's

### Spotify

The song data is pulled from [Spotify's Top Tracks API](https://developer.spotify.com/documentation/web-api/reference/personalization/get-users-top-artists-and-tracks/).
This API allows a user to pull their "top" tracks or artists over the short and long term. "Top" is measured by a user's affinity and is calculated using several data points.

This integrations requires authorization so an app exists in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
The standard `client_id` and `client_secret` are found here.

The next steps are to prime the OAuth flow to get an `access_token`.
`access_token`'s are generated via an OAuth round trip.

We need a secure redirect URL so first we'll generate a cert for HTTPS.
We only need to fill out the `Common Name` field with 127.0.0.1 when prompted.

```bash
openssl req -x509 -newkey rsa:4096 -keyout key.pem -out cert.pem -days 365 -nodes
```

Then run the provided server

```bash
DEBUG=top-tracks:auth node auth-server.js
```

Then open a browser and visit <https://localhost:8888>.

There you will see a link to authorize with Spotify.
After clicking the link, the `access_token` and associated `refresh_token` will be printed to the terminal so they can be saved in `.env` for local runs.
Store the `refresh_token` and the `client_secret` for the deployed Lambda with `aboutme/scripts/set-secrets.sh`.

### GitHub

The contribution data is pulled from [GitHub's Public User Events API](https://docs.github.com/en/rest/activity/events?apiVersion=2022-11-28#list-public-events-for-a-user).
Its push events pick the most recently pushed repos, and
[GitHub's List Commits API](https://docs.github.com/en/rest/commits/commits?apiVersion=2022-11-28#list-commits)
provides the latest commits on each repo's default branch.

Both are called with a [fine-grained personal access token](https://github.com/settings/personal-access-tokens)
limited to read-only access to public repositories, which raises the rate limit from 60 to 5,000 requests an hour.
Store it with `aboutme/scripts/set-secrets.sh`.

### Garmin Connect

The run data is pull from [Garmin Connect](https://connect.garmin.com/modern/)
with the help of the [garmin-connect](https://github.com/Pythe1337N/garmin-connect) library.
