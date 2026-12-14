import { getWallets } from '@wallet-standard/app';

// Signing and sending are separate. The wallet must already expose the
// address proved in this workspace, on the network the user just reviewed.
export async function signWalletTransaction(address, wire, chain = 'solana:mainnet') {
  for (const wallet of getWallets().get()) {
    const feature = wallet.features['solana:signTransaction'];
    const account = wallet.accounts.find((a) => a.address === address && a.chains.includes(chain));
    if (!feature || !account) continue;
    const transaction = Uint8Array.from(atob(wire), (c) => c.charCodeAt(0));
    const [signed] = await feature.signTransaction({ account, chain, transaction });
    if (!signed?.signedTransaction) throw Error('Wallet did not return a signed transaction.');
    return btoa(String.fromCharCode(...signed.signedTransaction));
  }
  throw Error(
    'Reconnect the verified address with a Wallet Standard wallet that supports signing Solana transactions.',
  );
}
