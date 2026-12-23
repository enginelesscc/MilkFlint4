import { tr } from '@/lib/i18n';
import { loginBurrowAccount, type BurrowLoginResponse } from './api';

interface ProtonProofs {
  clientEphemeral: string;
  clientProof: string;
  expectedServerProof: Uint8Array;
}

interface ProtonSrpLibrary {
  prepareLogin(options: {
    version: number;
    username: string;
    password: string;
    saltBase64: string;
    modulusBase64: string;
    serverEphemeralBase64: string;
  }): Promise<ProtonProofs>;
  verifyServerProof(expected: Uint8Array, actualBase64: string): boolean;
}

declare global {
  interface Window {
    ProtonSRP?: ProtonSrpLibrary;
  }
}

let cryptoLoad: Promise<ProtonSrpLibrary> | undefined;

function loadScript(path: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL(`${import.meta.env.BASE_URL}${path}`, window.location.origin).href;
    script.onload = () => {
      resolve();
    };
    script.onerror = () => {
      reject(new Error(tr('Could not load Proton SRP support.')));
    };
    document.head.append(script);
  });
}

async function loadCrypto(): Promise<ProtonSrpLibrary> {
  if (window.ProtonSRP !== undefined) return window.ProtonSRP;
  cryptoLoad ??= (async () => {
    await loadScript('vendor/proton-srp/bcrypt.js');
    await loadScript('vendor/proton-srp/srp.js');
    if (window.ProtonSRP === undefined) throw new Error(tr('Proton SRP support did not initialize.'));
    return window.ProtonSRP;
  })().catch((err: unknown) => {
    cryptoLoad = undefined;
    throw err;
  });
  return cryptoLoad;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function fail(response: BurrowLoginResponse): never {
  const error = response.error;
  if (typeof error === 'string') throw new Error(error);
  if (typeof error === 'object' && typeof error['message'] === 'string') {
    throw new Error(error['message']);
  }
  throw new Error(tr('Proton did not complete sign-in. Check the credentials and try again.'));
}

function verifyServer(response: BurrowLoginResponse, srp: ProtonSrpLibrary, proofs: ProtonProofs): void {
  const data = response.next?.data ?? response.data;
  const serverProof = text(data?.['server_proof']);
  if (serverProof !== '' && !srp.verifyServerProof(proofs.expectedServerProof, serverProof)) {
    throw new Error(tr('The Proton server proof did not verify; sign-in was stopped.'));
  }
}

/** Proton password SRP stays in this browser; only its proof reaches Burrow. */
export async function beginProtonLogin(account: string, username: string, password: string): Promise<void> {
  const srp = await loadCrypto();
  const info = await loginBurrowAccount(account, { step: 'info', username: username.trim() });
  if (info.ok !== false || info.next?.step !== 'proof' || info.next.data === undefined) fail(info);

  const data = info.next.data;
  const modulus = text(data['modulus']);
  const serverEphemeral = text(data['server_ephemeral']);
  const salt = text(data['salt']);
  const session = text(data['srp_session']);
  if (modulus === '' || serverEphemeral === '' || session === '') {
    throw new Error(tr('Proton returned incomplete SRP parameters.'));
  }

  const proofs = await srp.prepareLogin({
    version: typeof data['version'] === 'number' ? data['version'] : 4,
    username: username.trim(),
    password,
    saltBase64: salt,
    modulusBase64: modulus,
    serverEphemeralBase64: serverEphemeral,
  });
  const result = await loginBurrowAccount(account, {
    step: 'proof',
    username: username.trim(),
    srp_session: session,
    client_ephemeral: proofs.clientEphemeral,
    client_proof: proofs.clientProof,
  });
  if (result.next?.step === 'totp') {
    verifyServer(result, srp, proofs);
    return;
  }
  if (result.ok !== true) fail(result);
  verifyServer(result, srp, proofs);
}

export async function finishProtonSecondFactor(account: string, code: string): Promise<void> {
  const value = code.trim();
  if (!/^\d{6,8}$/.test(value)) throw new Error(tr('Enter the 6 to 8 digit Proton verification code.'));
  const result = await loginBurrowAccount(account, { step: 'totp', code: value });
  if (result.ok !== true) fail(result);
}
