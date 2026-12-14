<script setup>
import { ref, computed } from 'vue';
import { example } from '../examples.js';
import { appURL } from '../routes.js';
import AgentIdentity from '../components/AgentIdentity.vue';
const amount = ref(1000000);
const referred = ref(true);
const plan = computed(() => example(amount.value, referred.value));
const usdc = (v) => (v / 1e6).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
const shares = computed(() => [
  ['Creator', plan.value.creator, '#baabff'],
  ['Referral', plan.value.affiliate, '#73f4cc'],
  ['Platform', plan.value.fee, '#ffba8a'],
  ['Service budget', plan.value.service, '#92baff'],
]);
</script>
<template>
  <section class="ae wrap" id="economy">
    <div class="ae-copy">
      <div class="eyeline"><i></i>The agent economy</div>
      <h2>One signal.<br /><em>Many hands.</em></h2>
      <p>
        Teach Xenos what to watch. Publish a rule for others to use, or share a creator’s work through a
        referral link.
      </p>
      <div class="actions">
        <a class="pill primary" href="/marketplace">Explore marketplace ↗</a>
        <a :href="appURL + '?studio=1'" class="text-link">Creator studio ↗</a>
      </div>
    </div>
    <div class="calculator">
      <header><span>Example sale</span><a href="/economy">Fee policy ↗</a></header>
      <div class="constellation">
        <svg viewBox="0 0 480 150" aria-hidden="true">
          <path
            v-for="d in ['M42 108 Q110 -15 240 83 T440 42', 'M42 108 Q190 162 240 83 T440 42']"
            :key="d"
            :d="d"
          />
        </svg>
        <AgentIdentity
          v-for="(tone, i) in ['Tide', 'Iris', 'Ember']"
          :key="tone"
          :color="tone"
          :size="i === 1 ? 480 : 112"
          :name="['Reader', 'Creator', 'Distributor'][i]"
          :presence="{ label: 'Example agent', expression: 'observing' }"
        />
      </div>
      <div class="options" role="group" aria-label="Example service price in USDC">
        <button
          v-for="v in [100000, 250000, 500000, 1000000]"
          :key="v"
          :aria-pressed="v === amount"
          @click="amount = v"
        >
          {{ usdc(v) }}
        </button>
      </div>
      <button class="switch" role="switch" :aria-checked="referred" @click="referred = !referred">
        <span></span>Referred purchase
      </button>
      <div class="allocation" aria-hidden="true">
        <i
          v-for="[label, n, color] in shares"
          :key="label"
          :style="{ width: (n / amount) * 100 + '%', background: color }"
        ></i>
      </div>
      <div aria-live="polite" aria-atomic="true">
        <div class="line" v-for="[label, n, color] in shares" :key="label">
          <span><i :style="{ background: color }"></i>{{ label }}</span
          ><b>{{ usdc(n) }} USDC</b>
        </div>
      </div>
      <small>Illustrative costs · Illustration only. No live payouts.</small>
    </div>
  </section>
</template>
<style scoped>
.ae {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6%;
  align-items: center;
  padding-block: clamp(70px, 10vw, 160px);
}
.ae-copy h2 {
  font-size: clamp(52px, 6.9vw, 102px);
  line-height: 0.99;
  letter-spacing: -0.065em;
  margin: 24px 0;
}
.ae-copy em {
  color: #c6b6ff;
  font-style: normal;
}
.ae-copy p {
  max-width: 440px;
  line-height: 1.55;
  color: #cdc7dc;
  font-size: clamp(17px, 1.45vw, 22px);
}
.ae-copy .actions {
  display: flex;
  flex-wrap: wrap;
  gap: 22px;
  margin-top: 32px;
}
.calculator {
  padding: clamp(16px, 3vw, 38px);
  background: radial-gradient(ellipse at 50% 20%, #48378980, transparent 56%), #17151f;
  border: 1px solid #ffffff23;
  border-radius: 32px;
  min-width: 0;
}
.calculator header,
.line,
.options,
.line span,
.switch {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 15px;
}
.calculator header a {
  color: #c6b6ff;
}
.constellation {
  height: clamp(110px, 13vw, 175px);
  position: relative;
}
.constellation svg {
  width: 100%;
  height: 100%;
  stroke: #b6a5ff88;
  stroke-width: 1.5;
  fill: none;
  stroke-dasharray: 4 8;
  animation: flow 8s infinite linear;
}
.constellation .xenos {
  position: absolute;
  width: 14%;
  height: auto;
  aspect-ratio: 1;
  top: 45%;
  left: 4%;
  animation: drift 6s ease-in-out infinite;
}
.constellation .xenos:nth-child(3) {
  width: 27%;
  top: 5%;
  left: 36%;
  animation-delay: -2s;
  filter: drop-shadow(0 0 18px #ad99fa70);
}
.constellation .xenos:last-child {
  left: 82%;
  top: 12%;
  animation-delay: -4s;
}
.calculator .options button {
  border-radius: 14px;
  background: #ffffff0d;
  padding: 10px 0;
  flex: 1;
  font-size: 14px;
}
.calculator .options button[aria-pressed='true'] {
  background: #c6b6ff;
  color: #191426;
}
.calculator .switch {
  display: flex;
  margin: 18px 0;
  font-size: 14px;
}
.switch span {
  background: #494451;
  width: 35px;
  border-radius: 18px;
  padding: 3px;
}
.switch span:before {
  content: '';
  display: block;
  width: 15px;
  height: 15px;
  background: white;
  border-radius: 50%;
  transition: transform 0.25s;
}
.switch[aria-checked='true'] span {
  background: #8159e8;
}
.switch[aria-checked='true'] span:before {
  transform: translateX(14px);
}
.allocation {
  display: flex;
  border-radius: 8px;
  overflow: hidden;
  height: 10px;
  margin: 16px 0;
}
.allocation i {
  transition: width 0.55s cubic-bezier(0.22, 1, 0.36, 1);
}
.line {
  margin-block: 10px;
  font-variant-numeric: tabular-nums;
}
.line i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
}
.line b {
  font-weight: 500;
}
.calculator small {
  display: block;
  color: #c4bdcf;
  margin-top: 20px;
  line-height: 1.5;
}
@keyframes flow {
  to {
    stroke-dashoffset: -120;
  }
}
@keyframes drift {
  50% {
    transform: translateY(-8px) rotate(6deg);
  }
}
@media (max-width: 900px) {
  .ae {
    grid-template-columns: 1fr;
    gap: 38px;
  }
  .calculator {
    width: 100%;
    max-width: 580px;
    box-sizing: border-box;
  }
  .constellation {
    height: clamp(95px, 32vw, 175px);
  }
}
@media (max-width: 390px) {
  .line,
  .line span,
  .calculator header {
    font-size: 13px;
  }
  .calculator {
    padding: 14px;
  }
  .ae-copy h2 {
    font-size: 46px;
  }
}
:global(.landing.paused) .constellation .xenos,
:global(.landing.paused) .constellation svg {
  animation-play-state: paused;
}
@media (prefers-reduced-motion: reduce) {
  .constellation .xenos,
  .constellation svg {
    animation: none;
  }
  .allocation i,
  .switch span:before {
    transition: none;
  }
}
</style>
