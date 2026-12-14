// Fixed display examples only. Never use for a payment or quote.
const examples=[[10000,6200,4700,1000,1500],[50000,42200,34700,5000,7500],[100000,87200,72200,10000,15000],[250000,222200,184700,25000,37500],[500000,447200,372200,50000,75000],[1000000,897200,747200,100000,150000]];
export function example(gross,referred) {
  const [,direct,shared,fee,commission]=examples.find(row=>row[0]===gross);
  return {gross,creator:referred?shared:direct,fee,affiliate:referred?commission:0,service:2800};
}
