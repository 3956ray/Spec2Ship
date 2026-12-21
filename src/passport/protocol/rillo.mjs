import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {lengthFields,topLevelMessages} from '../hub-wire.mjs';
import {matchMessage} from '../window-activity.mjs';
import {assess} from '../assessment.mjs';
import {scoreAssessment} from '../execution-score.mjs';
import {rillo,network,hub,idFor,check,hubLink} from './config.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const call='/cosmwasm.wasm.v1.MsgExecuteContract';
const numeric=s=>typeof s==='string'&&/^\d+$/.test(s);
const txKey=r=>r.txHash+'/'+r.messageIndex;
const order=(a,b)=>a.height-b.height||a.position-b.position||a.messageIndex-b.messageIndex;
const names={open_agent_line:'开通借款额度',accept_agent_line:'接受借款授权',revoke_agent_line:'撤销借款授权',
  agent_borrow:'申请借款',repay:'还款',set_cap:'调整额度',auto_repay:'自动还款',mark_default:'申请标记违约'};

function decode(record,block,address,primary){
  const {tx,txHash,height,position,messageIndex,messageType,message,events,code}=record;
  const bytes=Buffer.from(tx,'base64');
  const manifest=block?.manifest[position];
  check(block?.network===network&&block.height===height&&Number.isSafeInteger(position)&&position>=0&&
    manifest?.hash===txHash&&sha(bytes).toUpperCase()===txHash&&Number.isSafeInteger(messageIndex)&&
    Number.isInteger(code)&&code>=0&&Array.isArray(events)&&Number.isFinite(Date.parse(block.time)),'Hub block mismatch');
  const messages=topLevelMessages(bytes),raw=messages[messageIndex];
  check(same(manifest.messageTypes,messages.map(m=>m.type))&&raw?.type===messageType&&messageType===message['@type'],
    'Invalid message position');
  const args={address,message,events,code,raw,messagesInTx:messages.length};
  const matched=matchMessage(args);
  if(primary){
    const {row,source}=primary;
    check(record.messageType===row.messageType&&source.payloadSha256===sha(raw.bytes)&&source.code===code&&txKey(row)===txKey(record)&&height===row.height&&
      (matched?same(row,{height,txHash,messageIndex,messageType,...matched.row}):
        row.category==='unclassified'&&row.outcome==='unknown'&&events.some(e=>e.attributes?.some(a=>a.value===address))),
      'Address evidence mismatch');
  }
  const item={...record,time:block.time,primary:!!primary,outcome:matched?.row.outcome,actor:message.sender};
  if(messageType!==call||message.contract!==rillo)return item;
  const fields=lengthFields(raw.bytes);
  const data=fields.get(3);
  check(data?.length===1&&same(JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(data[0])),message.msg),
    'Contract intent differs from block');
  const commands=Object.keys(message.msg??{});
  const command=commands.length===1?commands[0]:'';
  const invoked=matchMessage({...args,address:message.sender});
  const wasm=events.filter(e=>e.type==='wasm'&&e.attributes.some(a=>a.key==='_contract_address'&&a.value===rillo));
  let event;
  if(invoked?.row.outcome==='confirmed'&&wasm.length===1){
    const attrs=wasm[0].attributes;
    check(new Set(attrs.map(a=>a.key)).size===attrs.length,'Ambiguous contract event fields');
    event=Object.fromEntries(attrs.map(a=>[a.key,a.value]));
  }
  return {...item,command,params:message.msg?.[command]??{},event};
}

