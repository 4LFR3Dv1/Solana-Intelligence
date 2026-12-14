<script setup>
import { getWallets } from '@wallet-standard/app';
import Funds from './Funds.vue';
import { ref, shallowRef, onUnmounted } from 'vue';
import bs58 from 'bs58';
import { me, pending, submit, task, info, error } from '../presence.js';

const guest = ref(null);
const connecting = ref('');
const review = shallowRef(null);
const phantomHelp = ref(false);
let abortRequest;
let disposed = false;
onUnmounted(() => {
  disposed = true;
  abortRequest?.();
});
const registry = getWallets();
const list = shallowRef([]);
function find() {
  const legacy = window.phantom?.solana ?? window.solana;
  list.value = registry
    .get()
    .filter(
      (w) =>
        w.features['standard:connect'] &&
        w.chains.some((c) => c.startsWith('solana:')) &&
        (!me.value || w.features['solana:signMessage']),
    );
  const phantom = window.phantom?.solana;
  if (
    phantom?.isPhantom &&
    typeof phantom.connect === 'function' &&
    (!me.value || typeof phantom.signMessage === 'function')
  ) {
    list.value = [{ name: 'Phantom', injected: phantom }, ...list.value.filter((w) => w.name !== 'Phantom')];
  } else if (
    legacy?.connect &&
    (legacy.isPhantom ? !list.value.some((w) => w.name === 'Phantom') : !list.value.length)
  )
    list.value.push({ name: legacy.isPhantom ? 'Phantom' : 'Browser wallet', injected: legacy });
  if (window.solflare && !list.value.some((w) => w.name === 'Solflare'))
    list.value.push({ name: 'Solflare', injected: window.solflare });
}
const off = [registry.on('register', find), registry.on('unregister', find)];
onUnmounted(() => off.forEach((fn) => fn()));
find();

async function walletRequest(name, stage, request) {
  let timer;
  try {
    return await Promise.race([
      request(),
      new Promise((_, reject) => {
        abortRequest = () => reject(Error('Closed'));
        timer = setTimeout(
          () =>
            reject(
              Error(`${name} did not respond. Check the extension for a pending request before retrying.`),
            ),
          45000,
        );
      }),
    ]);
  } catch (e) {
    if (disposed) return;
    const code = Number(e?.code);
    if (code === 4001) throw Error(`${stage} declined in ${name}.`);
    if (code === -32002) throw Error(`Open ${name} to review the pending request.`);
    if (name === 'Phantom' && (code === -32603 || /^unexpected error\.?$/i.test(e?.message ?? ''))) {
      phantomHelp.value = true;
      throw Error(
        `Phantom · ${stage} failed${code === -32603 ? ' (-32603)' : ''}. The extension returned an internal error.`,
      );
    }
    throw Error(e?.message || `${name} · ${stage} failed. Check the extension and try again.`);
  } finally {
    abortRequest = undefined;
    clearTimeout(timer);
  }
}

async function connect(w) {
  if (pending.value) return;
  phantomHelp.value = false;
  connecting.value = w.name;
  const owner = me.value?.handle;
  await task(async () => {
    const result = await walletRequest(w.name, 'Connection', () =>
      w.injected ? w.injected.connect() : w.features['standard:connect'].connect(),
    );
    if (disposed || owner !== me.value?.handle) return;
    const account = w.injected
      ? { address: (result?.publicKey ?? w.injected.publicKey)?.toString() }
      : result?.accounts?.find((a) => a.chains.some((c) => c.startsWith('solana:')));
    if (!account?.address) throw Error('Select a Solana account in your wallet');
    const address = account.address;
    if (!me.value) {
      guest.value = address;
      return;
    }
    const { message } = await submit('challenge', { address });
    if (disposed || owner !== me.value?.handle) return;
    review.value = { w, account, address, message, owner, created: Date.now() };
  });
  connecting.value = '';
}

function clearReview() {
  review.value = null;
  phantomHelp.value = false;
  error.value = '';
}

function verifyAddress() {
  task(async () => {
    phantomHelp.value = false;
    const { w, account, address, message, owner, created } = review.value;
    const current = () =>
      owner === me.value?.handle &&
      !me.value.wallet &&
      (w.injected
        ? w.injected.isConnected !== false &&
          (!w.injected.publicKey || w.injected.publicKey.toString() === address)
        : w.accounts.some((a) => a.address === address));
    if (!current() || Date.now() - created > 270000) {
      clearReview();
      throw Error('Wallet changed or verification expired. Connect again.');
    }
    const bytes = new TextEncoder().encode(message);
    const result = await walletRequest(w.name, 'Signature', () =>
      w.injected
        ? w.injected.signMessage(bytes, 'utf8')
        : w.features['solana:signMessage'].signMessage({ account, message: bytes }),
    );
    if (disposed) return;
    if (!current()) {
      clearReview();
      throw Error('Wallet changed. Connect again.');
    }
    const proof = w.injected ? result : result?.[0];
    if (!proof) throw Error('No signature received. Check your wallet.');
    await submit('verify', { address, signature: bs58.encode(proof.signature ?? proof) });
    clearReview();
    info.value = 'Address verified';
  });
}
</script>
<template>
  <h2>Solana wallet</h2>
  <section v-if="phantomHelp && error" class="si-card">
    <p>
      Open Phantom and check for a warning. If there is a security alert, stop. If no window appeared, quit
      and reopen your browser before retrying.
    </p>
    <a
      href="https://help.phantom.com/articles/connect-your-phantom-wallet-to-apps-29995498642195"
      target="_blank"
      rel="noreferrer"
      >Phantom connection help ↗</a
    >
  </section>
  <small v-if="!me?.wallet && !guest && !review">Unlock Phantom before connecting. Wallet shows Solana mainnet assets only.</small>
  <template v-if="me?.wallet">
    <span class="si-kicker">Verified address · private</span>
    <code>{{ me.wallet }}</code>
    <button @click="task(() => submit('disconnect'))" :disabled="pending">Unlink address</button>
  </template>
  <template v-else-if="guest">
    <code>{{ guest }}</code>
    <button @click="guest = null">Clear wallet view</button>
  </template>
  <template v-else-if="review && review.owner === me?.handle">
    <span class="si-kicker">{{ review.w.name }} connected · Verification required</span>
    <p>Review the one-time ownership message. Only sign if your wallet shows the same message.</p>
    <code style="white-space: pre-wrap; overflow-wrap: anywhere">{{ review.message }}</code>
    <button type="button" :disabled="pending" @click="verifyAddress">
      {{ pending ? 'Verifying…' : 'Sign ownership message' }}
    </button>
    <button type="button" :disabled="pending" @click="clearReview">Back to wallets</button>
  </template>
  <template v-else>
    <p v-if="!me">
      Connect for a read-only snapshot. Your public address is sent to this app and the Solana RPC. Close this
      panel to clear the view.
    </p>
    <p v-else>
      Connect to review your address first. A separate message signature links it across visits. The Solana
      RPC reads balances for this address. Keep your secret recovery phrase in your wallet.
    </p>
    <button type="button" v-for="w in list" :key="w.name" @click="connect(w)" :disabled="pending">
      {{ connecting === w.name ? 'Waiting for ' + w.name + '…' : 'Connect ' + w.name }}
    </button>
    <p v-if="connecting" role="status">
      Open {{ connecting }} in your browser extensions to review the request.
    </p>
    <p v-if="!list.length">
      Open this page in a Solana wallet browser or enable a compatible extension such as Phantom or Solflare.
    </p>
  </template>
  <Funds v-if="me?.wallet || guest" :address="me?.wallet || guest" />
</template>
