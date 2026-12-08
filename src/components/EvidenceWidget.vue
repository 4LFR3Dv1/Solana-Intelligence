<template>
  <WidgetBase title="ASSET EVIDENCE · SIM" widget-id="asset_evidence" anchor="right" :initial-y="200" @close="$emit('close')">
    <div data-testid="finding" :data-symbol="finding.symbol" :data-request="finding.id">
      <strong>{{ finding.symbol }}</strong>
      <div class="evidence-number">{{ finding.rvol.toFixed(1) }}×</div>
      <div>RVOL · limiar &gt; {{ finding.threshold }}×</div>
      <p>{{ finding.anomaly?'Anomalia na amostra':'Sem anomalia na amostra' }}</p>
      <small>{{ finding.source }} · NÃO LIVE</small>
    </div>
  </WidgetBase>
</template>
<script setup>
import WidgetBase from './WidgetBase.vue';
defineProps({finding:{type:Object,required:true}});defineEmits(['close']);
</script>
<style scoped>
.evidence-number{font-size:26px;font-weight:bold;color:#79ffe2;margin:8px 0}
p{color:#bcf6ce;margin:8px 0}small{font-size:9px;color:#96b29e;overflow-wrap:anywhere}
</style>