// State transitions are applied in (height, tx position, message index) order.
// A new offer cannot inherit a prior acceptance, and a gap prevents positive attribution.
export function lineHistory(address,partial,timeline,record=()=>{}){
  const grants=new Map(),revoked=new Map();
  return ({command,actor,event:e,params:p,time,height,txHash})=>{
    const now=Math.floor(Date.parse(time)/1000);
    const add=(action,detail)=>timeline.push({height,time,action,actor,detail,txHash,url:hubLink(txHash)});
    if(command==='open_agent_line'&&p.agent===address&&e?.action==='rillo/offer_agent_line'&&
      e.agent===address&&e.owner===actor&&e.cap===p.cap&&numeric(e.cap)&&numeric(e.did)&&numeric(e.accept_by)){
      const expires=p.expires_at==null?Infinity:Number(p.expires_at);
      check(expires===Infinity||Number.isSafeInteger(expires),'Invalid line expiry');
      revoked.delete(actor);
      grants.set(actor,{...e,expires,active:false});
      add('发出借款授权','额度 '+e.cap+' umec，等待接受。');
      return '授权待接受';
    }
    if(command==='revoke_agent_line'&&p.agent===address&&e?.action==='rillo/revoke_agent_line'&&e.agent===address){
      if(grants.get(actor)?.active)revoked.set(actor,grants.get(actor).did);
      grants.delete(actor);
      add('撤销借款授权','该授权方已收回额度。后续使用需重新授权。');
      return '已撤销';
    }
    if(actor!==address)return '未归入授权';
    if(command==='accept_agent_line'&&e?.action==='rillo/accept_agent_line'&&e.agent===address&&e.did===p.did){
      const grant=grants.get(e.owner);
      const linked=grant&&grant.cap===e.cap&&grant.did===e.did&&now<=Number(grant.accept_by)&&now<grant.expires;
      if(grant)grant.active=!!linked;
      add('接受借款授权',linked?'接受额度 '+e.cap+' umec。':'接受记录已确认，授权来源待核。');
      return linked&&!partial?'已接受授权':'授权历史待核';
    }
    if(command==='agent_borrow'){
      const grant=grants.get(e?.owner);
      const known=!partial&&e?.agent===address&&e.action==='rillo/agent_borrow'&&numeric(e.principal);
      const valid=known&&grant?.active&&grant.did===e.did&&BigInt(e.principal)<=BigInt(grant.cap)&&now<grant.expires;
      if(valid)record('valid');
      else if(known&&numeric(e.did)&&((grant?.active&&grant.did===e.did)||revoked.get(e.owner)===e.did))record('conflict');
      return valid?'借款时授权有效':'本笔授权待核';
    }
    return '未按借款授权归因';
  };
}

function interpret(item,address){
  const {command:c,event:e,params:p,actor,outcome}=item;
  const unknown=['待核','未能匹配唯一的业务结果'];
  if(actor!==address||c===undefined)return ['不计分','未计入协议操作'];
  if(!Object.hasOwn(names,c)||outcome==='unknown')return unknown;
  if(outcome==='failed')return ['失败',c==='agent_borrow'&&item.error.includes('credit is frozen')?
    '借款未执行，额度已冻结':'合约调用失败'];
  if(!e||!p)return unknown;
  const ok=text=>['成功',text];
  if(c==='accept_agent_line'&&e.action==='rillo/accept_agent_line'&&e.agent===actor&&p.did===e.did&&e.owner&&numeric(e.cap))
    return ok('已接受额度 '+e.cap+' umec');
  if(c==='agent_borrow'&&e.action==='rillo/agent_borrow'&&e.agent===actor&&e.owner&&e.recipient===actor&&
    numeric(e.loan_id)&&numeric(e.principal)&&p.amount===e.principal)
    return ok('借款 #'+e.loan_id+' 已执行，本金 '+e.principal+' umec');
  if(c==='set_cap'&&e.action==='rillo/set_cap'&&e.by===actor&&p.did===e.did&&
    (p.cap===null?e.cap==='none':numeric(e.cap)&&e.cap===p.cap))
    return ok(p.cap===null?'已解除额度限制':'额度调整为 '+e.cap+' umec');
  if(c==='open_agent_line'&&e.action==='rillo/offer_agent_line'&&e.agent===p.agent&&e.owner===actor&&e.cap===p.cap)
    return ok('发出借款授权');
  if(c==='revoke_agent_line'&&e.action==='rillo/revoke_agent_line'&&e.agent===p.agent)return ok('已撤销授权');
  if(!numeric(e.loan_id)||String(p.loan_id)!==e.loan_id)return unknown;
  if(c==='mark_default'&&e.action==='rillo/default')return ok('借款 #'+e.loan_id+' 已标记违约');
  const instead=c==='mark_default'&&e.action==='rillo/auto_repay'&&e.instead_of==='default';
  if(instead||c==='auto_repay'&&e.action==='rillo/auto_repay'||c==='repay'&&e.action==='rillo/repay'&&e.payer===actor){
    if(!numeric(e.paid)||!numeric(e.remaining)||!['true','false'].includes(e.closed)||
      (e.closed==='true')!==(BigInt(e.remaining)===0n))return unknown;
    const status=e.closed==='false'?'尚余 '+e.remaining+' umec':e.on_time==='true'?'按时结清':e.on_time==='false'?'逾期结清':'已结清';
    return ok('借款 #'+e.loan_id+(instead?' 改为自动还款，':' ')+status+'，已还 '+e.paid+' umec');
  }
  return unknown;
}

