import { createServer } from 'node:http';
import { EMAIL, goodClaims, newTeam, signToken } from '../test/access-token';
import { ISSUER_ORIGIN, ISSUER_PORT } from './admin-e2e';

/**
 * A stand-in Cloudflare Access team for `pnpm e2e:admin` (RELAY step 94a5), started by
 * playwright.admin.config.ts as a web server. Its RS256 key pair is made at start and never
 * leaves the process:
 * - `GET /cdn-cgi/access/certs`: the public key as Cloudflare serves it, which the panel fetches
 *   (`LABLO_ACCESS_TEAM` is this origin; a loopback origin passes off Vercel only);
 * - `GET /__token[?email=…]`: an application token as Access would send it for Omar (or for
 *   another address), which the specs put in every request's `Cf-Access-Jwt-Assertion` header.
 * It listens on 127.0.0.1 only.
 */

const team = await newTeam('e2e-kid-1');

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', ISSUER_ORIGIN);
  if (request.method === 'GET' && url.pathname === '/cdn-cgi/access/certs') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ keys: [team.jwk] }));
    return;
  }
  if (request.method === 'GET' && url.pathname === '/__token') {
    const email = url.searchParams.get('email') ?? EMAIL;
    void signToken(team, goodClaims(Date.now(), { iss: ISSUER_ORIGIN, email })).then((token) => {
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end(token);
    });
    return;
  }
  response.writeHead(404);
  response.end();
});

server.listen(ISSUER_PORT, '127.0.0.1', () => console.log(`The stand-in Access team is at ${ISSUER_ORIGIN}`));
