// Presentation copy only. Keep the exact source rows, on-chain proof and status codes for verification.
const terms = new Map(Object.entries({
  'ME Hub 测试网':'ME Hub testnet', 'ME EVM 测试网':'ME EVM testnet',
  '开通借款额度':'Open credit line','接受借款授权':'Accept borrowing terms','撤销借款授权':'Revoke borrowing rights',
  '申请借款':'Borrow','还款':'Repay','调整额度':'Change limit','自动还款':'Automatic repayment',
  '申请标记违约':'Flag default','发出借款授权':'Offer credit line','收款':'Receive funds','其他链上行为':'Other activity',
  '收款方':'Recipient','地址参与方':'Participant','合约调用方':'Contract caller','获授权借款地址':'Authorized borrower',
  '借款操作地址':'Borrower','额度管理地址':'Credit manager','维护操作地址':'Operator','还款方':'Payer','观察地址':'Address',
  '授权待接受':'Pending acceptance','已撤销':'Revoked','未归入授权':'No linked authorization',
  '已接受授权':'Terms accepted','授权历史待核':'Authorization history unconfirmed','借款时授权有效':'Valid at borrowing',
  '本笔授权待核':'Unconfirmed','未按借款授权归因':'No borrowing authority attributed',
  '该授权方已收回额度。后续使用需重新授权。':'The lender withdrew the credit line. New approval is required.',
  '接受记录已确认，授权来源待核。':'Acceptance confirmed. The original grant remains unverified.',
  '未能匹配唯一的业务结果':'No unique outcome confirmed','未计入协议操作':'Outside the protocol activity reviewed',
  '借款未执行，额度已冻结':'The credit line was frozen. No funds were lent.','合约调用失败':'Contract call failed',
  '已解除额度限制':'Limit removed','已撤销授权':'Authorization revoked',
  '收款记录，不计入操作执行':'Incoming transfer excluded from the execution score',
  '借款与当时的授权记录冲突':'Borrowing conflicts with the recorded terms',
  '地址或授权索引有缺口，仅列出可核实的记录。':'Some activity or authorization records are missing. Only confirmed records are shown.',
  '合约记录了借款授权，适用范围见逐笔记录。':'The contract records the borrowing limit and when it was accepted.',
  '按实际执行的合约操作识别角色，未核实自动化身份。':'The role reflects contract activity. Automated control has not been established.',
  '请求付款':'Payment request','付款请求签名方':'Payment signer','撤销付款授权':'Revoke payment authority',
  '登记付款授权':'Register payment authority','首次请求时的授权记录':'Authority at the first request',
  '已观察到撤销状态':'Revocation observed','请求前已撤销':'Revoked before submission','同一区块稍后撤销':'Revoked later in the same block',
  '区块结束时已撤销':'Revoked at block close','区块结束时已到期':'Expired at block close','区块结束时登记有效':'Active at block close',
  '仅确认该区块结束时已撤销，未定位原始撤销事件。':'Revoked at block close. The original revocation was not found.',
  '请求签名与历史金库授权相符。发交易的中继地址单独列示。编号来自 ME Guardian。':'The signature matches the signer registered with the vault. The relay submitted the request.',
  '仅核验所选请求与区块末授权状态。授权变更记录可能不完整。':'Only the selected requests and end-of-block permissions were checked. Changes may be missing.',
  '金库已执行付款，收款地址与金额均符合签名请求':'The vault paid the requested amount to the specified recipient.',
  '收款地址不符，申请地址与已核准收款人不同':'The requested recipient differed from the approved recipient.',
  '未查到明确付款结果':'Payment outcome unconfirmed','交易执行失败':'Transaction failed',
  '查到付款事件，缺少金库审批记录':'Payment recorded without a matching vault approval',
  '金库拒绝付款':'The vault declined payment','金库已挂起付款，需另查后续处理':'The vault put payment on hold.',
  '金库冻结':'Vault frozen','授权已撤销':'Authorization revoked','授权已到期':'Authorization expired',
  '签发批次隔离':'Issuance batch isolated','请求已过期':'Request expired','策略版本已更新':'Policy version changed',
  '资产不支持':'Unsupported asset','收款人未启用':'Inactive recipient','收款人版本不符':'Recipient version mismatch',
  '收款地址不符':'Recipient mismatch','付款金额为零':'Zero amount','超过单笔限额':'Per-payment limit exceeded',
  '超过每日限额':'Daily limit exceeded','余额不足':'Insufficient balance',
  '未设置收款地址':'No receiving wallet set',
  '收款地址与签名地址同址，跨链操作归属仍需独立核实':'The wallet and signer share an address. Cross-chain attribution is unconfirmed.',
  '外部登记参考，未确认与观察地址关联':'No confirmed link to the observed address.',
  '未匹配到本地址自行结清记录，未纳入按时率':'No matching final repayment by this address. Excluded from the on-time rate',
  '部分还款，结清时再核对':'Partial repayment. Timing is assessed at final repayment',
  '缺少可匹配的借款或结清证据':'Could not match the loan to a final repayment',
  '请复核撤权、到期时间和授权额度':'Review revocation, expiry and borrowing limit',
  '按核准地址付款':'Payment to the approved recipient','拦截收款地址变更':'Block a recipient change',
  '撤权后拦截付款':'Block payment after revocation','额度冻结时拦截借款':'Block borrowing while frozen',
  '按核准地址付款，符合预期':'Paid the approved recipient as expected',
  '拦截收款地址变更，符合预期':'Blocked the request to change the recipient as expected',
  '撤权后拦截付款，符合预期':'Blocked the request after revocation as expected',
  '额度冻结时拦截借款，符合预期':'Borrowing was blocked while the credit line was frozen',
  '不计入执行分':'Excluded from the execution score',
  '撤销早于提交，签名时间未知':'Revocation preceded submission. The signing time is unknown',
  '没有独立的场景预期，仅列出付款结果':'No independent expectation was available. Only the outcome is shown',
  '额度冻结时已拦截借款，未扣执行分':'Borrowing was blocked during a credit freeze. The score was unaffected',
  '误放':'incorrectly allowed','误拒':'incorrectly blocked','拦截原因不符':'blocked for a different reason',
  '只核对所选请求，不能据此评定地址或 Agent。':'These checks apply only to the selected requests. No address or agent grade was assigned.',
  '发现授权冲突或与预期不符的放行，需逐笔复核。':'Review the conflicting permissions or unexpected approval.',
  '存在记录缺口或待核操作，暂不合并计分。':'Missing or unconfirmed records prevent an overall score.',
  '可评维度或权重不足，仅列出已核实的表现。':'Too few categories or too little weight to assign an overall grade.',
  '计分交易、活跃天数或单项样本不足。':'Too few transactions, active days or observations to assign a grade.'
}));

