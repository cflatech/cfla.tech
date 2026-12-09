import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createAccessTokenVerifier } from './access.ts';

const issuer = 'http://127.0.0.1/development';
const audience = 'cfla-development';

export async function createDevAccess() {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const keys = createLocalJWKSet({ keys: [await exportJWK(publicKey)] });
  const verify = createAccessTokenVerifier(issuer, audience, keys);
  let assertion: Promise<string>;
  let renewAt = 0;

  function getAssertion() {
    const now = Date.now();
    if (now >= renewAt) {
      renewAt = now + 30 * 60_000;
      assertion = new SignJWT({ type: 'app' })
        .setProtectedHeader({ alg: 'RS256' })
        .setIssuer(issuer)
        .setAudience(audience)
        .setSubject('local-development')
        .setExpirationTime('1h')
        .sign(privateKey);
    }
    return assertion;
  }

  return { verify, getAssertion };
}
