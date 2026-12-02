import {createPublicHandler} from '../../lib/public-api.mjs';

// EdgeOne provides the request, secret environment variables and client IP.
// The page and API require no ChatGPT or other account login.
export const onRequest=createPublicHandler();
