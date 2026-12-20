// Loaded inline before the receipt bundle. Read exactly the signed report bytes.
window.showPassport = function(bundle) {
  const decode=b64=>Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  const parse=b64=>JSON.parse(new TextDecoder().decode(decode(b64)));
  const model=parse(bundle.data), r=model.activity, src=parse(model.evidence);
  const get=id=>document.getElementById(id);
  const el=(tag,label)=>{const node=document.createElement(tag);node.textContent=label;return node};
  const btn=(label,click,off=false)=>{const b=el('button',label);b.type='button';b.onclick=click;b.disabled=off;return b};
  const outcomes={confirmed:'已确认',failed:'执行失败',unknown:'结果待核'};
  const times=new Map(src.blocks.map(b=>[b.height,b.time]));
  const utc=t=>t?new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC':'';
  const utcShort=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')+' UTC';
  const fmtCoin=c=>{
    const amt=BigInt(c.amount);
    if(c.denom==='umec'&&amt>=10000n){
      const whole=amt/1000000n;
      const frac=(amt%1000000n).toString().padStart(6,'0').replace(/0+$/,'');
      return whole.toLocaleString('en-US')+(frac?'.'+frac:'')+' MEC（'+amt.toLocaleString('en-US')+' umec）';
    }
    return amt.toLocaleString('en-US')+' '+c.denom;
  };
  const fmt=coins=>coins.map(fmtCoin).join(' + ');
  const review=model.assessment;
  const hasAgent=Boolean(review&&(review.agents?.length||review.proofSha256||review.rows?.some(x=>x.agent)));
  let segment=null;
  function resetSegment(){
    segment=null;
    if(review&&get('segment'))get('segment').hidden=true;
  }
  if(review){
    const actor=get('actor');
    if(actor){
      for(const a of review.agents){
        const option=el('option','Agent · '+a.agent);
        option.value=a.agent;
        actor.append(option);
      }
    }
    const drill=(title,fn)=>{
      segment=fn;
      category.value='';search.value='';
      const seg=get('segment');
      if(seg){
        seg.hidden=false;
        seg.textContent='当前筛选：'+title+'　·　点击「清空」返回全部记录';
      }
      show();tab('ledger');
    };
    const scoring=model.scoring;
    if(scoring){
      const why=get('why-score');
      if(why)why.onclick=()=>{
        if(actor)actor.value='';
        update();tab('assessment');
        get('assessment')?.scrollIntoView({block:'start'});
      };
      const links=get('score-links');
      if(links){
        for(const [key,label] of [['confirmed','查看成功交易'],['failed','查看失败交易'],['pending','查看待核交易']]){
          const hashes=new Set(scoring.address.transactions[key]);
          if(hashes.size)links.append(btn(label+'（'+hashes.size+' 笔）↗',()=>
            drill('地址执行分 · '+label+' '+hashes.size+' 笔',x=>x.kind==='active'&&hashes.has(x.id.split('/')[0]))));
        }
      }
    }
    const update=()=>{
      const agent=actor?actor.value:'';
      if(scoring){
        if(get('score-detail'))get('score-detail').hidden=Boolean(agent);
        const panel=get('agent-score');
        if(panel){
          panel.hidden=!agent;
          const selected=scoring.agents.filter(s=>agent==='*'||s.agent===agent);
          panel.replaceChildren(...selected.map(s=>el('p',s.agent+' · 见证操作执行分　'+
            (s.points??'—')+' / 100　'+s.label+'　成功 '+s.successes+' / '+s.total+' 笔')));
          if(agent&&!selected.length)panel.append(el('p','无可归因的主动交易，Agent 暂不评分。'));
        }
      }
      const subset=agent?review.rows.filter(x=>x.agent&&(agent==='*'||x.agent===agent)):review.rows;
      const groups=agent?review.agents.filter(a=>agent==='*'||a.agent===agent).flatMap(a=>a.groups.map(g=>({...g,agent:a.agent}))):review.groups;
      const basis=agent?(subset.length?'仅列出经外部授权及独立见证确认的操作，其余记录仍归属地址整体。':
        review.partial?'部分历史未能读取，暂不展示 Agent 归因。':'缺少符合条件的逐笔证明，无法判断 Agent 的执行情况。'):
        '以下按主动操作类型统计成功与失败笔数；被动收款等不计分记录在下方单独列出。';
      const basisEl=get('basis');
      if(basisEl)basisEl.textContent=basis+'　'+subset.length+' / '+review.rows.length+' 条记录'+(review.partial?'　·　部分结果':'');
      const list=get('group-list');
      if(list){
        list.replaceChildren();
        if(!groups.length)list.append(el('p','没有可统计的主动操作。'));
        for(const g of groups){
          const title=(g.agent?g.agent+' · ':'')+g.action+' · '+g.role;
          const button=btn('',()=>drill(title,x=>x.kind==='active'&&x.action===g.action&&x.category===g.category&&
            x.role===g.role&&x.messageType===g.messageType&&(!g.agent||g.agent===x.agent)));
          button.className='review-row';
          const name=el('span',''),value=el('span','');
          name.append(el('b',title),el('small',g.agent?'经独立见证 · 计入该 Agent 统计':'地址主动发起 · 计入执行分'));
          value.append(el('b',g.rate===null?'待核 '+g.unknown+' 笔':'成功 '+g.confirmed+' 笔 · 失败 '+g.failed+' 笔'),
            el('small',(g.rate===null?'':'成功率 '+(100*g.rate).toFixed(0)+'% · ')+(g.unknown?'待核 '+g.unknown+' 笔 · ':'')+'查看明细 ↗'));
          button.append(name,value);list.append(button);
        }
      }
      const excluded=get('exclusions');
      if(excluded){
        excluded.replaceChildren();
        for(const [label,fn] of agent?[['未归入当前 Agent 的记录',x=>!x.agent||agent!=='*'&&x.agent!==agent]]:
          [['不计分：被动收款等',x=>x.kind==='passive'],['不计分：角色待核',x=>x.kind==='unresolved'],['不计分：主动结果待核',x=>x.kind==='active'&&x.outcome==='unknown']]){
          const count=review.rows.filter(fn).length;
          if(count)excluded.append(btn(label+'（'+count+' 条）↗',()=>drill(label,fn)));
        }
      }
    };
    if(actor)actor.onchange=update;
    update();
    const saveAssess=get('assessment-save');
    if(saveAssess)saveAssess.onclick=()=>{
      const a=el('a','');a.download='assessment.json';
      a.href=URL.createObjectURL(new Blob([JSON.stringify({reportId:model.reportId,revision:model.revision,
        coverage:r.coverage,assessment:review,scoring:model.scoring},null,2)],{type:'application/json'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
  }
  const records=r.activities.map((row,i)=>{
    const record=src.matches[i],id='T'+String(i+1).padStart(2,'0');
    const searchable=[id,row.txHash,row.height,row.action,row.messageType,...row.roles,outcomes[row.outcome],
      '消息 '+row.messageIndex,...row.amounts.map(c=>c.denom), record.sender,record.contract,
      record.message?.from_address, record.message?.to_address, record.inputs?.[0]?.address,
      JSON.stringify(record.fields),JSON.stringify(record.message)].join(' ').toLowerCase();
    return {row,id,record,searchable,assessment:review?.rows[i]};
  });
  const tabs=[...document.querySelectorAll('[data-tab]')];
  function tab(name) {
    tabs.forEach(b=>{
      const on=b.dataset.tab===name;
      b.setAttribute('aria-selected',String(on));
      b.setAttribute('tabindex',on?'0':'-1');
      if(get(b.dataset.tab))get(b.dataset.tab).hidden=!on;
    });
  }
  tabs.forEach((b,idx)=>{
    b.onclick=()=>tab(b.dataset.tab);
    b.onkeydown=e=>{
      if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;
      e.preventDefault?.();
      const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(idx+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
      tab(tabs[next].dataset.tab);
      tabs[next].focus?.();
    };
  });
  const search=get('search'),category=get('category');
  const size=50;
  function paginate(target,index,total,change){
    target.replaceChildren();
    if(total<=size)return;
    target.className='tools';
    target.append(btn('上一页',()=>change(index-1),index===0),
      el('span',(index+1)+' / '+Math.ceil(total/size)),btn('下一页',()=>change(index+1),(index+1)*size>=total));
  }
  function entry({id,row:a,record,outputs,assessment},expand){
    const d=el('details',''),s=el('summary',''),body=el('div','');
    body.className='tx-body';
    const outcomeWord=a.outcome==='confirmed'?(assessment?.kind==='passive'?'已确认':'执行成功'):outcomes[a.outcome];
    const scoreTag=assessment?.kind==='passive'?' · 不计分':assessment?.kind==='unresolved'?' · 角色待核':'';
    const badge=el('span',a.roles.join('、')+' · '+outcomeWord+scoreTag);
    badge.className='tx-badge';
    badge.dataset.outcome=a.outcome;
    if(assessment?.kind==='passive')badge.dataset.kind='passive';
    s.append(el('b',id+'　'+a.action),badge);
    body.append(el('p','时间：'+utc(times.get(a.height))+'　·　区块 '+Number(a.height).toLocaleString('en-US')));
    if(assessment){
      const kindText=assessment.kind==='active'?'主动操作（计入地址执行分）':
        assessment.kind==='passive'?'被动收款或被调用（不计入执行分）':'角色待核（暂不计入执行分）';
      body.append(el('p','性质与角色：'+a.roles.join('、')+' · '+kindText));
      if(hasAgent){
        const agentReasons={'outside-grant':'不在有效授权范围内','mismatch':'见证与操作不符','conflict':'多份证明冲突','partial':'资料不完整','unknown':'结果待核','no-proof':'无独立见证'};
        if(assessment.agent)body.append(el('p','Agent 见证：'+assessment.agent+'（外部授权与独立见证已匹配）'));
        else if(assessment.kind==='active')body.append(el('p','Agent 见证：'+(agentReasons[assessment.reason]||'无独立见证')+'（归入地址整体统计）'));
      }
    }
    if(a.amounts.length){
      const amt=el('b','本地址相关金额：'+fmt(a.amounts));
      amt.className='tx-amount';
      body.append(amt);
    }
    if(record.message?.from_address)body.append(el('p','付款地址：'+record.message.from_address),el('p','收款地址：'+record.message.to_address));
    if(record.inputs?.length===1)body.append(el('p','发起付款地址：'+record.inputs[0].address));
    if(!r.synthetic&&r.network==='me-chain'){
      const tx=el('a','查看原交易 ↗');
      tx.href='https://explorer.mec.me/en-US/transactions/'+a.txHash+'?netType=hub';
      tx.target='_blank';tx.rel='noopener noreferrer';
      body.append(el('p','链上核对：'),tx);
    }else if(r.synthetic){
      body.append(el('p','演练记录：本地模拟数据，无真实链上原交易链接。'));
    }else{
      body.append(el('p','链上核对：测试网交易，请展开下方技术核验详情查看交易哈希。'));
    }
    if(a.outputs){
      const box=el('div',''),rows=el('div',''),pager=el('div','');
      box.className='batch-box';rows.className='batch-list';
      box.append(el('h3','相关收款明细　'+outputs.length+' / '+a.outputs.length+(a.outcome==='confirmed'?'（已确认到账）':'（未确认到账）')),rows,pager);
      body.append(box);
      function showOutputs(i){
        rows.replaceChildren();
        for(const o of outputs.slice(i*size,i*size+size)){
          const item=el('div','');item.className='line';
          item.append(el('code','#'+o.outputIndex+'　'+o.address),el('b',fmt(o.coins)));
          rows.append(item);
        }
        paginate(pager,i,outputs.length,showOutputs);
      }
      showOutputs(0);
    }
    const raw=el('details','');raw.className='tech-details';
    raw.append(el('summary','技术核验详情（交易哈希、程序类型与原始回执）'));
    raw.ontoggle=()=>{
      if(raw.open&&!raw.querySelector('.tech-body')){
        const tb=el('div','');tb.className='tech-body';
        tb.append(
          el('p','交易哈希：'+a.txHash),
          el('p','精确时间：'+times.get(a.height)+'　·　区块 '+a.height+'　·　消息序号 '+a.messageIndex),
          el('p','程序类型：'+a.messageType+'　·　回执码 '+record.code),
          el('pre',JSON.stringify(record,null,2))
        );
        raw.append(tb);
      }
    };
    body.append(raw);
    d.append(s,body);d.open=expand;
    return d;
  }
  function show(i=0){
    const q=search.value.trim().toLowerCase();
    const hits=[];
    for(const rec of records){
      if(segment&&!segment(rec.assessment))continue;
      if(category.value&&category.value!==rec.row.category)continue;
      const whole=/^t\d+$/.test(q)?rec.id.toLowerCase()===q:rec.searchable.includes(q);
      const outputs=whole?rec.row.outputs:rec.row.outputs?.filter(o=>
        '#'+o.outputIndex===q||o.address.toLowerCase().includes(q));
      if(whole||outputs?.length)hits.push({...rec,outputs});
    }
    get('list').replaceChildren(...hits.slice(i*size,i*size+size).map(h=>entry(h,q!==''&&hits.length===1)));
    get('count').textContent=(hits.length?'匹配 '+hits.length+' 条记录':'没有匹配记录，请清空筛选或检查编号/地址/哈希')+'　/　共 '+records.length+' 条';
    paginate(get('pager'),i,hits.length,show);
  }
  function filter(k){resetSegment();category.value=k;search.value='';show();tab('ledger')}
  search.oninput=category.onchange=()=>show();
  get('reset').onclick=()=>filter('');
  document.querySelectorAll('[data-kind]').forEach(b=>b.onclick=()=>filter(b.dataset.kind));
  const saveBtn=get('save');
  if(saveBtn)saveBtn.onclick=()=>{
    const a=el('a','');a.download='activity.json';
    a.href=URL.createObjectURL(new Blob([decode(model.evidence)],{type:'application/json'}));a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  const {matches,...rest}=src;
  if(get('provenance'))get('provenance').textContent=JSON.stringify({...rest,check:model.check,limitations:r.limitations,receipt:bundle.receipt},null,2);
  if(get('receipt-times'))get('receipt-times').textContent='签发时间（ISO）：'+new Date(bundle.receipt.message.issuedAt*1000).toISOString()+'　·　到期时间（ISO）：'+new Date(bundle.receipt.message.expiresAt*1000).toISOString();
  if(get('scope'))get('scope').prepend(el('p','本副本签发于 '+utcShort(bundle.receipt.message.issuedAt*1000)+
    '，有效期至 '+utcShort(bundle.receipt.message.expiresAt*1000)+'。离线状态无法确认后续是否有更新或撤销。'));
  show();tab('overview');
};
