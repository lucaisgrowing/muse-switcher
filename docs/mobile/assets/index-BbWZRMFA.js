(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const n of document.querySelectorAll('link[rel="modulepreload"]'))a(n);new MutationObserver(n=>{for(const i of n)if(i.type==="childList")for(const r of i.addedNodes)r.tagName==="LINK"&&r.rel==="modulepreload"&&a(r)}).observe(document,{childList:!0,subtree:!0});function s(n){const i={};return n.integrity&&(i.integrity=n.integrity),n.referrerPolicy&&(i.referrerPolicy=n.referrerPolicy),n.crossOrigin==="use-credentials"?i.credentials="include":n.crossOrigin==="anonymous"?i.credentials="omit":i.credentials="same-origin",i}function a(n){if(n.ep)return;n.ep=!0;const i=s(n);fetch(n.href,i)}})();const R="muse_mobile_relay_conn_v1";function de(t){const e=t.length%4===0?"":"=".repeat(4-t.length%4),s=(t+e).replace(/-/g,"+").replace(/_/g,"/"),a=atob(s),n=new Uint8Array(a.length);for(let i=0;i<a.length;i++)n[i]=a.charCodeAt(i);return n}function F(t){let e="";for(let s=0;s<t.length;s++)e+=String.fromCharCode(t[s]);return btoa(e)}function z(t){const e=atob(t),s=new Uint8Array(e.length);for(let a=0;a<e.length;a++)s[a]=e.charCodeAt(a);return s}function Y(t,e){const s=(t||"").trim();if(!s)return null;let a="",n=e||"";if(s.includes("#")){const $=s.indexOf("#"),w=s.slice(0,$);if(a=s.slice($+1),/^https?:\/\//i.test(w))try{n=new URL(w).origin}catch{}}else if(s.includes("?")){const $=s.indexOf("?"),w=s.slice(0,$);if(a=s.slice($+1),/^https?:\/\//i.test(w))try{n=new URL(w).origin}catch{}}else if(s.includes("="))a=s;else return null;const i=new URLSearchParams(a),r=(i.get("relay")||"").trim(),h=(i.get("room")||"").trim(),o=(i.get("key")||"").trim();if(r&&h&&o)return{mode:"relay",relayUrl:r.replace(/\/+$/,""),roomId:h,e2eeKey:o};const f=(i.get("pair")||i.get("token")||"").trim(),m=(i.get("host")||n||"").trim().replace(/\/+$/,"");return f&&m&&/^https?:\/\//i.test(m)?{mode:"lan",hostUrl:m,token:f}:null}function ue(){try{const t=localStorage.getItem(R);if(!t)return null;const e=JSON.parse(t);if(e&&e.mode==="lan"&&e.hostUrl&&e.token||e&&e.mode==="relay"&&e.relayUrl&&e.roomId&&e.e2eeKey)return e}catch{}return null}function Z(t){return t.mode==="relay"?`#relay=${encodeURIComponent(t.relayUrl)}&room=${encodeURIComponent(t.roomId)}&key=${encodeURIComponent(t.e2eeKey)}`:typeof window<"u"&&window.location.origin===t.hostUrl?`#pair=${encodeURIComponent(t.token)}`:`#host=${encodeURIComponent(t.hostUrl)}&pair=${encodeURIComponent(t.token)}`}function pe(t){return`${typeof window<"u"?`${window.location.origin}${window.location.pathname}`:"https://lucaisgrowing.github.io/muse-switcher/mobile/"}${Z(t)}`}function X(t){try{const e=Z(t);window.location.hash!==e&&window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}${e}`)}catch{}}function ee(t){try{localStorage.setItem(R,JSON.stringify(t))}catch{}X(t)}function he(){try{localStorage.removeItem(R)}catch{}try{window.history.replaceState(null,"",window.location.pathname+window.location.search)}catch{}}function fe(){const t=window.location.hash||"";if(!t||t.length<4)return null;const e=Y(window.location.href,window.location.origin);return e&&ee(e),e}class me{constructor(e,s){this.ws=null,this.cryptoKey=null,this.pending=new Map,this.reconnectTimer=null,this.pingTimer=null,this.destroyed=!1,this.status={connected:!1,hostOnline:!1,latencyMs:null,error:null},this.cfg=e,this.onStatusChange=s}get config(){return this.cfg}emitStatus(e){this.status={...this.status,...e},this.onStatusChange(this.status)}async connect(){if(this.cfg.mode==="lan"){this.emitStatus({connected:!0,hostOnline:!0,error:null});return}if(!this.cryptoKey){const e=de(this.cfg.e2eeKey);if(e.length!==32){this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效（需 32 字节）"});return}const s=e.buffer.slice(e.byteOffset,e.byteOffset+e.byteLength);this.cryptoKey=await crypto.subtle.importKey("raw",s,"AES-GCM",!1,["encrypt","decrypt"])}this.openWebSocket()}openWebSocket(){if(this.destroyed||this.cfg.mode!=="relay"||this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const s=`${this.cfg.relayUrl.replace(/^http:\/\//i,"ws://").replace(/^https:\/\//i,"wss://")}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;try{const a=new WebSocket(s);this.ws=a,a.onopen=()=>{this.emitStatus({connected:!0,error:null}),this.pingTimer&&window.clearInterval(this.pingTimer),this.pingTimer=window.setInterval(()=>{this.ws&&this.ws.readyState===WebSocket.OPEN&&this.ws.send(JSON.stringify({type:"ping",ts:Date.now()}))},22e3)},a.onmessage=n=>{this.handleWsMessage(String(n.data||""))},a.onerror=()=>{this.emitStatus({error:"中继连接异常，正在重试…"})},a.onclose=()=>{this.emitStatus({connected:!1,hostOnline:!1}),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null),this.destroyed||(this.reconnectTimer=window.setTimeout(()=>this.openWebSocket(),2500))}}catch(a){this.emitStatus({connected:!1,hostOnline:!1,error:a instanceof Error?a.message:"无法建立 WebSocket 连接"})}}async handleWsMessage(e){let s;try{s=JSON.parse(e)}catch{return}if(s.type==="presence"||s.type==="pong"){this.emitStatus({connected:!0,hostOnline:!!s.hostOnline,error:s.hostOnline?null:"电脑端 Muse Switcher 暂未在线"});return}if(s.type==="error"){const a=typeof s.id=="string"?s.id:"",n=s.message==="host_offline"?"电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联":String(s.message||"中继返回错误");if(a&&this.pending.has(a)){const i=this.pending.get(a);window.clearTimeout(i.timer),this.pending.delete(a),i.reject(new Error(n))}else this.emitStatus({hostOnline:s.message!=="host_offline",error:n});return}if(s.type==="e2ee"&&typeof s.iv=="string"&&typeof s.ct=="string"&&this.cryptoKey)try{const a=z(s.iv),n=z(s.ct),i=a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength),r=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),h=await crypto.subtle.decrypt({name:"AES-GCM",iv:i},this.cryptoKey,r),o=new TextDecoder().decode(h),f=JSON.parse(o);if(f.id&&this.pending.has(f.id)){const m=this.pending.get(f.id);window.clearTimeout(m.timer),this.pending.delete(f.id),f.ok?m.resolve(f.data):m.reject(new Error(f.error||"桌面端执行失败"))}}catch{}}async rpc(e,s={},a=25e3){const n=performance.now();if(this.cfg.mode==="lan"){const m=new AbortController,$=window.setTimeout(()=>m.abort(),a);try{const w=await fetch(`${this.cfg.hostUrl}/api/rpc`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${this.cfg.token}`},body:JSON.stringify({method:e,params:s}),signal:m.signal});if(window.clearTimeout($),w.status===401)throw new Error("配对令牌已失效，请在电脑端重新扫码配对");const E=await w.json(),ce=Math.round(performance.now()-n);if(!E.ok)throw new Error(E.error||`请求失败 (${w.status})`);return this.emitStatus({connected:!0,hostOnline:!0,latencyMs:ce,error:null}),E.data}catch(w){window.clearTimeout($);const E=w instanceof Error&&w.name==="AbortError"?"请求超时，请检查手机与电脑是否在同一网络":w instanceof Error?w.message:"连接电脑失败";throw this.emitStatus({connected:!1,hostOnline:!1,error:E}),new Error(E)}}if(this.cryptoKey||await this.connect(),!this.ws||this.ws.readyState!==WebSocket.OPEN)throw this.openWebSocket(),new Error("正在连接公网加密中继，请稍候重试…");const i=`m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`,r=new TextEncoder().encode(JSON.stringify({id:i,method:e,params:s})),h=crypto.getRandomValues(new Uint8Array(12)),o=await crypto.subtle.encrypt({name:"AES-GCM",iv:h},this.cryptoKey,r),f={v:1,type:"e2ee",id:i,iv:F(h),ct:F(new Uint8Array(o))};return new Promise((m,$)=>{const w=window.setTimeout(()=>{this.pending.delete(i),$(new Error("远程响应超时，请确认电脑端在线"))},a);this.pending.set(i,{resolve:E=>{this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Math.round(performance.now()-n),error:null}),m(E)},reject:$,timer:w}),this.ws.send(JSON.stringify(f))})}destroy(){this.destroyed=!0,this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.pingTimer&&window.clearInterval(this.pingTimer);for(const e of this.pending.values())window.clearTimeout(e.timer),e.reject(new Error("连接已关闭"));this.pending.clear();try{this.ws?.close()}catch{}this.ws=null}}const te="muse_mobile_last_account_v1";let d=null,y={connected:!1,hostOnline:!1,latencyMs:null,error:null},g=null,p="account_chat",l=null,b=null,k=!1,M=!1,C=new Map,W=new Map,A=new Map,x=!1,j=null,N=null,H=null,L="",O="",T="";function c(t){return String(t??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function ne(t){let e=c(t);return e=e.replace(/```([\s\S]*?)```/g,(s,a)=>`<pre><code>${a.trim()}</code></pre>`),e=e.replace(/`([^`\n]+)`/g,"<code>$1</code>"),e=e.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>"),e=e.replace(/(https?:\/\/[^\s<>"')]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'),e}function u(t,e=2200){j=t,V(),N&&window.clearTimeout(N),N=window.setTimeout(()=>{j=null,V()},e)}function V(){let t=document.getElementById("muse-mobile-toast");if(!j){t?.remove();return}t||(t=document.createElement("div"),t.id="muse-mobile-toast",t.className="toast",document.body.appendChild(t)),t.textContent=j}function P(t){return(t||"M").trim().slice(0,1).toUpperCase()}function ve(t){try{localStorage.setItem(te,t)}catch{}}function ge(){try{return localStorage.getItem(te)}catch{return null}}function se(){return[...g?.accounts??[]].sort((e,s)=>+!!s.pinned-+!!e.pinned)}function ie(){const t=se();if(t.length===0){l=null;return}if(l&&t.some(s=>s.id===l))return;const e=ge();if(e&&t.some(s=>s.id===e)){l=e;return}if(g?.activeAccountId&&t.some(s=>s.id===g.activeAccountId)){l=g.activeAccountId;return}l=t[0].id}function _(){return d?y.connected&&y.hostOnline?"ok":y.connected?"warn":"err":""}function ae(t){return t.botState==="needs_auth"?"warn":t.botState==="working"?"working":t.authState==="authenticated"?"ok":t.authState==="logged_out"?"err":""}function D(t){const e=t.quotaDetail;if(e){const a=e.planUsedPercent??t.quotaPercent??0;return a>=99&&e.extraLabel?{pct:e.extraUsedPercent??0,label:`基础满 · 额外 ${e.extraUsedPercent??0}%`,isExtra:!0}:{pct:a,label:`${e.planLabel||"基础"} ${a}%`,isExtra:!1}}const s=t.quotaPercent??0;return{pct:s,label:t.quotaText||(t.quotaPercent!=null?`已用 ${s}%`:"在线"),isExtra:!1}}function S(t){t.style.height="auto",t.style.height=`${Math.min(118,Math.max(32,t.scrollHeight))}px`}function re(t){const e=C.get(t.id),s=W.get(t.id),a=[...e?.messages??[]];s&&Date.now()-s.atMs<45e3&&(a.some(m=>m.role==="user"&&m.content.trim()===s.text.trim())||a.push({role:"user",content:s.text}));const n=!!(e?.isGenerating||t.botState==="working"),i=!!(e?.hasPendingApproval||t.botState==="needs_auth"),r=`${t.id}|${n?1:0}|${i?1:0}|${a.length}|${a[a.length-1]?.content.slice(-80)||""}|${e?1:0}`;if(!e&&a.length===0)return{fp:r,isWorking:n,needsApproval:i,html:`
        <div class="skeleton-wrap">
          <div class="skel-bubble" style="width:68%;align-self:flex-start"></div>
          <div class="skel-bubble" style="width:52%;align-self:flex-end"></div>
          <div class="skel-bubble" style="width:76%;align-self:flex-start;height:66px"></div>
        </div>
      `};const h=a.length===0?'<div class="empty-state">当前会话暂无消息，直接发一条消息开始吧</div>':a.map(f=>`
            <div class="msg-row ${f.role}">
              <div class="bubble">${ne(f.content)}</div>
            </div>
          `).join("");return{fp:r,isWorking:n,needsApproval:i,html:h+(n?`<div class="msg-row assistant">
        <div class="bubble" style="display:inline-flex;align-items:center;gap:9px;color:var(--text-muted)">
          <span class="typing-dots"><i></i><i></i><i></i></span>
          <span style="font-size:13.5px">Muse 正在思考回复…</span>
        </div>
      </div>`:"")}}function oe(t){const e=t?.messages??[],s=e[e.length-1],a=`${t?.id||""}|${e.length}|${s?.status||""}|${s?.content.slice(-80)||""}`;if(e.length===0)return{fp:a,html:'<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>'};const n=e.map(i=>{const r=i.role==="user",h=i.status==="streaming"||i.status==="pending"?'<span class="badge working"><span class="pulse-dot"></span>回复中</span>':i.status==="error"||i.status==="needs_auth"?`<span class="badge err">${i.status==="needs_auth"?"待授权":"失败"}</span>`:"";return`
        <div class="msg-row ${r?"user":"assistant"}">
          ${r?"":`<div class="msg-sender">${c(i.senderName)} ${h}</div>`}
          <div class="bubble">${ne(i.content||i.error||(i.status==="pending"?"等待响应…":""))}</div>
        </div>
      `}).join("");return{fp:a,html:n}}function we(){return`
    <header class="app-header">
      <div class="header-left">
        <div class="avatar sm" style="background:transparent"><img src="./icon-192.png" alt="Muse Switcher" /></div>
        <div>
          <div class="header-title">Muse Switcher 手机互联</div>
          <div class="header-sub">通过一个移动端管理电脑上的全部 Muse 账号</div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>扫码或粘贴配对链接</h2>
        <p>在电脑端 Muse Switcher 打开顶栏「手机互联」开启服务，直接用手机相机扫描二维码即可自动连接；也可以复制配对链接粘贴在下方：</p>
        <div class="field">
          <label for="pair-url-input">完整配对链接（请从电脑端点「复制配对链接」）</label>
          <textarea id="pair-url-input" rows="3" autocapitalize="none" autocorrect="off" placeholder="粘贴电脑端复制的完整链接（必须包含 #pair=... 或 #relay=...&room=...&key=...）"></textarea>
        </div>
        <button id="btn-pair-submit" class="btn primary" style="width:100%">连接电脑端</button>
      </div>
      <div class="card">
        <h2>提示</h2>
        <p>• <strong>局域网 / Tailscale 直连</strong>：手机和电脑在同一 Wi-Fi（或 Tailscale）下零配置直连。</p>
        <p style="margin-bottom:0">• <strong>出门 4G/5G 远程连接</strong>：可在电脑端配置免费的 Cloudflare Worker 中继地址，所有对话经 AES-256-GCM 端到端加密传输。</p>
      </div>
    </main>
  `}function U(){const t=se(),e=t.find(o=>o.id===l)||t[0]||null,s=t.filter(o=>!e||o.id!==e.id).slice(0,2),a=t.some(o=>o.botState==="needs_auth"),n=g?.groups.length??0,i=[...e?[`<div class="stack-av primary">${e.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(P(e.alias))}</div>`]:['<div class="stack-av primary">M</div>'],...s.map(o=>`<div class="stack-av">${o.avatarUrl?`<img src="${c(o.avatarUrl)}" alt="" />`:c(P(o.alias))}</div>`)].join(""),r=k?`
      <div class="switcher-panel" role="dialog" aria-label="切换 Muse 账号">
        <div class="switcher-panel-head">
          <div class="switcher-panel-title">
            <span class="conn-dot ${_()}"></span>
            <span>切换 Muse 账号 (${t.length})</span>
          </div>
          <button class="icon-btn" id="btn-sw-refresh" style="width:30px;height:30px" title="同步状态与额度" aria-label="同步状态">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
        ${t.length>0?`<div class="avatar-rail">
                ${t.map(o=>`
                      <button class="avatar-rail-btn ${p==="account_chat"&&l===o.id?"active":""}" data-switch-account="${c(o.id)}">
                        <div class="sw-av-wrap">
                          <div class="avatar lg">${o.avatarUrl?`<img src="${c(o.avatarUrl)}" alt="" />`:c(P(o.alias))}</div>
                          <span class="sw-status-dot ${ae(o)}"></span>
                        </div>
                        <span class="avatar-rail-name">${c(o.alias)}</span>
                      </button>
                    `).join("")}
              </div>`:""}
        <div class="switcher-list">
          ${t.length===0?'<div class="empty-state" style="padding:20px 10px">暂无账号，请先在电脑端添加</div>':t.map(o=>{const f=p==="account_chat"&&l===o.id,m=D(o),$=o.botState==="needs_auth"?'<span class="badge warn">待授权</span>':o.botState==="working"?'<span class="badge working"><span class="pulse-dot"></span>工作中</span>':"";return`
                      <button class="switcher-item ${f?"active":""}" data-switch-account="${c(o.id)}">
                        <div class="sw-meta">
                          <div class="sw-name-row">
                            <span class="sw-name">${o.pinned?"📌 ":""}${c(o.alias)}</span>
                            ${$}
                          </div>
                          <div class="sw-quota-mini">
                            <div class="quota-bar"><div class="quota-fill ${m.isExtra?"extra":m.pct>=98?"full":""}" style="width:${Math.min(100,Math.max(0,m.pct))}%"></div></div>
                            <span>${c(m.label)}</span>
                          </div>
                        </div>
                        ${f?'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>':""}
                      </button>
                    `}).join("")}
        </div>
        <div class="switcher-foot">
          <button class="sw-foot-btn" id="btn-sw-best">⚡ 最充裕</button>
          <button class="sw-foot-btn ${p==="groups"||p==="group_chat"?"active":""}" id="btn-sw-groups">💬 群聊${n?` (${n})`:""}</button>
          <button class="sw-foot-btn ${p==="connection"?"active":""}" id="btn-sw-conn">⚙️ 连接</button>
        </div>
      </div>
    `:"";return`
    ${k?'<div class="switcher-backdrop" id="switcher-backdrop"></div>':""}
    <div class="switcher-dock ${p==="groups"||p==="connection"?"on-list":""}">
      ${r}
      <button class="switcher-pill" id="btn-toggle-switcher" aria-expanded="${k?"true":"false"}" aria-label="展开切换账号">
        <div class="avatar-stack">${i}</div>
        <div class="pill-label">
          <span>${c(e?.alias||"账号")}</span>
          ${a?'<span class="pill-alert-dot" title="有账号待授权"></span>':""}
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;transform:${k?"rotate(180deg)":"none"}"><polyline points="18 15 12 9 6 15"/></svg>
        </div>
      </button>
    </div>
  `}function ye(t){const e=t?g?.accounts.find(r=>r.id===t):null;if(!e)return`
      <header class="app-header">
        <div class="header-left">
          <span class="conn-dot ${_()}"></span>
          <div>
            <div class="header-title">Muse Switcher</div>
            <div class="header-sub">${c(y.error||"正在连接电脑端…")}</div>
          </div>
        </div>
        <div class="header-actions">
          <button class="icon-btn" id="btn-refresh-snapshot" aria-label="刷新">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </header>
      <main class="main-scroll">
        <div class="empty-state">${g?"电脑端还没有添加 Muse 账号":"正在连接电脑端 Muse Switcher…"}</div>
      </main>
      ${U()}
    `;const s=re(e);L=s.fp;const a=g?.quickPrompts??[],n=D(e),i=s.isWorking?"Muse 正在回复…":y.error?y.error:`${n.label}${y.latencyMs!=null?` · ${y.latencyMs}ms`:""}`;return`
    <header class="app-header">
      <div class="header-left">
        <div class="sw-av-wrap">
          <div class="avatar sm">${e.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(P(e.alias))}</div>
          <span class="sw-status-dot ${ae(e)}"></span>
        </div>
        <div style="min-width:0">
          <div class="header-title">${c(e.alias)}</div>
          <div class="header-sub" id="chat-header-sub">${c(i)}</div>
        </div>
      </div>
      <div class="header-actions">
        <button class="btn sm" id="btn-handoff-chat" title="带上下文切到最充裕号继续聊">↪ 续聊</button>
        <button class="icon-btn" id="btn-new-chat" title="新对话" aria-label="新对话">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </button>
        <button class="icon-btn" id="btn-refresh-chat" title="刷新消息" aria-label="刷新消息">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </header>
    <div id="approval-banner-slot">
      ${s.needsApproval?`<div class="approval-banner">
              <span>⚠️ 该账号有待确认的工具授权</span>
              <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
            </div>`:""}
    </div>
    <div class="chat-messages" id="chat-messages-scroll">${s.html}</div>
    ${M&&a.length?`<div class="quick-chips">
            ${a.map(r=>`<button class="chip" data-quick-prompt="${c(r.content)}">${c(r.label)}</button>`).join("")}
          </div>`:""}
    <div class="composer-bar">
      ${a.length?`<button class="composer-aux-btn ${M?"active":""}" id="btn-toggle-prompts" title="快捷指令" aria-label="快捷指令">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>
            </button>`:""}
      <div class="composer-pill">
        <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${c(e.alias)} 发消息…"></textarea>
        <button id="btn-send-chat" class="send-btn" ${x?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${U()}
  `}function be(){const t=g?.groups??[];return`
    <header class="app-header">
      <div class="header-left">
        <span class="conn-dot ${_()}"></span>
        <div>
          <div class="header-title">多账号群聊</div>
          <div class="header-sub">支持 @成员 与 @Muse 自动选号</div>
        </div>
      </div>
      <div class="header-actions">
        <button class="icon-btn" id="btn-refresh-snapshot" aria-label="刷新">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </header>
    <main class="main-scroll">
      ${t.length===0?'<div class="empty-state">电脑端还没有创建群聊，可在电脑端「群聊室」新建</div>':`<div class="section-list">
              ${t.map(e=>`
                  <article class="group-card" data-open-group="${c(e.id)}">
                    <div class="acc-top">
                      <div class="avatar" style="background:linear-gradient(135deg,#6366f1,#8b5cf6)">群</div>
                      <div class="acc-meta">
                        <div class="acc-name-row">
                          <span class="acc-name">${c(e.name)}</span>
                          <span class="badge">${e.members.length} 成员</span>
                        </div>
                        <div class="acc-email">${c(e.lastPreview||`${e.messageCount} 条消息`)}</div>
                      </div>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                    </div>
                  </article>
                `).join("")}
            </div>`}
    </main>
    ${U()}
  `}function ke(t){const e=A.get(t)||g?.groups.find(n=>n.id===t),s=oe(e);O=s.fp;const a=e?.members??[];return`
    <header class="app-header">
      <div class="header-left">
        <button class="icon-btn" id="btn-back-groups" aria-label="返回群聊列表">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <div style="min-width:0">
          <div class="header-title">${c(e?.name||"群聊")}</div>
          <div class="header-sub">${a.length} 位成员 · ${c(e?.workflowMode||"parallel")}</div>
        </div>
      </div>
      <div class="header-actions">
        <button class="icon-btn" id="btn-refresh-group" aria-label="刷新群聊">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </header>
    <div class="chat-messages" id="chat-messages-scroll">${s.html}</div>
    <div class="quick-chips">
      <button class="chip" data-mention="@Muse ">@Muse 自动选号</button>
      ${a.map(n=>`<button class="chip" data-mention="@${c(n.name)} ">@${c(n.name)}</button>`).join("")}
    </div>
    <div class="composer-bar">
      <div class="composer-pill">
        <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
        <button id="btn-send-group" class="send-btn" ${x?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${U()}
  `}function $e(){const t=d?.config;return`
    <header class="app-header">
      <div class="header-left">
        <span class="conn-dot ${_()}"></span>
        <div>
          <div class="header-title">连接状态</div>
          <div class="header-sub">${y.hostOnline?"电脑端在线":y.error||"等待连接"}</div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>当前配对信息</h2>
        <div class="kv-row"><span>连接方式</span><span>${t?.mode==="relay"?"公网端到端加密 Relay":"局域网 / Tailscale 直连"}</span></div>
        <div class="kv-row"><span>目标地址</span><span>${c(t?.mode==="relay"?t.relayUrl:t?.hostUrl||"-")}</span></div>
        <div class="kv-row"><span>电脑端主机</span><span>${c(g?.hostName||"-")} (${c(g?.platform||"-")})</span></div>
        <div class="kv-row"><span>桌面端版本</span><span>${g?.appVersion?`v${c(g.appVersion)}`:"-"}</span></div>
        <div class="kv-row"><span>往返延迟</span><span>${y.latencyMs!=null?`${y.latencyMs} ms`:"-"}</span></div>
        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button id="btn-copy-pair-url" class="btn" style="flex:1">复制配对链接</button>
          <button id="btn-reconnect" class="btn primary" style="flex:1">重新连接</button>
          <button id="btn-unpair" class="btn danger" style="flex:1">解除配对</button>
        </div>
      </div>
      <div class="card">
        <h2>添加到手机主屏幕</h2>
        <p style="margin-bottom:0">• <strong>iPhone Safari</strong>：点底部「分享」按钮 →「添加到主屏幕」，即可全屏秒开并永久记住配对。<br/>• <strong>Android Chrome</strong>：点右上角菜单 →「安装应用 / 添加到主屏幕」。</p>
      </div>
    </main>
    ${U()}
  `}function J(t){if(p!=="account_chat"||l!==t)return!1;const e=g?.accounts.find(h=>h.id===t),s=document.getElementById("chat-messages-scroll");if(!e||!s)return!1;const a=re(e);if(a.fp===L)return!0;const n=s.scrollHeight-s.scrollTop-s.clientHeight<120;L=a.fp,s.innerHTML=a.html,n&&(s.scrollTop=s.scrollHeight);const i=document.getElementById("chat-header-sub");if(i){const h=D(e);i.textContent=a.isWorking?"Muse 正在回复…":`${h.label}${y.latencyMs!=null?` · ${y.latencyMs}ms`:""}`}const r=document.getElementById("approval-banner-slot");return r&&(r.innerHTML=a.needsApproval?`<div class="approval-banner">
          <span>⚠️ 该账号有待确认的工具授权</span>
          <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
        </div>`:"",document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void le())),!0}function Ee(t){if(p!=="group_chat"||b!==t)return!1;const e=document.getElementById("chat-messages-scroll");if(!e)return!1;const s=A.get(t)||g?.groups.find(i=>i.id===t),a=oe(s);if(a.fp===O)return!0;const n=e.scrollHeight-e.scrollTop-e.clientHeight<120;return O=a.fp,e.innerHTML=a.html,n&&(e.scrollTop=e.scrollHeight),!0}function v(t=!1){const e=document.getElementById("app");if(!e)return;const s=document.activeElement,a=s?.id||"",n=s&&(a==="chat-input"||a==="group-input"||a==="pair-url-input")?s.value:null;if(d?p==="group_chat"&&b?e.innerHTML=ke(b):p==="groups"?e.innerHTML=be():p==="connection"?e.innerHTML=$e():(ie(),e.innerHTML=ye(l)):e.innerHTML=we(),n!==null&&a){const r=document.getElementById(a);r&&(r.value=n,r instanceof HTMLTextAreaElement&&S(r),r.focus())}const i=document.getElementById("chat-messages-scroll");i&&t&&(i.scrollTop=i.scrollHeight),xe()}async function B(t=!0){if(d)try{const e=l,s=await d.rpc("relay.snapshot"),a=JSON.stringify({a:s.accounts.map(i=>[i.id,i.alias,i.authState,i.botState,i.quotaPercent,i.quotaText]),g:s.groups.map(i=>[i.id,i.messageCount])});g=s,ie();const n=!e&&!!l;n||!k&&a!==T&&p!=="account_chat"?(T=a,v(n)):a!==T&&(T=a,l&&!J(l)&&!k&&v(!1)),p==="account_chat"&&l&&(!C.has(l)||l!==e)&&I(l,!0)}catch(e){t||u(e instanceof Error?e.message:"刷新失败")}}async function I(t,e=!0){if(d)try{const s=C.has(t),a=await d.rpc("relay.getChat",{accountId:t});if(C.set(t,a),p==="account_chat"&&l===t){if(!J(t))v(!s);else if(!s){const n=document.getElementById("chat-messages-scroll");n&&(n.scrollTop=n.scrollHeight)}}}catch(s){e||u(s instanceof Error?s.message:"读取对话失败")}}async function q(t,e=!0){if(d)try{const s=A.has(t),a=await d.rpc("relay.getGroup",{groupId:t});A.set(t,a),p==="group_chat"&&b===t&&(Ee(t)||v(!s))}catch(s){e||u(s instanceof Error?s.message:"读取群聊失败")}}function Se(){H&&window.clearInterval(H);let t=0;H=window.setInterval(()=>{!d||document.hidden||(t+=1,p==="account_chat"&&l?(I(l,!0),t%4===0&&B(!0)):p==="group_chat"&&b?q(b,!0):B(!0))},2400)}async function K(t){X(t),d?.destroy(),d=new me(t,e=>{y=e;const s=document.querySelector(".conn-dot");s&&(s.className=`conn-dot ${_()}`)}),v(!1),await d.connect(),t.mode==="relay"?window.setTimeout(()=>void B(!0),450):await B(!1),Se()}function G(t){l=t,ve(t),p="account_chat",k=!1,M=!1,L="",v(!0),I(t,!1)}async function le(){if(!(!l||!d))try{await d.rpc("relay.approvePending",{accountId:l}),u("已发送允许指令"),window.setTimeout(()=>l&&void I(l,!0),900)}catch(t){u(t instanceof Error?t.message:"授权操作失败")}}function xe(){document.getElementById("btn-pair-submit")?.addEventListener("click",()=>{const n=document.getElementById("pair-url-input")?.value||"",i=Y(n,window.location.origin);if(!i){/^wss?:\/\//i.test(n.trim())||n.includes(".workers.dev")?u("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴",4e3):u("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接",3200);return}ee(i),K(i),u("配对成功，正在连接电脑端…")}),document.getElementById("btn-toggle-switcher")?.addEventListener("click",()=>{k=!k,v(!1)}),document.getElementById("switcher-backdrop")?.addEventListener("click",()=>{k=!1,v(!1)}),document.querySelectorAll("[data-switch-account]").forEach(n=>{n.addEventListener("click",()=>{const i=n.dataset.switchAccount;i&&G(i)})}),document.getElementById("btn-sw-refresh")?.addEventListener("click",async()=>{u("正在同步全部账号状态…",1200);try{await d?.rpc("relay.refreshQuota",{})}catch{}T="",await B(!1),v(!1)}),document.getElementById("btn-sw-best")?.addEventListener("click",async()=>{if(d){k=!1;try{const n=await d.rpc("relay.switchBest",{handoff:!1});n?.accountId&&(u(`已切至最充裕号：${n.alias||""}`),G(n.accountId))}catch(n){u(n instanceof Error?n.message:"切换失败")}}}),document.getElementById("btn-sw-groups")?.addEventListener("click",()=>{k=!1,p="groups",b=null,v(!1),B(!0)}),document.getElementById("btn-sw-conn")?.addEventListener("click",()=>{k=!1,p="connection",v(!1)}),document.getElementById("btn-refresh-snapshot")?.addEventListener("click",async()=>{u("正在同步电脑端状态…",1200),T="",await B(!1),v(!1)}),document.querySelectorAll("[data-open-group]").forEach(n=>{n.addEventListener("click",()=>{const i=n.dataset.openGroup;i&&(b=i,p="group_chat",O="",v(!0),q(i,!1))})}),document.getElementById("btn-back-groups")?.addEventListener("click",()=>{b=null,p="groups",v(!1),B(!0)}),document.getElementById("btn-refresh-chat")?.addEventListener("click",()=>{l&&(L="",I(l,!1))}),document.getElementById("btn-refresh-group")?.addEventListener("click",()=>{b&&(O="",q(b,!1))}),document.getElementById("btn-new-chat")?.addEventListener("click",async()=>{if(!(!l||!d))try{await d.rpc("relay.newChat",{accountId:l}),C.delete(l),W.delete(l),L="",u("已开启新对话"),v(!0),window.setTimeout(()=>l&&void I(l,!0),1200)}catch(n){u(n instanceof Error?n.message:"开启新对话失败")}}),document.getElementById("btn-handoff-chat")?.addEventListener("click",async()=>{if(!(!l||!d)){u("正在提取上下文并切换最充裕号…");try{const n=await d.rpc("relay.switchBest",{currentAccountId:l,handoff:!0});n?.accountId&&(u(`已续聊切换至 ${n.alias||"最充裕号"}`),G(n.accountId))}catch(n){u(n instanceof Error?n.message:"跨号续聊失败")}}}),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void le()),document.getElementById("btn-toggle-prompts")?.addEventListener("click",()=>{M=!M,v(!1)}),document.querySelectorAll("[data-quick-prompt]").forEach(n=>{n.addEventListener("click",()=>{const i=document.getElementById("chat-input");if(!i)return;i.value=n.dataset.quickPrompt||"",S(i),M=!1,v(!1);const r=document.getElementById("chat-input");r&&(r.value=n.dataset.quickPrompt||"",S(r),r.focus())})}),document.querySelectorAll("[data-mention]").forEach(n=>{n.addEventListener("click",()=>{const i=document.getElementById("group-input");if(!i)return;const r=n.dataset.mention||"";i.value=i.value?`${i.value.trimEnd()} ${r}`:r,S(i),i.focus()})});const t=document.getElementById("chat-input");t?.addEventListener("input",()=>S(t));const e=document.getElementById("group-input");e?.addEventListener("input",()=>S(e));const s=async()=>{const n=document.getElementById("chat-input");if(!n||!l||!d||x)return;const i=n.value.trim();if(!i)return;const r=l;x=!0,n.value="",S(n),W.set(r,{text:i,atMs:Date.now()}),J(r);const h=document.getElementById("btn-send-chat");h&&(h.disabled=!0);try{await d.rpc("relay.sendChat",{accountId:r,text:i},35e3),window.setTimeout(()=>l===r&&void I(r,!0),900)}catch(o){u(o instanceof Error?o.message:"发送失败")}finally{x=!1;const o=document.getElementById("btn-send-chat");o&&(o.disabled=!1)}};document.getElementById("btn-send-chat")?.addEventListener("click",()=>void s()),t?.addEventListener("keydown",n=>{n.key==="Enter"&&!n.shiftKey&&!n.isComposing&&(n.preventDefault(),s())});const a=async()=>{const n=document.getElementById("group-input");if(!n||!b||!d||x)return;const i=n.value.trim();if(!i)return;const r=b;x=!0,n.value="",S(n);const h=document.getElementById("btn-send-group");h&&(h.disabled=!0);try{await d.rpc("relay.sendGroup",{groupId:r,text:i},35e3),await q(r,!0)}catch(o){u(o instanceof Error?o.message:"群聊发送失败")}finally{x=!1;const o=document.getElementById("btn-send-group");o&&(o.disabled=!1)}};document.getElementById("btn-send-group")?.addEventListener("click",()=>void a()),e?.addEventListener("keydown",n=>{n.key==="Enter"&&!n.shiftKey&&!n.isComposing&&(n.preventDefault(),a())}),document.getElementById("btn-copy-pair-url")?.addEventListener("click",async()=>{if(!d)return;const n=pe(d.config);try{await navigator.clipboard.writeText(n),u("已复制完整配对链接，可在 Safari 直接打开")}catch{u("请直接复制浏览器地址栏链接即可",2800)}}),document.getElementById("btn-reconnect")?.addEventListener("click",()=>{d&&(K(d.config),u("正在重新连接…"))}),document.getElementById("btn-unpair")?.addEventListener("click",()=>{d?.destroy(),d=null,g=null,C.clear(),A.clear(),l=null,b=null,k=!1,he(),u("已解除配对"),v(!1)})}"serviceWorker"in navigator&&window.location.protocol!=="file:"&&window.addEventListener("load",()=>{navigator.serviceWorker.register("./sw.js").catch(()=>{})});const Be=fe(),Q=Be||ue();Q?K(Q):v(!1);
