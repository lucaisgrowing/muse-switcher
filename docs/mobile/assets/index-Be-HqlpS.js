(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))s(i);new MutationObserver(i=>{for(const o of i)if(o.type==="childList")for(const f of o.addedNodes)f.tagName==="LINK"&&f.rel==="modulepreload"&&s(f)}).observe(document,{childList:!0,subtree:!0});function e(i){const o={};return i.integrity&&(o.integrity=i.integrity),i.referrerPolicy&&(o.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?o.credentials="include":i.crossOrigin==="anonymous"?o.credentials="omit":o.credentials="same-origin",o}function s(i){if(i.ep)return;i.ep=!0;const o=e(i);fetch(i.href,o)}})();const A="muse_mobile_relay_conn_v1";function F(n){const t=n.length%4===0?"":"=".repeat(4-n.length%4),e=(n+t).replace(/-/g,"+").replace(/_/g,"/"),s=atob(e),i=new Uint8Array(s.length);for(let o=0;o<s.length;o++)i[o]=s.charCodeAt(o);return i}function N(n){let t="";for(let e=0;e<n.length;e++)t+=String.fromCharCode(n[e]);return btoa(t)}function G(n){const t=atob(n),e=new Uint8Array(t.length);for(let s=0;s<t.length;s++)e[s]=t.charCodeAt(s);return e}function _(n,t){const e=(n||"").trim();if(!e)return null;let s="",i=t||"";if(e.includes("#")){const w=e.indexOf("#"),u=e.slice(0,w);if(s=e.slice(w+1),/^https?:\/\//i.test(u))try{i=new URL(u).origin}catch{}}else if(e.includes("?")){const w=e.indexOf("?"),u=e.slice(0,w);if(s=e.slice(w+1),/^https?:\/\//i.test(u))try{i=new URL(u).origin}catch{}}else if(e.includes("="))s=e;else return null;const o=new URLSearchParams(s),f=(o.get("relay")||"").trim(),b=(o.get("room")||"").trim(),p=(o.get("key")||"").trim();if(f&&b&&p)return{mode:"relay",relayUrl:f.replace(/\/+$/,""),roomId:b,e2eeKey:p};const h=(o.get("pair")||o.get("token")||"").trim(),y=(o.get("host")||i||"").trim().replace(/\/+$/,"");return h&&y&&/^https?:\/\//i.test(y)?{mode:"lan",hostUrl:y,token:h}:null}function Q(){try{const n=localStorage.getItem(A);if(!n)return null;const t=JSON.parse(n);if(t&&t.mode==="lan"&&t.hostUrl&&t.token||t&&t.mode==="relay"&&t.relayUrl&&t.roomId&&t.e2eeKey)return t}catch{}return null}function H(n){return n.mode==="relay"?`#relay=${encodeURIComponent(n.relayUrl)}&room=${encodeURIComponent(n.roomId)}&key=${encodeURIComponent(n.e2eeKey)}`:typeof window<"u"&&window.location.origin===n.hostUrl?`#pair=${encodeURIComponent(n.token)}`:`#host=${encodeURIComponent(n.hostUrl)}&pair=${encodeURIComponent(n.token)}`}function Y(n){return`${typeof window<"u"?`${window.location.origin}${window.location.pathname}`:"https://lucaisgrowing.github.io/muse-switcher/mobile/"}${H(n)}`}function R(n){try{const t=H(n);window.location.hash!==t&&window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}${t}`)}catch{}}function D(n){try{localStorage.setItem(A,JSON.stringify(n))}catch{}R(n)}function X(){try{localStorage.removeItem(A)}catch{}try{window.history.replaceState(null,"",window.location.pathname+window.location.search)}catch{}}function Z(){const n=window.location.hash||"";if(!n||n.length<4)return null;const t=_(window.location.href,window.location.origin);return t&&D(t),t}class ee{constructor(t,e){this.ws=null,this.cryptoKey=null,this.pending=new Map,this.reconnectTimer=null,this.pingTimer=null,this.destroyed=!1,this.status={connected:!1,hostOnline:!1,latencyMs:null,error:null},this.cfg=t,this.onStatusChange=e}get config(){return this.cfg}emitStatus(t){this.status={...this.status,...t},this.onStatusChange(this.status)}async connect(){if(this.cfg.mode==="lan"){this.emitStatus({connected:!0,hostOnline:!0,error:null});return}if(!this.cryptoKey){const t=F(this.cfg.e2eeKey);if(t.length!==32){this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效（需 32 字节）"});return}const e=t.buffer.slice(t.byteOffset,t.byteOffset+t.byteLength);this.cryptoKey=await crypto.subtle.importKey("raw",e,"AES-GCM",!1,["encrypt","decrypt"])}this.openWebSocket()}openWebSocket(){if(this.destroyed||this.cfg.mode!=="relay"||this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const e=`${this.cfg.relayUrl.replace(/^http:\/\//i,"ws://").replace(/^https:\/\//i,"wss://")}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;try{const s=new WebSocket(e);this.ws=s,s.onopen=()=>{this.emitStatus({connected:!0,error:null}),this.pingTimer&&window.clearInterval(this.pingTimer),this.pingTimer=window.setInterval(()=>{this.ws&&this.ws.readyState===WebSocket.OPEN&&this.ws.send(JSON.stringify({type:"ping",ts:Date.now()}))},22e3)},s.onmessage=i=>{this.handleWsMessage(String(i.data||""))},s.onerror=()=>{this.emitStatus({error:"中继连接异常，正在重试…"})},s.onclose=()=>{this.emitStatus({connected:!1,hostOnline:!1}),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null),this.destroyed||(this.reconnectTimer=window.setTimeout(()=>this.openWebSocket(),2500))}}catch(s){this.emitStatus({connected:!1,hostOnline:!1,error:s instanceof Error?s.message:"无法建立 WebSocket 连接"})}}async handleWsMessage(t){let e;try{e=JSON.parse(t)}catch{return}if(e.type==="presence"||e.type==="pong"){this.emitStatus({connected:!0,hostOnline:!!e.hostOnline,error:e.hostOnline?null:"电脑端 Muse Switcher 暂未在线"});return}if(e.type==="error"){const s=typeof e.id=="string"?e.id:"",i=e.message==="host_offline"?"电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联":String(e.message||"中继返回错误");if(s&&this.pending.has(s)){const o=this.pending.get(s);window.clearTimeout(o.timer),this.pending.delete(s),o.reject(new Error(i))}else this.emitStatus({hostOnline:e.message!=="host_offline",error:i});return}if(e.type==="e2ee"&&typeof e.iv=="string"&&typeof e.ct=="string"&&this.cryptoKey)try{const s=G(e.iv),i=G(e.ct),o=s.buffer.slice(s.byteOffset,s.byteOffset+s.byteLength),f=i.buffer.slice(i.byteOffset,i.byteOffset+i.byteLength),b=await crypto.subtle.decrypt({name:"AES-GCM",iv:o},this.cryptoKey,f),p=new TextDecoder().decode(b),h=JSON.parse(p);if(h.id&&this.pending.has(h.id)){const y=this.pending.get(h.id);window.clearTimeout(y.timer),this.pending.delete(h.id),h.ok?y.resolve(h.data):y.reject(new Error(h.error||"桌面端执行失败"))}}catch{}}async rpc(t,e={},s=25e3){const i=performance.now();if(this.cfg.mode==="lan"){const y=new AbortController,w=window.setTimeout(()=>y.abort(),s);try{const u=await fetch(`${this.cfg.hostUrl}/api/rpc`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${this.cfg.token}`},body:JSON.stringify({method:t,params:e}),signal:y.signal});if(window.clearTimeout(w),u.status===401)throw new Error("配对令牌已失效，请在电脑端重新扫码配对");const k=await u.json(),z=Math.round(performance.now()-i);if(!k.ok)throw new Error(k.error||`请求失败 (${u.status})`);return this.emitStatus({connected:!0,hostOnline:!0,latencyMs:z,error:null}),k.data}catch(u){window.clearTimeout(w);const k=u instanceof Error&&u.name==="AbortError"?"请求超时，请检查手机与电脑是否在同一网络":u instanceof Error?u.message:"连接电脑失败";throw this.emitStatus({connected:!1,hostOnline:!1,error:k}),new Error(k)}}if(this.cryptoKey||await this.connect(),!this.ws||this.ws.readyState!==WebSocket.OPEN)throw this.openWebSocket(),new Error("正在连接公网加密中继，请稍候重试…");const o=`m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`,f=new TextEncoder().encode(JSON.stringify({id:o,method:t,params:e})),b=crypto.getRandomValues(new Uint8Array(12)),p=await crypto.subtle.encrypt({name:"AES-GCM",iv:b},this.cryptoKey,f),h={v:1,type:"e2ee",id:o,iv:N(b),ct:N(new Uint8Array(p))};return new Promise((y,w)=>{const u=window.setTimeout(()=>{this.pending.delete(o),w(new Error("远程响应超时，请确认电脑端在线"))},s);this.pending.set(o,{resolve:k=>{this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Math.round(performance.now()-i),error:null}),y(k)},reject:w,timer:u}),this.ws.send(JSON.stringify(h))})}destroy(){this.destroyed=!0,this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.pingTimer&&window.clearInterval(this.pingTimer);for(const t of this.pending.values())window.clearTimeout(t.timer),t.reject(new Error("连接已关闭"));this.pending.clear();try{this.ws?.close()}catch{}this.ws=null}}let r=null,m={connected:!1,hostOnline:!1,latencyMs:null,error:null},v=null,x="accounts",l=null,g=null,C=new Map,U=new Map,P=new Map,E=!1,I=null,L=null,O=null,S=0;function a(n){return String(n??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function J(n){let t=a(n);return t=t.replace(/```([\s\S]*?)```/g,(e,s)=>`<pre><code>${s.trim()}</code></pre>`),t=t.replace(/`([^`\n]+)`/g,"<code>$1</code>"),t=t.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>"),t}function c(n,t=2400){I=n,K(),L&&window.clearTimeout(L),L=window.setTimeout(()=>{I=null,K()},t)}function K(){let n=document.getElementById("muse-mobile-toast");if(!I){n?.remove();return}n||(n=document.createElement("div"),n.id="muse-mobile-toast",n.className="toast",document.body.appendChild(n)),n.textContent=I}function V(n){return(n||"M").trim().slice(0,1).toUpperCase()}function te(n){return n.botState==="needs_auth"?'<span class="badge warn"><span class="pulse-dot"></span>待授权</span>':n.botState==="working"?'<span class="badge working"><span class="pulse-dot"></span>工作中</span>':n.authState==="authenticated"?'<span class="badge ok">在线</span>':n.authState==="logged_out"?'<span class="badge err">需登录</span>':'<span class="badge">待同步</span>'}function ne(n){const t=n.quotaDetail;if(!t&&!n.quotaText&&n.quotaPercent==null)return"";if(t){const s=t.planUsedPercent??n.quotaPercent??0,i=t.extraLabel?`<div class="quota-row"><span>${a(t.extraLabel)}</span><strong>${a(t.extraValue||"")}</strong></div>${t.extraUsedPercent!=null?`<div class="quota-bar"><div class="quota-fill extra" style="width:${Math.min(100,Math.max(0,t.extraUsedPercent))}%"></div></div>`:""}`:"";return`
      <div class="quota-box">
        <div class="quota-row">
          <span>${a(t.planLabel||"套餐额度")}</span>
          <strong>${a(t.planValue||`${s}%`)}</strong>
        </div>
        <div class="quota-bar"><div class="quota-fill ${s>=98?"full":""}" style="width:${Math.min(100,Math.max(0,s))}%"></div></div>
        ${t.planSubtext?`<div class="quota-row"><span>${a(t.planSubtext)}</span></div>`:""}
        ${i}
      </div>
    `}const e=n.quotaPercent??0;return`
    <div class="quota-box">
      <div class="quota-row"><span>使用额度</span><strong>${a(n.quotaText||`${e}%`)}</strong></div>
      ${n.quotaPercent!=null?`<div class="quota-bar"><div class="quota-fill ${e>=98?"full":""}" style="width:${Math.min(100,Math.max(0,e))}%"></div></div>`:""}
    </div>
  `}function B(){return r?m.connected&&m.hostOnline?"ok":m.connected?"warn":"err":""}function se(){return`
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
  `}function j(){const n=v?.accounts.length??0,t=v?.groups.length??0;return`
    <nav class="tab-bar" aria-label="主导航">
      <button class="tab-btn ${x==="accounts"?"active":""}" data-tab="accounts">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        <span>账号${n?` (${n})`:""}</span>
      </button>
      <button class="tab-btn ${x==="groups"?"active":""}" data-tab="groups">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        <span>群聊${t?` (${t})`:""}</span>
      </button>
      <button class="tab-btn ${x==="connection"?"active":""}" data-tab="connection">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>
        <span>连接</span>
      </button>
    </nav>
  `}function ie(){const t=[...v?.accounts??[]].sort((s,i)=>+!!i.pinned-+!!s.pinned),e=m.error?m.error:r?.config.mode==="relay"?`公网端到端加密${m.latencyMs!=null?` · ${m.latencyMs}ms`:""}`:`局域网直连${m.latencyMs!=null?` · ${m.latencyMs}ms`:""}`;return`
    <header class="app-header">
      <div class="header-left">
        <span class="conn-dot ${B()}"></span>
        <div style="min-width:0">
          <div class="header-title">Muse 账号</div>
          <div class="header-sub">${a(e)}</div>
        </div>
      </div>
      <div class="header-actions">
        <button class="btn sm" id="btn-best-account" title="打开最充裕账号">⚡ 最充裕</button>
        <button class="icon-btn" id="btn-refresh-snapshot" aria-label="刷新状态">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </header>
    <main class="main-scroll">
      ${t.length===0?`<div class="empty-state">${v?"电脑端还没有添加 Muse 账号":"正在连接电脑端 Muse Switcher…"}</div>`:`<div class="section-list">
              ${t.map(s=>{const i=s.avatarUrl?`<img src="${a(s.avatarUrl)}" alt="" />`:a(V(s.alias));return`
                    <article class="account-card ${v?.activeAccountId===s.id?"active-desktop":""}" data-open-account="${a(s.id)}">
                      <div class="acc-top">
                        <div class="avatar">${i}</div>
                        <div class="acc-meta">
                          <div class="acc-name-row">
                            <span class="acc-name">${s.pinned?"📌 ":""}${a(s.alias)}</span>
                            ${te(s)}
                          </div>
                          <div class="acc-email">${a(s.email||"点击进入对话")}</div>
                        </div>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                      </div>
                      ${ne(s)}
                    </article>
                  `}).join("")}
            </div>`}
    </main>
    ${j()}
  `}function oe(n){const t=v?.accounts.find(p=>p.id===n),e=C.get(n),s=U.get(n),i=[...e?.messages??[]];s&&Date.now()-s.atMs<45e3&&(i.some(h=>h.role==="user"&&h.content.trim()===s.text.trim())||i.push({role:"user",content:s.text}));const o=!!(e?.isGenerating||t?.botState==="working"),f=!!(e?.hasPendingApproval||t?.botState==="needs_auth"),b=v?.quickPrompts??[];return`
    <header class="app-header">
      <div class="header-left">
        <button class="icon-btn" id="btn-back-list" aria-label="返回">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <div class="avatar sm">${t?.avatarUrl?`<img src="${a(t.avatarUrl)}" alt="" />`:a(V(t?.alias||"M"))}</div>
        <div style="min-width:0">
          <div class="header-title" style="font-size:16px">${a(t?.alias||"Muse")}</div>
          <div class="header-sub">${o?"Muse 正在生成回复…":a(e?.title||t?.email||"已连接")}</div>
        </div>
      </div>
      <div class="header-actions">
        <button class="btn sm" id="btn-handoff-chat" title="带上下文切到最充裕号继续聊">↪ 续聊</button>
        <button class="icon-btn" id="btn-new-chat" title="新对话" aria-label="新对话">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </button>
        <button class="icon-btn" id="btn-refresh-chat" title="刷新消息" aria-label="刷新消息">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </header>
    ${f?`<div class="approval-banner">
            <span>⚠️ 该账号有待确认的工具授权</span>
            <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
          </div>`:""}
    <div class="chat-messages" id="chat-messages-scroll">
      ${i.length===0?`<div class="empty-state">${e?"当前会话暂无消息，直接发一条消息开始吧":"正在从电脑端读取当前对话…"}</div>`:i.map(p=>`
                <div class="msg-row ${p.role}">
                  <div class="bubble">${J(p.content)}</div>
                </div>
              `).join("")}
      ${o?`<div class="msg-row assistant">
              <div class="bubble" style="display:flex;align-items:center;gap:8px;color:var(--text-muted)">
                <span class="pulse-dot" style="color:var(--primary)"></span>
                <span>Muse 正在处理中…</span>
              </div>
            </div>`:""}
    </div>
    ${b.length?`<div class="quick-chips">
            ${b.map(p=>`<button class="chip" data-quick-prompt="${a(p.content)}">${a(p.label)}</button>`).join("")}
          </div>`:""}
    <div class="composer-bar">
      <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${a(t?.alias||"Muse")} 发消息…"></textarea>
      <button id="btn-send-chat" class="send-btn" ${E?"disabled":""} aria-label="发送">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
      </button>
    </div>
  `}function re(){const n=v?.groups??[];return`
    <header class="app-header">
      <div class="header-left">
        <span class="conn-dot ${B()}"></span>
        <div>
          <div class="header-title">多账号群聊</div>
          <div class="header-sub">支持 @成员 与 @Muse 自动选号</div>
        </div>
      </div>
      <div class="header-actions">
        <button class="icon-btn" id="btn-refresh-snapshot" aria-label="刷新">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </header>
    <main class="main-scroll">
      ${n.length===0?'<div class="empty-state">电脑端还没有创建群聊，可在电脑端「群聊室」新建</div>':`<div class="section-list">
              ${n.map(t=>`
                  <article class="group-card" data-open-group="${a(t.id)}">
                    <div class="acc-top">
                      <div class="avatar" style="background:linear-gradient(135deg,#6366f1,#8b5cf6)">群</div>
                      <div class="acc-meta">
                        <div class="acc-name-row">
                          <span class="acc-name">${a(t.name)}</span>
                          <span class="badge">${t.members.length} 成员</span>
                        </div>
                        <div class="acc-email">${a(t.lastPreview||`${t.messageCount} 条消息`)}</div>
                      </div>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                    </div>
                  </article>
                `).join("")}
            </div>`}
    </main>
    ${j()}
  `}function ae(n){const t=P.get(n)||v?.groups.find(i=>i.id===n),e=t?.messages??[],s=t?.members??[];return`
    <header class="app-header">
      <div class="header-left">
        <button class="icon-btn" id="btn-back-list" aria-label="返回">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <div style="min-width:0">
          <div class="header-title" style="font-size:16px">${a(t?.name||"群聊")}</div>
          <div class="header-sub">${s.length} 位成员 · ${a(t?.workflowMode||"parallel")}</div>
        </div>
      </div>
      <div class="header-actions">
        <button class="icon-btn" id="btn-refresh-group" aria-label="刷新群聊">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </header>
    <div class="chat-messages" id="chat-messages-scroll">
      ${e.length===0?'<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>':e.map(i=>{const o=i.role==="user",f=i.status==="streaming"||i.status==="pending"?'<span class="badge working"><span class="pulse-dot"></span>回复中</span>':i.status==="error"||i.status==="needs_auth"?`<span class="badge err">${i.status==="needs_auth"?"待授权":"失败"}</span>`:"";return`
                  <div class="msg-row ${o?"user":"assistant"}">
                    ${o?"":`<div class="msg-sender">${a(i.senderName)} ${f}</div>`}
                    <div class="bubble">${J(i.content||i.error||(i.status==="pending"?"等待响应…":""))}</div>
                  </div>
                `}).join("")}
    </div>
    <div class="quick-chips">
      <button class="chip" data-mention="@Muse ">@Muse 自动选号</button>
      ${s.map(i=>`<button class="chip" data-mention="@${a(i.name)} ">@${a(i.name)}</button>`).join("")}
    </div>
    <div class="composer-bar">
      <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
      <button id="btn-send-group" class="send-btn" ${E?"disabled":""} aria-label="发送">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
      </button>
    </div>
  `}function le(){const n=r?.config;return`
    <header class="app-header">
      <div class="header-left">
        <span class="conn-dot ${B()}"></span>
        <div>
          <div class="header-title">连接状态</div>
          <div class="header-sub">${m.hostOnline?"电脑端在线":m.error||"等待连接"}</div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>当前配对信息</h2>
        <div class="kv-row"><span>连接方式</span><span>${n?.mode==="relay"?"公网端到端加密 Relay":"局域网 / Tailscale 直连"}</span></div>
        <div class="kv-row"><span>目标地址</span><span>${a(n?.mode==="relay"?n.relayUrl:n?.hostUrl||"-")}</span></div>
        <div class="kv-row"><span>电脑端主机</span><span>${a(v?.hostName||"-")} (${a(v?.platform||"-")})</span></div>
        <div class="kv-row"><span>桌面端版本</span><span>${v?.appVersion?`v${a(v.appVersion)}`:"-"}</span></div>
        <div class="kv-row"><span>往返延迟</span><span>${m.latencyMs!=null?`${m.latencyMs} ms`:"-"}</span></div>
        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button id="btn-copy-pair-url" class="btn" style="flex:1">复制配对链接</button>
          <button id="btn-reconnect" class="btn primary" style="flex:1">重新连接</button>
          <button id="btn-unpair" class="btn danger" style="flex:1">解除配对</button>
        </div>
      </div>
      <div class="card">
        <h2>添加到手机主屏幕</h2>
        <p style="margin-bottom:0">• <strong>iPhone Safari</strong>：点底部「分享」按钮 →「添加到主屏幕」，即可像原生 App 一样全屏打开。<br/>• <strong>Android Chrome</strong>：点右上角菜单 →「安装应用 / 添加到主屏幕」。</p>
      </div>
    </main>
    ${j()}
  `}function d(){const n=document.getElementById("app");if(!n)return;const t=document.activeElement,e=t?.id||"",s=t&&(e==="chat-input"||e==="group-input"||e==="pair-url-input")?t.value:null;if(r?l?n.innerHTML=oe(l):g?n.innerHTML=ae(g):x==="groups"?n.innerHTML=re():x==="connection"?n.innerHTML=le():n.innerHTML=ie():n.innerHTML=se(),s!==null&&e){const o=document.getElementById(e);o&&(o.value=s,o.focus())}const i=document.getElementById("chat-messages-scroll");if(i){const o=i.querySelectorAll(".msg-row").length;o!==S&&(i.scrollTop=i.scrollHeight,S=o)}else S=0;de()}async function M(n=!0){if(r)try{v=await r.rpc("relay.snapshot"),d()}catch(t){n||c(t instanceof Error?t.message:"刷新失败"),d()}}async function $(n,t=!0){if(r)try{const e=await r.rpc("relay.getChat",{accountId:n});C.set(n,e),l===n&&d()}catch(e){t||c(e instanceof Error?e.message:"读取对话失败")}}async function T(n,t=!0){if(r)try{const e=await r.rpc("relay.getGroup",{groupId:n});P.set(n,e),g===n&&d()}catch(e){t||c(e instanceof Error?e.message:"读取群聊失败")}}function ce(){O&&window.clearInterval(O),O=window.setInterval(()=>{!r||document.hidden||(l?$(l,!0):g?T(g,!0):M(!0))},2400)}async function q(n){R(n),r?.destroy(),r=new ee(n,t=>{m=t;const e=document.querySelector(".conn-dot");e&&(e.className=`conn-dot ${B()}`)}),d(),await r.connect(),n.mode==="relay"?window.setTimeout(()=>void M(!0),600):await M(!1),ce()}function de(){document.getElementById("btn-pair-submit")?.addEventListener("click",()=>{const e=document.getElementById("pair-url-input")?.value||"",s=_(e,window.location.origin);if(!s){/^wss?:\/\//i.test(e.trim())||e.includes(".workers.dev")?c("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴",4e3):c("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接",3200);return}D(s),q(s),c("配对成功，正在连接电脑端…")}),document.querySelectorAll("[data-tab]").forEach(e=>{e.addEventListener("click",()=>{x=e.dataset.tab||"accounts",l=null,g=null,d(),M(!0)})}),document.getElementById("btn-refresh-snapshot")?.addEventListener("click",async()=>{c("正在同步电脑端状态…",1200);try{await r?.rpc("relay.refreshQuota",{})}catch{}await M(!1)}),document.getElementById("btn-best-account")?.addEventListener("click",async()=>{if(r)try{const e=await r.rpc("relay.switchBest",{handoff:!1});e?.accountId&&(l=e.accountId,S=0,c(`已切换至最充裕号：${e.alias||""}`),d(),await $(e.accountId,!1))}catch(e){c(e instanceof Error?e.message:"切换失败")}}),document.querySelectorAll("[data-open-account]").forEach(e=>{e.addEventListener("click",()=>{const s=e.dataset.openAccount;s&&(l=s,S=0,d(),$(s,!1))})}),document.querySelectorAll("[data-open-group]").forEach(e=>{e.addEventListener("click",()=>{const s=e.dataset.openGroup;s&&(g=s,S=0,d(),T(s,!1))})}),document.getElementById("btn-back-list")?.addEventListener("click",()=>{l=null,g=null,d(),M(!0)}),document.getElementById("btn-refresh-chat")?.addEventListener("click",()=>{l&&$(l,!1)}),document.getElementById("btn-refresh-group")?.addEventListener("click",()=>{g&&T(g,!1)}),document.getElementById("btn-new-chat")?.addEventListener("click",async()=>{if(!(!l||!r))try{await r.rpc("relay.newChat",{accountId:l}),C.delete(l),U.delete(l),c("已开启新对话"),d(),window.setTimeout(()=>l&&void $(l,!0),1200)}catch(e){c(e instanceof Error?e.message:"开启新对话失败")}}),document.getElementById("btn-handoff-chat")?.addEventListener("click",async()=>{if(!(!l||!r)){c("正在提取上下文并切换最充裕号…");try{const e=await r.rpc("relay.switchBest",{currentAccountId:l,handoff:!0});e?.accountId&&(l=e.accountId,S=0,c(`已续聊切换至 ${e.alias||"最充裕号"}`),d(),window.setTimeout(()=>l&&void $(l,!0),1e3))}catch(e){c(e instanceof Error?e.message:"跨号续聊失败")}}}),document.getElementById("btn-approve-pending")?.addEventListener("click",async()=>{if(!(!l||!r))try{await r.rpc("relay.approvePending",{accountId:l}),c("已发送允许指令"),window.setTimeout(()=>l&&void $(l,!0),900)}catch(e){c(e instanceof Error?e.message:"授权操作失败")}}),document.querySelectorAll("[data-quick-prompt]").forEach(e=>{e.addEventListener("click",()=>{const s=document.getElementById("chat-input");s&&(s.value=e.dataset.quickPrompt||"",s.focus())})}),document.querySelectorAll("[data-mention]").forEach(e=>{e.addEventListener("click",()=>{const s=document.getElementById("group-input");if(!s)return;const i=e.dataset.mention||"";s.value=s.value?`${s.value.trimEnd()} ${i}`:i,s.focus()})});const n=async()=>{const e=document.getElementById("chat-input");if(!e||!l||!r||E)return;const s=e.value.trim();if(!s)return;const i=l;E=!0,e.value="",U.set(i,{text:s,atMs:Date.now()}),d();try{await r.rpc("relay.sendChat",{accountId:i,text:s},35e3),c("已发送，等待 Muse 回复…",1500),window.setTimeout(()=>l===i&&void $(i,!0),900)}catch(o){c(o instanceof Error?o.message:"发送失败")}finally{E=!1,d()}};document.getElementById("btn-send-chat")?.addEventListener("click",()=>void n()),document.getElementById("chat-input")?.addEventListener("keydown",e=>{e.key==="Enter"&&!e.shiftKey&&!e.isComposing&&(e.preventDefault(),n())});const t=async()=>{const e=document.getElementById("group-input");if(!e||!g||!r||E)return;const s=e.value.trim();if(!s)return;const i=g;E=!0,e.value="",d();try{await r.rpc("relay.sendGroup",{groupId:i,text:s},35e3),await T(i,!0)}catch(o){c(o instanceof Error?o.message:"群聊发送失败")}finally{E=!1,d()}};document.getElementById("btn-send-group")?.addEventListener("click",()=>void t()),document.getElementById("group-input")?.addEventListener("keydown",e=>{e.key==="Enter"&&!e.shiftKey&&!e.isComposing&&(e.preventDefault(),t())}),document.getElementById("btn-copy-pair-url")?.addEventListener("click",async()=>{if(!r)return;const e=Y(r.config);try{await navigator.clipboard.writeText(e),c("已复制完整配对链接，可在 Safari 直接打开")}catch{c("请直接复制浏览器地址栏链接即可",2800)}}),document.getElementById("btn-reconnect")?.addEventListener("click",()=>{r&&(q(r.config),c("正在重新连接…"))}),document.getElementById("btn-unpair")?.addEventListener("click",()=>{r?.destroy(),r=null,v=null,C.clear(),P.clear(),l=null,g=null,X(),c("已解除配对"),d()})}"serviceWorker"in navigator&&window.location.protocol!=="file:"&&window.addEventListener("load",()=>{navigator.serviceWorker.register("./sw.js").catch(()=>{})});const ue=Z(),W=ue||Q();W?q(W):d();
