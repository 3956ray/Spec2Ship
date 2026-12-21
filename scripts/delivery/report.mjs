import {renderProtocol} from './protocol-view.mjs';
import {format as protocolFormat} from '../../src/passport/protocol/index.mjs';
import {scoreView} from './score.mjs';
import {inspect,names,outcomes} from './freeze.mjs';
import {readFileSync} from 'node:fs';

const css=readFileSync(new URL('report.css',import.meta.url),'utf8');
const styles=readFileSync(new URL('assessment.css',import.meta.url),'utf8');
const interactive=readFileSync(new URL('ledger.js',import.meta.url),'utf8');
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const n=x=>x.toLocaleString('en-US');
const utc=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC';
const utcShort=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')+' UTC';
const shortId=s=>s.length>18?s.slice(0,10)+'…'+s.slice(-6):s;
const line=(a,b)=>`<div class="line"><span>${esc(a)}</span><b>${esc(b)}</b></div>`;

function fmtCoin(c){
  const amt=BigInt(c.amount);
  if(c.denom==='umec'&&amt>=10000n){
    const whole=amt/1000000n;
    const frac=(amt%1000000n).toString().padStart(6,'0').replace(/0+$/,'');
    return `${whole.toLocaleString('en-US')}${frac?'.'+frac:''} MEC（${amt.toLocaleString('en-US')} umec）`;
  }
  return `${amt.toLocaleString('en-US')} ${c.denom}`;
}
const fmtAmounts=list=>list.map(fmtCoin).join(' / ');

function describeGaps(c,unreadable){
  const parts=[];
  if(c.missingHeights.length)parts.push(`有 ${n(c.missingHeights.length)} 个区块未能取得`);
  if(c.gaps.length||unreadable)parts.push(`${c.gaps.length?`${n(c.gaps.length)} 类历史检索`:'历史检索'}共出现 ${n(unreadable)} 处读取异常`);
  if(c.unresolved.length)parts.push(`另有 ${n(c.unresolved.length)} 笔交易未能确认归属`);
  return parts.length?parts.join('，'):'部分历史记录未能完整读取';
}

