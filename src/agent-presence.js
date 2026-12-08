// Presentation only: no inference, no writes to the workspace, no independent agent state.
export const XENOS_IDENTITY=Object.freeze({"id":"sne:xenos:01","name":"XENOS","revision":"orbital-01"});
export function attentionFromBlips(blips,symbol,center,radius){
  if(typeof symbol!=='string'||!Array.isArray(blips)||!Number.isFinite(center?.x)||!Number.isFinite(center?.y)||!Number.isFinite(radius)||radius<=0)return null;
  const target=blips.find(p=>p.opportunity?.symbol===symbol);
  if(!target||!Number.isFinite(target.x)||!Number.isFinite(target.y))return null;
  const clamp=x=>Math.max(-1,Math.min(1,x));
  return {symbol,x:clamp((target.x-center.x)/radius),y:clamp((target.y-center.y)/radius)};
}
export function derivePresence(snapshot,idle=false,attention=null){
  const focus=typeof snapshot?.focus==='string'&&snapshot.focus?snapshot.focus:null;
  const valid=attention&&focus&&attention.symbol===focus&&Number.isFinite(attention.x)&&Number.isFinite(attention.y);
  const clamp=x=>Math.max(-1,Math.min(1,x));
  let expression='unavailable',label='Estado indisponível';
  switch(snapshot?.phase){
    case 'observing':
      expression=idle?'resting':focus?'attending':'observing';
      label=idle?'Em repouso visual':focus?'Atenção em '+focus:'Observando o mercado';
      break;
    case 'investigating':
      if(focus&&snapshot.investigation?.symbol===focus&&snapshot.investigation?.id){
        expression='investigating';label='Investigando '+focus;
      }
      break;
    case 'finding':
      if(focus&&snapshot.finding?.symbol===focus&&snapshot.finding?.id&&typeof snapshot.finding.anomaly==='boolean'){
        expression=snapshot.finding.anomaly?'finding':'resolved';
        label=(snapshot.finding.anomaly?'Anomalia na amostra: ':'Sem anomalia na amostra: ')+focus;
      }
      break;
    case 'error':expression='error';label='Investigação interrompida';break;
  }
  const looking=Boolean(valid&&['attending','investigating','finding','resolved'].includes(expression));
  return {expression,label,focus,looking,gazeX:looking?clamp(attention.x)*2.5:0,gazeY:looking?1.4+clamp(attention.y)*.8:0};
}