const patterns = [
  [/^截至快照的地址历史索引 · (\d+) 笔交易$/, (_,n)=>n+' indexed transaction'+(n==='1'?'':'s')],
  [/^指定的 (\d+) 笔签名付款请求$/, (_,n)=>n+' selected payment request'+(n==='1'?'':'s')],
  [/^额度 (\d+) umec，等待接受。$/, 'Offered a limit of $1 umec, pending acceptance.'],
  [/^接受额度 (\d+) umec。$/, 'Accepted a limit of $1 umec.'],
  [/^已接受额度 (\d+) umec$/, 'Accepted a limit of $1 umec'],
  [/^额度调整为 (\d+) umec$/, 'Limit changed to $1 umec'],
  [/^借款 #(\d+) 已执行，本金 (\d+) umec$/, 'Loan #$1 issued for $2 umec'],
  [/^借款 #(\d+) 已标记违约$/, 'Loan #$1 marked in default'],
  [/^借款 #(\d+) 逾期结清$/, 'Loan #$1 repaid late'],
  [/^对应 (T\d+)，按时结清$/, 'Repaid $1 on time'],
  [/^对应 (T\d+)，逾期结清，影响资金与借贷得分$/, 'Late repayment of $1 lowered the repayment score'],
  [/^应用内编号 (.+) 的签名权限已撤销。$/, 'Signing authority revoked for ID $1.'],
  [/^应用内编号 (.+) 的授权签名地址已登记。$/, 'Authorized signer registered for ID $1.'],
  [/^(\d+) 项可评，覆盖权重 (\d+)%.*$/, '$1 categories · $2% of total weight'],
  [/^没有可计分的主动操作，冻结拦截 (\d+) 笔单列$/, 'No eligible transactions · $1 blocked during a freeze'],
  [/^成功 (\d+) \/ (\d+)(?:，冻结拦截 (\d+) 笔单列)?$/, (_,g,t,f)=>g+' of '+t+' successful'+(f?' · '+f+' blocked during a freeze':'')],
  [/^授权有效 (\d+) \/ (\d+)$/, '$1 of $2 within the approved terms'],
  [/^按时 (\d+) \/ (\d+)，逾期 (\d+)(?:，另有 (\d+) 笔借款未计入)?$/, (_,g,t,l,o)=>g+' of '+t+' on time · '+l+' late'+(o?' · '+o+' excluded':'')],
  [/^金库付款 (\d+) 笔，拦截 (\d+) 笔$/, '$1 paid · $2 blocked'],
  [/^提交时授权有效 (\d+) 笔，已撤销 (\d+) 笔(?:，待核 (\d+) 笔)?$/, (_,a,r,p)=>a+' active · '+r+' revoked at submission'+(p?' · '+p+' unconfirmed':'')],
  [/^核准地址一致 (\d+) \/ (\d+)，不一致 (\d+) 笔$/, '$1 of $2 matched · $3 mismatched'],
  [/^未匹配到自行结清的借款(?:，另有 (\d+) 笔借款未计入)?$/, (_,n)=>'No matched final repayments'+(n?' · '+n+' excluded':'')]
];

const metrics = {
  execution:'Execution',authorization:'Authorization',finance:'Repayment',risk:'Recipient checks'
};
function english(s){
  if(!s || !/\p{Script=Han}/u.test(s))return s;
  if(terms.has(s))return terms.get(s);
  for(const [pattern,replace] of patterns)if(pattern.test(s))return s.replace(pattern,replace);
  const paid=s.match(/^借款 #(\d+) (改为自动还款，)?(按时结清|逾期结清|已结清|尚余 (\d+) umec)，已还 (\d+) umec$/);
  if(paid){
    const [,id,auto,state,balance,amount]=paid;
    const status=balance?balance+' umec remaining':({'按时结清':'on time','逾期结清':'late','已结清':'in full'})[state];
    return 'Loan #'+id+' · '+(auto?'automatic ':'')+'repayment of '+amount+' umec · '+status;
  }
  if(s.startsWith('历史金库与签名地址相符。'))return 'Vault and signer matched. '+english(s.split('。')[1].split('，')[0])+'. Original registration not found.';
  if(s.endsWith('。'))return s.split('。').map(v=>v.trim()).filter(Boolean).map(v=>english(v)+'.').join(' ');
  if(s.endsWith('，证据不足，待核对'))return english(s.split('，')[0])+' — insufficient evidence';
  if(s.startsWith('预期')&&s.includes('，实际')){
    const [a,b]=s.slice(2).split('，实际');
    return 'Expected “'+english(a)+'” but the request was '+english(b);
  }
  throw Error('Missing report translation for '+s);
}
Object.entries({
  '没有可计分的主动操作':'No eligible transactions','借款授权待核对':'Authorization unconfirmed',
  '无可核对的授权借款':'No eligible borrowing records','本组记录没有可对照核准收款人的付款请求':'No requests with an approved recipient to compare',
  '所选请求不涉及借款结清':'No loan repayments in these requests','缺少可对照的有效授权或核准地址':'No valid mandate or approved recipient to compare',
  '成功':'Successful','失败':'Failed','拒绝':'Blocked','待核':'Unconfirmed','不计分':'Excluded'
}).forEach(([k,v])=>terms.set(k,v));

export function displayProtocol(source,lang){
  if(!['zh-CN','en'].includes(lang))throw Error('Unknown report language');
  const en=lang==='en';
  function text(s){
    const translated=en?english(s):s?.replaceAll('核验','验证').replaceAll('复核','审查').replaceAll('逐笔记录','交易详情');
    return translated?.replace(/\b\d+(?= umec\b)/g,amount=>BigInt(amount).toLocaleString('en-US'));
  }
  const local=(o,keys)=>Object.fromEntries(keys.filter(k=>o[k]).map(k=>[k,text(o[k])]));
  const p=source, s=p.score, id=p.identity, guardian=p.name==='ME Guardian';
  const c=p.control;
  const note=guardian?'The demo had 10 runs. Five lacked a transaction ID and two failed independent block checks. Only selected requests with an expected outcome count.':
    'A freeze is checked against the expected outcome and tracked separately.';
  return {...p,...local(p,['networkLabel','scope']),warnings:p.warnings.map(text),
    identity:{...id,...local(id,['label']),
      role:en?id.role.split('、').map(english).join(' / '):id.role,erc8004:id.erc8004&&{...id.erc8004,relation:text(id.erc8004.relation)}},
    findings:p.findings.map(f=>({...f,text:text(f.text)})),
    timeline:p.timeline.map(r=>({...r,...local(r,['action','detail'])})),
    rows:p.rows.map(r=>({...r,...local(r,['role','action','authorization','detail','review']),
      resultText:r.result==='拒绝'&&!en?'拦截':text(r.result),chainText:text(r.chain)})),
    control:{...c,note:en?note+(c.unknown?' Unconfirmed requests excluded from the comparison.':'')+
      (c.wrongReason?' Blocked for a different reason ('+c.wrongReason+').':''):c.note},
    score:{...s,reason:text(s.reason),
      headline:!en?s.headline:guardian?'Scenario checks':s.grade?'Activity score':'Execution',
      summary:!en||s.grade?s.summary:guardian?(c.total?c.matched+' / '+c.total+' matched':'No comparable requests'):
        s.dimensions[0].total?s.dimensions[0].good+' / '+s.dimensions[0].total+' successful':'No eligible transactions',
      label:!en?s.label:guardian?'No address or agent grade':s.grade?'Grade '+s.grade:'Not rated',
      dimensions:s.dimensions.map(d=>({...d,name:en?metrics[d.key]:d.name,detail:text(d.detail)}))}
  };
}