export function analyzeRillo(input,{legacy=false}={}){
  const {report,records,context}=input;
  const raw=Buffer.from(input.evidence,'base64'),src=JSON.parse(raw),address=report.subject.value;
  const coverage=src.coverage;
  check(report.network===network&&src.network===network&&src.sourceOrigin===hub&&src.address===address&&
    report.sources[0].sha256===sha(raw)&&same(report.coverage,coverage)&&coverage.mode==='index'&&
    src.discovery.snapshot.network===network&&src.discovery.snapshot.height===report.throughHeight&&src.discovery.snapshot.time===report.cutoffTime&&
    coverage.throughHeight===report.throughHeight&&coverage.fromHeight===1&&!coverage.fromDate&&!coverage.throughDate&&
    src.discovery.indexes.length===7&&coverage.matchedMessages===records.length&&
    coverage.blocksRead===src.blocks.length&&coverage.matchedTransactions===new Set(records.map(r=>r.txHash)).size&&
    coverage.partial===Boolean(coverage.gaps.length||coverage.missingHeights.length||coverage.unresolved.length)&&
    records.length===src.matches.length&&records.length===report.activities.length&&
    context.index.key==='wasm.agent','Invalid Rillo scope');
  const assessment=assess(report,src.matches);
  const addressScore=scoreAssessment(assessment).address;
  const blocks=new Map();
  for(const b of [...src.blocks,...context.blocks]){
    check(!blocks.has(b.height)&&b.height<=report.throughHeight&&b.height>=1,'Invalid block coverage');
    blocks.set(b.height,b);
  }
  const items=records.map((r,i)=>decode(r,blocks.get(r.height),address,{row:report.activities[i],source:src.matches[i]}));
  const candidates=new Map(context.candidates);
  for(const r of context.records){
    check(candidates.get(r.height)?.includes(r.txHash),'Unindexed authorization record');
    items.push(decode(r,blocks.get(r.height),address));
  }
  const seen=new Set(),observed=new Set();
  for(const item of items){
    check(!seen.has(txKey(item)),'Duplicate authority evidence');
    seen.add(txKey(item));
    if(item.event?.agent===address)observed.add(item.txHash);
  }
  const hashes=new Set(context.candidates.flatMap(([,list])=>list));
  const partial=coverage.partial||!context.index.complete||context.missing.length>0||[...hashes].some(h=>!observed.has(h))||
    [...observed].some(hash=>!hashes.has(hash))||
    src.discovery.indexes.some(i=>!i.complete);
  const timeline=[],rows=[],owners=new Set(),roles=new Set();
  let permission;
  const transition=lineHistory(address,partial,timeline,status=>{permission=status});
  for(const item of items.sort(order)){
    permission=null;
    const authorization=transition(item);
    if(!item.primary)continue;
    const {message,command,event,actor,txHash,height,time,position,messageIndex,code,outcome}=item;
    const isRillo=command!==undefined&&actor===address;
    const [result,detail]=interpret(item,address);
    const passive=message.to_address===address&&message.from_address!==address;
    let role=passive?'收款方':'地址参与方';
    if(isRillo){
      role='合约调用方';
      if(result==='成功'){
        if(['accept_agent_line','agent_borrow'].includes(command)){
          role=['已接受授权','借款时授权有效'].includes(authorization)?'获授权借款地址':'借款操作地址';
          owners.add(event.owner);
        }
        else if(command==='set_cap')role='额度管理地址';
        else if(['auto_repay','mark_default'].includes(command))role='维护操作地址';
        else if(command==='repay')role='还款方';
        roles.add(role);
      }
    }
    rows.push({id:idFor(rows.length),key:txKey(item),height,time,role,actor:actor??message.from_address??address,
      relay:null,contract:message.contract??null,txHash,url:hubLink(txHash),authorization,
      action:passive?'收款':isRillo&&Object.hasOwn(names,command)?names[command]:'其他链上行为',
      chain:outcome==='confirmed'?'成功':outcome==='failed'?'失败':'待核',result,
      detail:passive?'收款记录，不计入执行分':detail,
      proof:{...(legacy?{}:{permission}),position,messageIndex,code,message,event:event??null,blockHash:blocks.get(height).blockHash,error:item.error}});
  }
  const role=[...roles].filter(r=>r!=='还款方').join('、')||[...roles].join('、')||'观察地址';
  return {name:'Rillo',subject:address,networkLabel:'ME Hub 测试网',throughHeight:report.throughHeight,
    scope:'截至快照的地址历史索引 · '+new Set(rows.map(r=>r.txHash)).size+' 笔交易',
    cutoff:report.cutoffTime,partial,rows,timeline,addressScore,
    warnings:partial?['地址或授权索引有缺口，仅列出可核实的记录。']:[],
    identity:{role,owner:owners.size===1?[...owners][0]:null,contract:rillo,signer:null,registry:null,agentId:null,
      label:roles.has('获授权借款地址')?'合约记录了借款授权，适用范围见逐笔记录。':'按实际执行的合约操作识别角色，未核实自动化身份。'}};
}
