<script setup>
import { getWallets } from '@wallet-standard/app';
import { assets } from '../state.js';
import Funds from './Funds.vue';
import { usd } from '../presence.js';
import { computed, ref, shallowRef, onUnmounted } from 'vue';
import bs58 from 'bs58';
import { me, pending, submit, task, info } from '../presence.js';

const positions = computed(() =>
  me.value.holdings.map((h) => {
    const asset = assets.value.find((a) => a.id === h.coin);
    return { ...h, label: asset?.symbol ?? h.coin, value: asset?.price * h.quantity };
  }),
);
const portfolio = computed(() => positions.value.reduce((sum, h) => sum + h.value, me.value.cents / 100));
const guest = ref(null);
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
  if (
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

function connect(w) {
  task(async () => {
    const account = w.injected
      ? await w.injected.connect().then(() => ({ address: w.injected.publicKey.toString() }))
      : (await w.features['standard:connect'].connect()).accounts.find((a) =>
          a.chains.some((c) => c.startsWith('solana:')),
        );
    if (!account) throw Error('Select a Solana account in your wallet');
    const address = account.address;
    if (!me.value) {
      guest.value = address;
      return;
    }
    const { message } = await submit('challenge', { address });
    const bytes = new TextEncoder().encode(message);
    const proof = w.injected
      ? await w.injected.signMessage(bytes, 'utf8')
      : (await w.features['solana:signMessage'].signMessage({ account, message: bytes }))[0];
    await submit('verify', { address, signature: bs58.encode(proof.signature ?? proof) });
    info.value = 'Address verified';
  });
}
</script>
<template>
  <h2>Solana wallet</h2>
  <template v-if="me?.wallet">
    <span class="si-kicker">Verified address · private</span>
    <code>{{ me.wallet }}</code>
    <button @click="task(() => submit('disconnect'))" :disabled="pending">Unlink address</button>
  </template>
  <template v-else-if="guest">
    <code>{{ guest }}</code>
    <button @click="guest = null">Clear wallet view</button>
  </template>
  <template v-else>
    <p v-if="!me">
      Connect for a read-only snapshot. Your public address is sent to this app and the Solana RPC. Close this
      panel to clear the view.
    </p>
    <p v-else>
      Sign a one-time message to prove ownership. Your address stays linked across visits. The Solana RPC
      reads balances for this address. Keep your secret recovery phrase in your wallet.
    </p>
    <button v-for="w in list" :key="w.name" @click="connect(w)" :disabled="pending">
      Connect {{ w.name }}
    </button>
    <p v-if="!list.length">
      Open this page in a Solana wallet browser or enable a compatible extension such as Phantom or Solflare.
    </p>
  </template>
  <Funds v-if="me?.wallet || guest" :address="me?.wallet || guest" />
  <template v-if="me">
    <h3>Paper portfolio</h3>
    <div class="si-stats">
      <div>
        <strong>{{ usd(portfolio) }}</strong
        >Estimated total
      </div>
      <div>
        <strong>{{ usd(me.cents / 100) }}</strong
        >Simulated cash
      </div>
    </div>
    <small v-if="!Number.isFinite(portfolio)"
      >At least one holding has no current market price. Total unavailable.</small
    >
    <small v-else>Simulated cash plus holdings at CoinGecko reference prices.</small>
    <div class="si-row" v-for="r in positions" :key="r.coin">
      <b>{{ r.label }}</b> <small>{{ r.quantity.toPrecision(7) }}</small
      ><b>{{ usd(r.value) }}</b>
    </div>
  </template>
</template>
