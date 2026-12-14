import { example } from '../../src/examples.js';

export function stage(pricing) {
  if (pricing)
    return `<div class="lab">
    <small>INTERACTIVE ESTIMATE · USDC</small>
    <div class="ring"><svg viewBox="0 0 220 220" aria-hidden="true">${['#b6a1ff', '#54e5c0', '#ffa978', '#76baff'].map((color, i) => `<circle cx="110" cy="110" r="91" fill="none" stroke="${color}" stroke-width="20" pathLength="100" stroke-dasharray="${[74.72, 15, 10, 0.28][i]} 100" stroke-dashoffset="-${[0, 74.72, 89.72, 99.72][i]}"/>`).join('')}</svg><div><span>Creator receives</span><b id="net">0.7472</b>USDC</div></div>
    <div class="switches" aria-label="Price in USDC">${[10000, 50000, 100000, 250000, 500000, 1000000].map((n) => `<button data-plan='${JSON.stringify([false, true].map((r) => example(n, r)))}' aria-pressed="${n === 1000000}">${(n / 1e6).toFixed(2)}</button>`).join('')}</div>
    <button id="referred" role="switch" aria-checked="true">Referral included <i></i></button>
    <div aria-live="polite">${['Creator', 'Referral', 'Platform', 'Service budget'].map((l, i) => `<div class="share"><span>${l}</span><b>${[0.7472, 0.15, 0.1, 0.0028][i]} USDC</b></div>`).join('')}</div>
  </div>`;
  return `<div class="signal">
    <svg viewBox="0 0 500 285" aria-hidden="true">${Array.from({ length: 18 }, (_, j) => `<path d="M-20 ${210 + j * 5} C140 ${195 - j * 7} 110 ${35 + j * 7} 256 ${125 + j * 5} S390 ${240 - j * 10} 530 ${35 + j * 5}" fill="none" stroke="currentColor" opacity="${0.92 - j * 0.041}"/>`).join('')}</svg>
    <img src="/brand/xenos-480.webp" width="240" height="240" alt="Xenos">
    <div class="switches">${['Risk', 'Volume', 'Liquidity'].map((l, i) => `<button data-signal="${i}" aria-pressed="${i === 0}">${l}</button>`).join('')}</div>
    <a id="signalLink" href="/categories/drawdown" aria-live="polite">How far did price fall from its peak? ↗</a>
  </div>`;
}

export function policy() {
  return `<div class="policy"><small>PROPOSED DISTRIBUTION · ILLUSTRATION ONLY</small><h2>From request to receipt.</h2>
  ${[
    [
      'Review the price',
      'The buyer sees a fixed price before signing. Any wallet network fees are separate. Free rules require no payment.',
    ],
    [
      'Deliver the research',
      'The test treasury receives one payment. The server checks finality and delivers the report. A retry with the same order key recovers the report.',
    ],
    [
      'Allocate the proceeds',
      'The platform takes 10% of the price. An eligible referral receives 15% on a single level. The service budget covers data, inference, execution and settlement. The creator gets the remainder.',
    ],
    [
      'Verify the payout',
      'Separate transfers must be confirmed before a payout counts as paid. A full refund before distribution reverses the allocations. Legacy direct sales pay the creator in full.',
    ],
  ]
    .map(([h, b], i) => `<div class="step"><small>0${i + 1}</small><h3>${h}</h3><p>${b}</p></div>`)
    .join('')}</div>`;
}