export function render(model,print=false,view){
  const {rows,src,counts,unreadable}=inspect(model);
  if(model.format===protocolFormat)return renderProtocol(model,print,view);
  const {activity:r,subject,revision,network,reportId,check}=model,c=r.coverage;
  const a=model.assessment;
  const passive=a?a.rows.filter(x=>x.kind==='passive').length:0;
  const active=a?a.rows.filter(x=>x.kind==='active').length:0;
  const unresolved=a?rows.length-active-passive:0;
  const linked=a?a.rows.filter(x=>x.agent).length:0;
  const hasAgent=Boolean(a&&(linked>0||a.proofSha256||a.agents.length));
  const batchRow=rows.find(x=>(x.outputs?.length??0)>1);
  const batchMax=rows.reduce((m,x)=>Math.max(m,x.outputs?.length??0),0);

  const scoring=model.scoring;
  const scoreCtx={
    matchedTransactions:c.matchedTransactions,
    passive,
    unresolved,
    batchMax,
    partial:c.partial,
    synthetic:Boolean(r.synthetic)
  };
  const score=scoreView(scoring,print,scoreCtx);

  const index=c.mode==='index';
  const period=(c.fromDate||c.throughDate)
    ? (c.fromDate||'起始')+' 至 '+(c.throughDate||'快照')+' UTC'
    : index?'全部历史记录':(c.fromHeight===c.throughHeight?`区块 ${n(c.fromHeight)}`:`区块 ${n(c.fromHeight)} – ${n(c.throughHeight)}`);
  const status=c.partial?'部分结果':r.synthetic?'合成演练':index?'历史检索':'指定区块';
  const chain=r.synthetic?'合成演练 · 非真实交易':network==='me-chain'?'ME Hub 主网':'ME Hub 测试网';
  const edition=r.synthetic?'合成演练':model.purpose==='pilot'?'机构试点':'本地试阅';
  const completeness=r.synthetic?'本地模拟演练数据':c.partial?'部分覆盖（存在缺失）':'当前查询范围已读完';

  const activeTotal=scoring?scoring.address.total:active;
  const activeSuccess=scoring?scoring.address.successes:rows.filter((_,i)=>a?.rows[i]?.kind==='active'&&rows[i].outcome==='confirmed').length;
  const activeFail=scoring?scoring.address.failures:rows.filter((_,i)=>a?.rows[i]?.kind==='active'&&rows[i].outcome==='failed').length;
  const activePending=scoring?scoring.address.transactions.pending.length:0;

  // Dynamic plain-Chinese summary for business readers
  const groupsSorted=[...(a?.groups??[])].sort((x,y)=>(y.confirmed+y.failed+y.unknown)-(x.confirmed+x.failed+x.unknown));
  const groupSummary=groupsSorted.map(g=>`${g.action} ${g.confirmed+g.failed+g.unknown} 笔`).join('、');
  const allStaking=groupsSorted.length>0&&groupsSorted.every(g=>g.category==='staking');
  const attestedRows=a?rows.filter((_,i)=>a.rows[i]?.agent):[];
  const attestedIds=attestedRows.map(x=>x.id).join('、');
  const agentNames=a?a.agents.map(x=>x.agent).join('、'):'';

  let leadMain='', leadNote='';
  const prefix=`${r.synthetic?'【合成演练 · 非真实交易】':''}截至 ${utcShort(r.cutoffTime)}，`;
  if(c.matchedTransactions===0){
    leadMain=`${prefix}在当前查询范围内未查到该地址的相关交易记录，因此暂无执行分。`;
    leadNote='提示：未查到记录不能证明该地址从未发生过交易；零命中不能证明没有其他链上或链下行为。';
  }else if(activeTotal===0&&activePending===0){
    leadMain=`${prefix}共查到该地址的 ${n(c.matchedTransactions)} 笔${r.synthetic?'模拟':''}交易，全部为${passive===rows.length?'收款记录':'不计分记录'}，未查到可计分的主动发起交易，因此暂无执行分。`;
    leadNote='说明：无执行分不代表 0 分，也不能证明该地址从未主动交易。零命中不能证明没有其他行为。';
  }else if(batchMax>1&&c.matchedTransactions===1&&batchRow){
    const amtText=batchRow.amounts.length?`（合计 ${fmtAmounts(batchRow.amounts)}）`:'';
    const scorePart=scoring
      ? `按“同一笔交易只计 1 次”规则，当前执行分为 ${scoring.address.points}/100；评级至少需要 ${scoring.policy.minTransactions} 笔主动交易，目前仅 1 笔，暂不评级。`
      : '';
    leadMain=`${prefix}在区块 ${n(c.fromHeight)} 查到该地址主动发起 1 笔${batchRow.action}，内含 ${n(batchMax)} 项收款明细${amtText}，执行${activeFail?'失败':'成功'}。${scorePart}`;
    leadNote=`说明：${n(batchMax)} 项明细属于同一笔交易，不代表 ${n(batchMax)} 次独立成功，也未合并去重收款人。执行分仅描述已确认的主动操作，不代表信用或履约能力。`;
  }else{
    const actionLabel=allStaking?'主动发起的质押相关操作':'主动发起的操作';
    const breakdown=groupSummary?`（${groupSummary}）`:'';
    const outcomeDesc=activeFail===0&&activePending===0
      ? '全部执行成功'
      : `其中 ${n(activeSuccess)} 笔成功${activeFail?`、${n(activeFail)} 笔失败`:''}${activePending?`、${n(activePending)} 笔待核`:''}`;
    const excludedParts=[];
    if(passive)excludedParts.push(`${n(passive)} 笔为收款记录`);
    if(unresolved)excludedParts.push(`${n(unresolved)} 条角色待核`);
    const excludedText=excludedParts.length?`，另有 ${excludedParts.join('、')}不计入评分`:'';
    const scoreText=scoring
      ? (scoring.address.grade
        ? `；当前执行分 ${scoring.address.points}/100（${scoring.address.label}）。`
        : `；当前执行分 ${scoring.address.points??'—'}/100，因可判定主动交易不足 ${scoring.policy.minTransactions} 笔，暂不评级。`)
      : '。';
    leadMain=`${prefix}共查到该地址的 ${n(c.matchedTransactions)} 笔${r.synthetic?'模拟':''}交易：其中 ${n(activeTotal)} 笔为${actionLabel}${breakdown}，${outcomeDesc}${excludedText}${scoreText}`;
    if(c.partial){
      const labelRef=scoring?.address.grade?`${scoring.address.points}/100 与 ${scoring.address.label}`:'当前执行分';
      leadNote=`重要提示：部分历史记录未能读取，实际历史中可能还有其他交易。${labelRef}仅描述已确认的这 ${n(activeTotal)} 笔主动操作，不能代表信用、偿付或履约能力。`;
    }else if(hasAgent&&linked>0){
      leadNote=`Agent 归因范围：仅 ${attestedIds} 有外部授权与独立见证，表明由 ${agentNames} 操作（独立见证 ${linked} 条操作）；其余记录仅归属该地址，不能推断由同一 Agent 发起。`;
    }else{
      leadNote='说明：执行分仅反映观察范围内已确认的主动操作结果，不能代表地址持有人的信用、偿付或履约能力。';
    }
  }

  const metric3=batchMax>1
    ? [batchMax,'单笔付款明细']
    : [passive+unresolved, passive&&!unresolved?'不计分收款':'不计分记录'];

  const head=`<header><b><i>S2</i> Spec2Ship　/　Risk Passport</b><span class="edition-pill" data-synthetic="${Boolean(r.synthetic)}">${edition}　·　修订 ${revision}</span></header>`;
  const warn=c.partial
    ? `<div class="notice partial"><strong>部分结果 · 历史记录不完整</strong><span>${describeGaps(c,unreadable)}，可能还有其他未收录交易。异常次数可能重复指向同一笔交易，不等于漏掉的交易笔数。</span></div>`
    : r.synthetic
      ? `<div class="notice partial"><strong>合成演练 · 非真实交易</strong><span>本报告使用本地模拟数据与演练见证，用于展示报告结构与核验方式，不对应真实链上资产或交易。</span></div>`
      : '';

  const hero=`<section class="hero"><div><h1>链上行为报告</h1><small class="scope-line"><em data-synthetic="${Boolean(r.synthetic)}"></em>${chain}　/　${esc(period)}</small>
    <p class="lead">${esc(leadMain)}</p>
    <p class="lead-note">${esc(leadNote)}</p>
    <div class="metrics">${[[c.matchedTransactions,'已查到交易'],[activeTotal,'主动计分交易'],metric3].map(([v,k])=>`<div><strong>${n(v)}</strong>${k}</div>`).join('')}</div></div>
    <aside${a&&!print?' class="passport"':''}><small>RISK PASSPORT　/　${r.synthetic?'演练档案':'ME HUB'}</small><h2>观察地址</h2><code>${esc(subject.value)}</code>${score.card}
    ${line('数据截至',utc(r.cutoffTime))}${line('区块范围',c.fromHeight===c.throughHeight?n(c.fromHeight):n(c.fromHeight)+' – '+n(c.throughHeight))}${line('记录完整度',completeness)}</aside></section>`;

  const boundary=hasAgent?`<div class="subject-boundary"><div class="boundary-card"><span class="boundary-label">地址记录构成</span><p>主动 ${n(active)} 条　收款等被动 ${n(passive)} 条${unresolved?`　待核 ${n(unresolved)} 条`:''}</p></div>
    <div class="boundary-card"><span class="boundary-label">Agent 独立见证</span><p>${linked?`仅 ${esc(attestedIds)} 经独立见证属 ${esc(agentNames)}（${linked} 条）`:'无符合条件的独立见证记录'}</p></div></div>`:'';

  const stats=`<div class="stats"><b>已查到记录的执行结果</b><span>执行成功　${n(counts.confirmed)}</span><span>执行失败　${n(counts.failed)}</span><span>结果待核　${n(counts.unknown)}</span></div>`;
  const table=`<h2>行为分类汇总</h2><table><thead><tr><th>业务类别</th><th>交易笔数</th><th>执行成功</th><th>执行失败</th><th>结果待核</th></tr></thead><tbody>${Object.entries(names).map(([key,label])=>{
    const part=rows.filter(x=>x.category===key);
    const txN=new Set(part.map(x=>x.txHash)).size;
    return `<tr><td>${print?label:`<button type="button" data-kind="${key}">${label} ↗</button>`}</td><td data-zero="${txN===0}">${txN}</td>${Object.keys(outcomes).map(o=>{const cnt=part.filter(x=>x.outcome===o).length;return `<td data-zero="${cnt===0}">${cnt}</td>`;}).join('')}</tr>`;
  }).join('')}</tbody></table><p class="note">交易笔数按交易哈希去重；单笔交易可能包含多项操作。仅反映已查到的链上操作，未评估主体身份、信用或履约能力。</p>`;

  // Business-friendly Page 2 & Scope explanation (no raw query keys, IPs, hashes, or version strings)
  const sourcePlain=r.synthetic
    ? '本报告为本地合成演练样本，未连接真实链上节点，所有交易与见证记录均为模拟生成。'
    : check.status==='single'
      ? `数据读取自 ME Hub 公开链上历史记录（目前仅来自单一数据来源，尚未经第二独立节点交叉核对），截至 ${utc(r.cutoffTime)}，覆盖${period}（区块 ${n(c.fromHeight)} 至 ${n(c.throughHeight)}）。${index?'查询通过链上事件目录定位相关交易，并未逐块扫描全链。':'查询已完整读取指定区块内的全部交易。'}`
      : `数据读取自 ME Hub 公开链上记录，并已与第二数据来源对照核验 ${n(check.checked.length)} 个区块${check.unavailable.length?`（另有 ${n(check.unavailable.length)} 个区块暂未能复核）`:''}，截至 ${utc(r.cutoffTime)}。`;

  const gapPlain=c.partial
    ? `<div class="guide-box warn"><strong>历史记录不完整，请勿视为全量历史</strong>
      <p>${describeGaps(c,unreadable)}。早期记录在不同检索方式下可能重复报错，因此异常次数不能理解为漏掉的交易笔数，也无法推断未读到的交易是成功还是失败。</p>
      <p>对结论的影响：本报告的分数与统计仅覆盖已确认读到的记录。如用于关键风控或合作判断，请结合对方提供的交易编号与业务时间另行核查。</p></div>`
    : r.synthetic
      ? `<div class="guide-box"><p>本演练样本包含 ${n(c.matchedTransactions)} 笔模拟交易，${hasAgent?'用于演示“地址整体记录”与“经独立见证的 Agent 操作”如何分开展示。真实场景若遇历史缺口，将暂停独立见证归属。':'用于演示链上行为报告的阅读结构与离线核验流程，不对应真实链上交易。'}</p></div>`
      : `<div class="guide-box"><p>在当前查询范围内未遇到读取中断。但事件检索仍可能遗漏未建索引的早期记录、合约内部调用或链下结算；未查到记录不能证明该地址从未发生过相关行为。</p></div>`;

  const businessGuide=`<h2>数据来源与使用说明</h2>
    <div class="guide-grid">
      <div class="guide-card">
        <h3>1. 数据从哪里来、覆盖了什么</h3>
        <p>${esc(sourcePlain)}</p>
        <p>本次共读取 ${n(c.blocksRead)} 个相关区块，确认与该地址相关的交易 ${n(c.matchedTransactions)} 笔（其中主动计分 ${n(activeTotal)} 笔${passive?`、不计分收款 ${n(passive)} 笔`:''}${batchMax>1?`，单笔含 ${n(batchMax)} 项付款明细`:''}）。</p>
      </div>
      <div class="guide-card">
        <h3>2. 哪些记录可能遗漏、有什么影响</h3>
        ${gapPlain}
      </div>
      <div class="guide-card">
        <h3>3. 如何自行核对原交易与配套文件</h3>
        <ol class="steps">
          <li><strong>核对链上原交易：</strong>在${print?'后页《逐笔交易索引》':'「逐笔证据」页签'}找到目标编号（如 T01、T02），${r.synthetic?'查看模拟记录详情（演练无链上外链）。':'点击“查看原交易”即可跳转区块浏览器对照时间、动作与结果。'}</li>
          <li><strong>核对 PDF 与网页是否配套：</strong>${print?'打开随附的同名网页文件（指定地址风险护照.html），进入「范围与核验」页签，选择本 PDF 原件进行本机离线核对。':'在本页签上方的“核对配套 PDF 原件”处选择随附 PDF，即可离线确认两份文件配套且未被篡改。'}</li>
          <li><strong>单独确认报告是否已更新：</strong>离线核对仅能确认文件本身未被修改，<strong>无法得知签发后是否有更正或撤销</strong>。如需确认最新状态与签发方身份，请通过独立渠道向签发机构核实报告编号。</li>
        </ol>
      </div>
    </div>
    <h3>报告基本信息</h3>
    ${line('报告编号',reportId)}
    ${line('报告性质',`${edition} · 修订 ${revision}`)}
    ${line('生成时间',utc(model.preparedAt))}
    ${line('签发地址',shortId(model.issuer))}
    ${print?'<p class="note">如需查看节点来源、精确检索记录、规则版本或导出原始证据，请打开配套网页版，在「范围与核验」中展开“技术核验详情”。</p>':''}`;

  // Collapsible technical verification details (HTML only, inside <details>)
  const techSource=r.synthetic?'模拟数据':check.status==='single'?'单节点观测':`第二来源匹配 ${check.checked.length} 块，未能复核 ${check.unavailable.length} 块`;
  const techGap=`索引缺口 ${c.gaps.length}　不可读位置 ${unreadable}　缺失区块 ${c.missingHeights.length}　未归属交易 ${c.unresolved.length}`;
  const techDetails=`<details class="tech-details"><summary>技术核验详情（检索接口、精确缺口、规则版本与原始证据）</summary>
    <div class="tech-body">
      ${line('报告编号',reportId)}
      ${line('冻结时间 UTC',utc(model.preparedAt))}
      ${line('数据来源',src.sourceOrigin)}
      ${line('第二来源',check.origin??'未配置')}
      ${line('来源对照',techSource)}
      ${line('已读交易 / 消息',n(c.transactionsRead)+' / '+n(c.messagesRead))}
      ${line('分类规则',model.ruleVersion)}
      ${a?line('评估规则',a.version):''}
      ${scoring?line('评分规则',scoring.policy.version):''}
      <p id="receipt-times" class="note"></p>
      <h3>精确覆盖与缺口诊断</h3>
      <p class="note">${techGap}</p>
      ${(src.discovery?.indexes??[]).map(i=>line(i.key,(i.complete?'已读完':(i.gap||'有缺口'))+' · '+i.pages.length+' 页 · '+(i.unreadable?.length??0)+' 个不可读位置')).join('')}
      ${c.missingHeights.length?line('缺失高度',c.missingHeights.join('、')):''}
      <h3>密码学摘要与签发地址</h3>
      <p>采集证据 SHA-256</p><code>${esc(r.sources[0].sha256)}</code>
      <p>完整签发地址</p><code>${esc(model.issuer)}</code>
      ${a?.proofSha256?`<p>Agent 见证声明 SHA-256</p><code>${esc(a.proofSha256)}</code>`:''}
      <div class="tech-actions"><button id="save" type="button">导出原始证据 JSON ↓</button></div>
      <pre id="provenance"></pre>
    </div></details>`;

  const title=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>链上行为报告 · ${esc(reportId)}</title><style>${css}${a&&!print?styles:''}</style></head>`;

  if(print){
    const pages=[warn+hero+stats+table, businessGuide];
    if(a){
      for(let j=0;j<Math.max(1,a.groups.length);j+=6){
        const groups=a.groups.slice(j,j+6);
        const agentPdf=hasAgent
          ? `<h3>Agent 独立见证范围</h3>
             ${line('独立见证记录',linked?`独立见证 ${linked} 条操作（${agentNames}：${attestedIds}）`:'无符合条件的独立见证记录')}
             <p class="note">仅经外部授权与独立见证确认的操作归属对应 Agent；该地址上的其余记录仍归属地址整体，不能推断由同一 Agent 发起。独立见证不代表独占控制、信用或履约能力。</p>`
          : '';
        const nonScoredLine=(passive||unresolved)
          ? line('不计分记录',[passive?`被动收款 ${passive} 笔`:'',unresolved?`角色待核 ${unresolved} 条`:''].filter(Boolean).join(' · '))
          : '';
        pages.push('<h2>评分依据与主动操作明细</h2>'+(c.partial?warn:'')+score.detail+nonScoredLine+
          '<h3>按操作类型统计</h3>'+
          (groups.length
            ? groups.map(g=>line(`${g.action} · ${g.role}`,g.rate===null?`待核 ${g.unknown} 笔`:`成功 ${g.confirmed} 笔 · 失败 ${g.failed} 笔${g.unknown?` · 待核 ${g.unknown} 笔`:''}（${(100*g.rate).toFixed(0)}%）`)).join('')
            : `<p class="note">本次未查到该地址主动发起的操作记录。${passive?`已查到的 ${passive} 笔收款为被动接收，不计入主动执行分。`:''}</p>`)+
          agentPdf+
          '<p class="note">以上明细均可在后页《逐笔交易索引》及配套网页版中按编号逐条核对原交易。</p>');
      }
    }
    const perPage=12;
    for(let i=0;i<rows.length;i+=perPage){
      const chunk=rows.slice(i,i+perPage);
      const hint=r.synthetic
        ? '合成演练数据，无对应链上交易。可在配套网页版按编号查看详情。'
        : network==='me-chain'
          ? '点击右侧“查看原交易”可直接在区块浏览器核对链上记录；也可在配套网页版按编号检索。'
          : '测试网记录请在配套网页版按编号查看详情。';
      pages.push(`<h2>逐笔交易索引　${chunk[0].id} – ${chunk.at(-1).id}</h2><p class="note">${hint}</p>`+
        chunk.map((row,idx)=>{
          const rowA=a?.rows[i+idx];
          const short=row.txHash.slice(0,10)+'…'+row.txHash.slice(-6);
          const link=!r.synthetic&&network==='me-chain'
            ? `<a href="https://explorer.mec.me/en-US/transactions/${row.txHash}?netType=hub">查看原交易 ↗</a>`
            : `<span class="entry-ref">${short}</span>`;
          const outcomeWord=row.outcome==='confirmed'?(rowA?.kind==='passive'?'已确认':'执行成功'):outcomes[row.outcome];
          const scoreTag=rowA?.kind==='passive'?' · 不计分':rowA?.kind==='unresolved'?' · 角色待核':'';
          const batch=row.outputs?.length>1 ? ` · 含 ${n(row.outputs.length)} 项付款明细（#${row.outputs[0].outputIndex}–#${row.outputs.at(-1).outputIndex}）` : '';
          const agentTag=rowA?.agent ? ` · ${esc(rowA.agent)} 独立见证` : '';
          const amount=fmtAmounts(row.amounts);
          return `<div class="entry"><div><b>${row.id}　${esc(row.action)}　<span class="entry-meta">${esc(row.roles.join('、'))} · ${outcomeWord}${scoreTag}</span></b>${link}</div><div><span>${utc(row.time)} · 区块 ${n(row.height)}${batch}${agentTag}</span><span>${esc(amount.length>42?'多币种详见网页版':amount||names[row.category])}</span></div></div>`;
        }).join(''));
    }
    return title+'<body class="print">'+pages.map((page,i)=>`<article>${head}${page}<footer><span>${esc(reportId)} · ${status}</span><b>${i+1} / ${pages.length}</b></footer></article>`).join('')+'</body></html>';
  }

  return title+`<body><a class="skip-link" href="#main-content">跳至正文</a>${head}${warn}<main id="main-content">${hero}${boundary}${stats}
    <nav aria-label="报告视图"><div class="tab-rail" role="tablist" aria-label="报告视图"><button type="button" role="tab" id="tab-overview" aria-controls="overview" aria-selected="true" tabindex="0" data-tab="overview">概览</button>${a?'<button type="button" role="tab" id="tab-assessment" aria-controls="assessment" aria-selected="false" tabindex="-1" data-tab="assessment">行为评估</button>':''}<button type="button" role="tab" id="tab-ledger" aria-controls="ledger" aria-selected="false" tabindex="-1" data-tab="ledger">逐笔证据</button><button type="button" role="tab" id="tab-scope" aria-controls="scope" aria-selected="false" tabindex="-1" data-tab="scope">范围与核验</button></div><a class="pdf-link" href="指定地址风险护照.pdf" target="_blank" rel="noopener">查看 PDF ↗</a></nav>
    <section id="overview" role="tabpanel" aria-labelledby="tab-overview">${table}</section>
    ${a?`<section id="assessment" role="tabpanel" aria-labelledby="tab-assessment" hidden>
      <div class="review-title"><h2>评分依据与主动操作</h2>${hasAgent?'<select id="actor" aria-label="评估对象"><option value="">整个地址</option><option value="*">仅看已见证 Agent 操作</option></select>':''}</div>
      ${scoring?'<div id="score-detail">'+score.detail+'</div>'+(hasAgent?'<div id="agent-score" hidden></div>':''):''}
      <p id="basis"></p><div id="group-list"></div><div id="exclusions"></div>
      <p class="note">点击任一操作类型或下方不计分类别，可直接跳转到「逐笔证据」查看对应交易。</p>
      ${hasAgent?`<details class="tech-details"><summary>如何核实 Agent 独立见证</summary><div class="tech-body"><p>仅当外部授权方与独立见证方分别签名，且与本次快照、授权有效区块区间及逐条操作内容完全一致时，才计入对应 Agent 视图。共享地址上的其余记录仍保留在地址整体统计中，不能推断由同一 Agent 发起。</p>
      <p>离线核对文件仅确认报告未被篡改；如需独立复核 Agent 归因，请另行通过外部渠道确认授权方与见证方公钥。</p></div></details>`:''}
      <details class="tech-details"><summary>技术核验详情（评估规则与数据导出）</summary><div class="tech-body">
        ${line('评估规则',a.version)}${scoring?line('评分规则',scoring.policy.version):''}
        <button id="assessment-save" type="button">导出评估 JSON ↓</button>
      </div></details></section>`:''}
    <section id="ledger" role="tabpanel" aria-labelledby="tab-ledger" hidden><h2>逐笔证据</h2>
    ${a?'<p id="segment" hidden></p>':''}
    <div class="tools"><select id="category" aria-label="行为类别"><option value="">全部行为</option>${Object.entries(names).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select>
    <input id="search" type="search" aria-label="检索证据" placeholder="输入编号（如 T02）、动作、地址、#299 或交易哈希"><button id="reset" type="button">清空</button></div>
    <p id="count" role="status" aria-live="polite"></p><div id="list"></div><div id="pager"></div></section>
    <section id="scope" role="tabpanel" aria-labelledby="tab-scope" hidden><!--SIGNATURE_PANEL-->${businessGuide}${techDetails}</section></main>
    <footer><span>${r.synthetic?`${esc(reportId)}　·　${chain}`:`${esc(reportId)}　·　${edition}　·　${chain}`}</span><span class="footer-tag">离线核验副本</span></footer>
    <script>${interactive}</script></body></html>`;
}
