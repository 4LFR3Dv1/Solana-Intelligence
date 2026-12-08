export const SURGE_THRESHOLD = 2;
export const isSurge = asset => Number.isFinite(asset.rvol) && asset.rvol > SURGE_THRESHOLD;
export const initialState = () => ({focus:null,filter:'all',widgets:['volume_surge'],phase:'observing',investigation:null,finding:null});
const allowedWidgets = new Set(['volume_surge','asset_evidence']);
function clearFinding(state) {
  state.phase='observing'; state.investigation=null; state.finding=null;
  state.widgets=state.widgets.filter(id=>id!=='asset_evidence');
}
export function transition(state, command, assets) {
  if(!command || typeof command!=='object' || Array.isArray(command)) throw Error('Invalid command');
  const next={...state,widgets:[...state.widgets]};
  const assetFor=symbol=>{const asset=assets.find(a=>a.symbol===symbol);if(!asset)throw Error('Unknown asset');return asset};
  switch(command.type) {
    case 'focus_asset':
      if(command.symbol!==null)assetFor(command.symbol);
      if(next.focus!==command.symbol)clearFinding(next);
      next.focus=command.symbol;next.filter='all';break;
    case 'filter_market':
      if(!['all','surge'].includes(command.filter))throw Error('Unknown filter');
      if(next.filter!==command.filter || next.focus!==null)clearFinding(next);
      next.filter=command.filter;next.focus=null;break;
    case 'reset_view':
      clearFinding(next);next.focus=null;next.filter='all';break;
    case 'open_widget':
      if(!allowedWidgets.has(command.widget))throw Error('Unknown widget');
      if(command.widget==='asset_evidence'&&!next.finding)throw Error('No finding');
      if(!next.widgets.includes(command.widget))next.widgets.push(command.widget);break;
    case 'close_widget':
      if(!allowedWidgets.has(command.widget))throw Error('Unknown widget');
      next.widgets=next.widgets.filter(id=>id!==command.widget);break;
    case 'start_investigation':
      assetFor(command.symbol);
      if(typeof command.requestId!=='string'||!command.requestId||command.requestId.length>100)throw Error('Invalid request');
      clearFinding(next);next.focus=command.symbol;next.filter='all';next.phase='investigating';
      next.investigation={id:command.requestId,symbol:command.symbol};break;
    case 'resolve_investigation': {
      if(next.phase!=='investigating'||next.investigation?.id!==command.requestId)throw Error('Stale investigation');
      const asset=assetFor(next.investigation.symbol);
      if(!Number.isFinite(asset.rvol)||asset.rvol<0||!Number.isFinite(asset.current_price)||asset.current_price<0)throw Error('Invalid fixture');
      next.finding={id:next.investigation.id,symbol:asset.symbol,rvol:asset.rvol,price:asset.current_price,threshold:SURGE_THRESHOLD,anomaly:isSurge(asset),source:'fixture:si-01:v1'};
      next.phase='finding';next.investigation=null;next.widgets.push('asset_evidence');break;
    }
    case 'fail_investigation':
      if(next.phase!=='investigating'||next.investigation?.id!==command.requestId)throw Error('Stale investigation');
      clearFinding(next);next.phase='error';break;
    default:throw Error('Unsupported command');
  }
  return next;
}
export const visibleAssets = (state,assets) => state.filter==='surge'?assets.filter(isSurge):assets;
