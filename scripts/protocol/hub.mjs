import {readPublic} from './rpc.mjs';
import {collectActivity,reader,scanBlock} from '../collect-activity.mjs';
import {discoverHistory} from '../activity-history.mjs';
import {hub,network,check} from '../../src/passport/protocol/config.mjs';

// Keep third-party authorization events outside the address ledger, at the SAME cutoff.
export async function readRillo(address,request=readPublic,pinned) {
  const records=[];
  const {report,evidence}=await collectActivity({node:hub,address,request,snapshot:pinned,onMatch:r=>records.push(r)});
  check(report.network===network,'Unexpected Hub');
  const source=JSON.parse(evidence);
  const {snapshot}=source.discovery;
  const read=reader(hub,request);
  const context={blocks:[],records:[],missing:[],index:null,candidates:[]};
  let extra;
  try{
    extra=await discoverHistory(read,address,{},undefined,{snapshot,selectors:['wasm.agent']});
  }catch(e){
    if(e.message!=='No historical index')throw e;
    context.index={key:'wasm.agent',complete:false};
  }
  const seen=new Set(source.blocks.map(b=>b.height));
  if(extra){
    context.index=extra.indexes[0];
    context.candidates=[...extra.byHeight];
    for(const [h,hashes] of context.candidates){
      if(seen.has(h))continue;
      const matches=[];
      try{
        const {activities,matchedEvidence,...block}=await scanBlock(read,address,h,r=>matches.push(r));
        check(block.network===network && hashes.every(hash=>block.manifest.some(tx=>tx.hash===hash)),'Context block mismatch');
        context.blocks.push(block);
        context.records.push(...matches.filter(r=>hashes.includes(r.txHash)));
      }catch(e){
        if(!/^Node read failed|^Missing receipt page|^fetch failed|^Timeout/.test(e.message))throw e;
        context.missing.push(h);
      }
    }
  }
  const readHeights=new Set(source.blocks.map(b=>b.height));
  // The collector includes optional undefined dates in memory. Compare and sign the
  // same JSON projection a receiver will replay, including for direct live previews.
  return {kind:'rillo',report:JSON.parse(JSON.stringify(report)),evidence:evidence.toString('base64'),records:records.filter(r=>readHeights.has(r.height)),context};
}
