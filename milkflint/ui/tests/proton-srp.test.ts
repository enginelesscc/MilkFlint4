import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import { test } from 'node:test';

const here = new URL('../public/vendor/proton-srp/', import.meta.url);
const require = createRequire(import.meta.url);
const context = {
  Buffer,
  Uint8Array,
  ArrayBuffer,
  TextEncoder,
  TextDecoder,
  console,
  setTimeout,
  clearTimeout,
};

function loadCommonJs(source: string, localRequire: (name: string) => unknown): Record<string, unknown> {
  const module = { exports: {} as Record<string, unknown> };
  runInNewContext(source, { ...context, module, exports: module.exports, require: localRequire });
  return module.exports;
}

const bcrypt = loadCommonJs(readFileSync(new URL('bcrypt.js', here), 'utf8'), require);
const SRP = loadCommonJs(readFileSync(new URL('srp.js', here), 'utf8'), (name) => {
  if (name === './vendor/bcrypt.js') return bcrypt;
  if (name === 'crypto') return { webcrypto };
  throw new Error(`Unexpected Proton SRP dependency: ${name}`);
}) as {
  prepareLogin(options: Record<string, unknown>): Promise<{
    clientEphemeral: string;
    clientProof: string;
    expectedServerProof: Uint8Array;
  }>;
  hashPassword(options: {
    version: number;
    username: string;
    password: string;
    salt: Uint8Array;
    modulus: Uint8Array;
  }): Promise<Uint8Array>;
  generateProofs(options: {
    modulus: Uint8Array;
    serverEphemeral: Uint8Array;
    hashedPassword: Uint8Array;
    bitLength: number;
    clientSecret: bigint;
  }): Promise<{ clientEphemeral: Uint8Array; clientProof: Uint8Array; expectedServerProof: Uint8Array }>;
  verifyServerProof(expected: Uint8Array, actual: string): boolean;
};
const vectors = JSON.parse(readFileSync(new URL('../tests/fixtures/proton-srp-vectors.json', import.meta.url), 'utf8')) as {
  authVersion: number;
  username: string;
  password: string;
  saltB64: string;
  modulusB64: string;
  hashedPasswordB64: string;
  modulusClearSigned: string;
  serverEphemeralB64: string;
  serverProofB64: string;
  clientEphemeralB64: string;
  clientProofB64: string;
};

test('Proton SRP helper creates a complete proof in one call', async () => {
  const prepared = await SRP.prepareLogin({
    version: vectors.authVersion,
    username: vectors.username,
    password: vectors.password,
    saltBase64: vectors.saltB64,
    modulusBase64: vectors.modulusClearSigned,
    serverEphemeralBase64: vectors.serverEphemeralB64,
  });

  assert.equal(Buffer.from(prepared.clientEphemeral, 'base64').length, 256);
  assert.equal(Buffer.from(prepared.clientProof, 'base64').length, 256);
  assert.equal(prepared.expectedServerProof.length, 256);
});

test('Proton SRP password and proof calculations match the reference vectors', async () => {
  const salt = Buffer.from(vectors.saltB64, 'base64');
  const modulus = Buffer.from(vectors.modulusB64, 'base64');
  const hashedPassword = await SRP.hashPassword({
    version: vectors.authVersion,
    username: vectors.username,
    password: vectors.password,
    salt,
    modulus,
  });
  assert.equal(Buffer.from(hashedPassword).toString('base64'), vectors.hashedPasswordB64);

  const bytes = Uint8Array.from({ length: 256 }, (_, i) => (i + 1) & 0xff);
  let clientSecret = 0n;
  for (const byte of bytes) clientSecret = (clientSecret << 8n) | BigInt(byte);
  const proofs = await SRP.generateProofs({
    modulus,
    serverEphemeral: Buffer.from(vectors.serverEphemeralB64, 'base64'),
    hashedPassword,
    bitLength: 2048,
    clientSecret,
  });
  assert.equal(Buffer.from(proofs.clientEphemeral).toString('base64'), vectors.clientEphemeralB64);
  assert.equal(Buffer.from(proofs.clientProof).toString('base64'), vectors.clientProofB64);
  assert.equal(Buffer.from(proofs.expectedServerProof).toString('base64'), vectors.serverProofB64);
  assert.equal(SRP.verifyServerProof(proofs.expectedServerProof, vectors.serverProofB64), true);
  assert.equal(SRP.verifyServerProof(proofs.expectedServerProof, `${vectors.serverProofB64.slice(0, -4)}AAAA`), false);
});

test('the Proton SRP helper refuses an unsupported authentication version', async () => {
  await assert.rejects(() =>
    SRP.hashPassword({
      version: 99,
      username: vectors.username,
      password: vectors.password,
      salt: Buffer.from(vectors.saltB64, 'base64'),
      modulus: Buffer.from(vectors.modulusB64, 'base64'),
    }),
  );
});
