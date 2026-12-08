(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const s of document.querySelectorAll('link[rel="modulepreload"]'))o(s);new MutationObserver(s=>{for(const i of s)if(i.type==="childList")for(const r of i.addedNodes)r.tagName==="LINK"&&r.rel==="modulepreload"&&o(r)}).observe(document,{childList:!0,subtree:!0});function n(s){const i={};return s.integrity&&(i.integrity=s.integrity),s.referrerPolicy&&(i.referrerPolicy=s.referrerPolicy),s.crossOrigin==="use-credentials"?i.credentials="include":s.crossOrigin==="anonymous"?i.credentials="omit":i.credentials="same-origin",i}function o(s){if(s.ep)return;s.ep=!0;const i=n(s);fetch(s.href,i)}})();const K="muse_mobile_relay_conn_v1";function pe(t){const e=t.length%4===0?"":"=".repeat(4-t.length%4),n=(t+e).replace(/-/g,"+").replace(/_/g,"/"),o=atob(n),s=new Uint8Array(o.length);for(let i=0;i<o.length;i++)s[i]=o.charCodeAt(i);return s}function z(t){let e="";for(let n=0;n<t.length;n++)e+=String.fromCharCode(t[n]);return btoa(e)}function V(t){const e=atob(t),n=new Uint8Array(e.length);for(let o=0;o<e.length;o++)n[o]=e.charCodeAt(o);return n}function Z(t,e){const n=(t||"").trim();if(!n)return null;let o="",s=e||"";if(n.includes("#")){const $=n.indexOf("#"),g=n.slice(0,$);if(o=n.slice($+1),/^https?:\/\//i.test(g))try{s=new URL(g).origin}catch{}}else if(n.includes("?")){const $=n.indexOf("?"),g=n.slice(0,$);if(o=n.slice($+1),/^https?:\/\//i.test(g))try{s=new URL(g).origin}catch{}}else if(n.includes("="))o=n;else return null;const i=new URLSearchParams(o),r=(i.get("relay")||"").trim(),p=(i.get("room")||"").trim(),m=(i.get("key")||"").trim();if(r&&p&&m)return{mode:"relay",relayUrl:r.replace(/\/+$/,""),roomId:p,e2eeKey:m};const h=(i.get("pair")||i.get("token")||"").trim(),b=(i.get("host")||s||"").trim().replace(/\/+$/,"");return h&&b&&/^https?:\/\//i.test(b)?{mode:"lan",hostUrl:b,token:h}:null}function he(){try{const t=localStorage.getItem(K);if(!t)return null;const e=JSON.parse(t);if(e&&e.mode==="lan"&&e.hostUrl&&e.token||e&&e.mode==="relay"&&e.relayUrl&&e.roomId&&e.e2eeKey)return e}catch{}return null}function X(t){return t.mode==="relay"?`#relay=${encodeURIComponent(t.relayUrl)}&room=${encodeURIComponent(t.roomId)}&key=${encodeURIComponent(t.e2eeKey)}`:typeof window<"u"&&window.location.origin===t.hostUrl?`#pair=${encodeURIComponent(t.token)}`:`#host=${encodeURIComponent(t.hostUrl)}&pair=${encodeURIComponent(t.token)}`}function fe(t){return`${typeof window<"u"?`${window.location.origin}${window.location.pathname}`:"https://lucaisgrowing.github.io/muse-switcher/mobile/"}${X(t)}`}function ee(t){try{const e=X(t);window.location.hash!==e&&window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}${e}`)}catch{}}function te(t){try{localStorage.setItem(K,JSON.stringify(t))}catch{}ee(t)}function me(){try{localStorage.removeItem(K)}catch{}try{window.history.replaceState(null,"",window.location.pathname+window.location.search)}catch{}}function ge(){const t=window.location.hash||"";if(!t||t.length<4)return null;const e=Z(window.location.href,window.location.origin);return e&&te(e),e}class ve{constructor(e,n){this.ws=null,this.cryptoKey=null,this.pending=new Map,this.reconnectTimer=null,this.pingTimer=null,this.destroyed=!1,this.status={connected:!1,hostOnline:!1,latencyMs:null,error:null},this.cfg=e,this.onStatusChange=n}get config(){return this.cfg}emitStatus(e){this.status={...this.status,...e},this.onStatusChange(this.status)}async connect(){if(this.cfg.mode==="lan"){this.emitStatus({connected:!0,hostOnline:!0,error:null});return}if(!this.cryptoKey){const e=pe(this.cfg.e2eeKey);if(e.length!==32){this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效（需 32 字节）"});return}const n=e.buffer.slice(e.byteOffset,e.byteOffset+e.byteLength);this.cryptoKey=await crypto.subtle.importKey("raw",n,"AES-GCM",!1,["encrypt","decrypt"])}this.openWebSocket()}openWebSocket(){if(this.destroyed||this.cfg.mode!=="relay"||this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const n=`${this.cfg.relayUrl.replace(/^http:\/\//i,"ws://").replace(/^https:\/\//i,"wss://")}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;try{const o=new WebSocket(n);this.ws=o,o.onopen=()=>{this.emitStatus({connected:!0,error:null}),this.pingTimer&&window.clearInterval(this.pingTimer),this.pingTimer=window.setInterval(()=>{this.ws&&this.ws.readyState===WebSocket.OPEN&&this.ws.send(JSON.stringify({type:"ping",ts:Date.now()}))},22e3)},o.onmessage=s=>{this.handleWsMessage(String(s.data||""))},o.onerror=()=>{this.emitStatus({error:"中继连接异常，正在重试…"})},o.onclose=()=>{this.emitStatus({connected:!1,hostOnline:!1}),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null),this.destroyed||(this.reconnectTimer=window.setTimeout(()=>this.openWebSocket(),2500))}}catch(o){this.emitStatus({connected:!1,hostOnline:!1,error:o instanceof Error?o.message:"无法建立 WebSocket 连接"})}}async handleWsMessage(e){let n;try{n=JSON.parse(e)}catch{return}if(n.type==="presence"||n.type==="pong"){this.emitStatus({connected:!0,hostOnline:!!n.hostOnline,error:n.hostOnline?null:"电脑端 Muse Switcher 暂未在线"});return}if(n.type==="error"){const o=typeof n.id=="string"?n.id:"",s=n.message==="host_offline"?"电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联":String(n.message||"中继返回错误");if(o&&this.pending.has(o)){const i=this.pending.get(o);window.clearTimeout(i.timer),this.pending.delete(o),i.reject(new Error(s))}else this.emitStatus({hostOnline:n.message!=="host_offline",error:s});return}if(n.type==="e2ee"&&typeof n.iv=="string"&&typeof n.ct=="string"&&this.cryptoKey)try{const o=V(n.iv),s=V(n.ct),i=o.buffer.slice(o.byteOffset,o.byteOffset+o.byteLength),r=s.buffer.slice(s.byteOffset,s.byteOffset+s.byteLength),p=await crypto.subtle.decrypt({name:"AES-GCM",iv:i},this.cryptoKey,r),m=new TextDecoder().decode(p),h=JSON.parse(m);if(h.id&&this.pending.has(h.id)){const b=this.pending.get(h.id);window.clearTimeout(b.timer),this.pending.delete(h.id),h.ok?b.resolve(h.data):b.reject(new Error(h.error||"桌面端执行失败"))}}catch{}}async rpc(e,n={},o=25e3){const s=performance.now();if(this.cfg.mode==="lan"){const b=new AbortController,$=window.setTimeout(()=>b.abort(),o);try{const g=await fetch(`${this.cfg.hostUrl}/api/rpc`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${this.cfg.token}`},body:JSON.stringify({method:e,params:n}),signal:b.signal});if(window.clearTimeout($),g.status===401)throw new Error("配对令牌已失效，请在电脑端重新扫码配对");const E=await g.json(),ue=Math.round(performance.now()-s);if(!E.ok)throw new Error(E.error||`请求失败 (${g.status})`);return this.emitStatus({connected:!0,hostOnline:!0,latencyMs:ue,error:null}),E.data}catch(g){window.clearTimeout($);const E=g instanceof Error&&g.name==="AbortError"?"请求超时，请检查手机与电脑是否在同一网络":g instanceof Error?g.message:"连接电脑失败";throw this.emitStatus({connected:!1,hostOnline:!1,error:E}),new Error(E)}}if(this.cryptoKey||await this.connect(),!this.ws||this.ws.readyState!==WebSocket.OPEN)throw this.openWebSocket(),new Error("正在连接公网加密中继，请稍候重试…");const i=`m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`,r=new TextEncoder().encode(JSON.stringify({id:i,method:e,params:n})),p=crypto.getRandomValues(new Uint8Array(12)),m=await crypto.subtle.encrypt({name:"AES-GCM",iv:p},this.cryptoKey,r),h={v:1,type:"e2ee",id:i,iv:z(p),ct:z(new Uint8Array(m))};return new Promise((b,$)=>{const g=window.setTimeout(()=>{this.pending.delete(i),$(new Error("远程响应超时，请确认电脑端在线"))},o);this.pending.set(i,{resolve:E=>{this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Math.round(performance.now()-s),error:null}),b(E)},reject:$,timer:g}),this.ws.send(JSON.stringify(h))})}destroy(){this.destroyed=!0,this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.pingTimer&&window.clearInterval(this.pingTimer);for(const e of this.pending.values())window.clearTimeout(e.timer),e.reject(new Error("连接已关闭"));this.pending.clear();try{this.ws?.close()}catch{}this.ws=null}}const ne="muse_mobile_last_account_v1";let l=null,w={connected:!1,hostOnline:!1,latencyMs:null,error:null},v=null,u="account_chat",a=null,y=null,k=!1,L=!1,M=new Map,G=new Map,A=new Map,x=!1,P=null,q=null,N=null,C="",O="",T="";function c(t){return String(t??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function se(t){let e=c(t);return e=e.replace(/```([\s\S]*?)```/g,(n,o)=>`<pre><code>${o.trim()}</code></pre>`),e=e.replace(/`([^`\n]+)`/g,"<code>$1</code>"),e=e.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>"),e=e.replace(/(https?:\/\/[^\s<>"')]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'),e}function d(t,e=2200){P=t,Q(),q&&window.clearTimeout(q),q=window.setTimeout(()=>{P=null,Q()},e)}function Q(){let t=document.getElementById("muse-mobile-toast");if(!P){t?.remove();return}t||(t=document.createElement("div"),t.id="muse-mobile-toast",t.className="toast",document.body.appendChild(t)),t.textContent=P}function R(t){return(t||"M").trim().slice(0,1).toUpperCase()}function be(t){try{localStorage.setItem(ne,t)}catch{}}function we(){try{return localStorage.getItem(ne)}catch{return null}}function D(){return[...v?.accounts??[]].sort((e,n)=>+!!n.pinned-+!!e.pinned)}function ie(){const t=D();if(t.length===0){a=null;return}if(a&&t.some(n=>n.id===a))return;const e=we();if(e&&t.some(n=>n.id===e)){a=e;return}if(v?.activeAccountId&&t.some(n=>n.id===v.activeAccountId)){a=v.activeAccountId;return}a=t[0].id}function J(){return l?w.connected&&w.hostOnline?"ok":w.connected?"warn":"err":""}function oe(t){return t.botState==="needs_auth"?"warn":t.botState==="working"?"working":t.authState==="authenticated"?"ok":t.authState==="logged_out"?"err":""}function F(t){const e=t.quotaDetail;if(e){const o=e.planUsedPercent??t.quotaPercent??0;return o>=99&&e.extraLabel?{pct:e.extraUsedPercent??0,label:`基础满 · 额外 ${e.extraUsedPercent??0}%`,isExtra:!0}:{pct:o,label:`${e.planLabel||"基础"} ${o}%`,isExtra:!1}}const n=t.quotaPercent??0;return{pct:n,label:t.quotaText||(t.quotaPercent!=null?`已用 ${n}%`:"在线"),isExtra:!1}}function S(t){t.style.height="auto",t.style.height=`${Math.min(118,Math.max(32,t.scrollHeight))}px`}function re(t){const e=M.get(t.id),n=G.get(t.id),o=[...e?.messages??[]];n&&Date.now()-n.atMs<45e3&&(o.some(b=>b.role==="user"&&b.content.trim()===n.text.trim())||o.push({role:"user",content:n.text}));const s=!!(e?.isGenerating||t.botState==="working"),i=!!(e?.hasPendingApproval||t.botState==="needs_auth"),r=`${t.id}|${s?1:0}|${i?1:0}|${o.length}|${o[o.length-1]?.content.slice(-80)||""}|${e?1:0}`;if(!e&&o.length===0)return{fp:r,isWorking:s,needsApproval:i,html:`
        <div class="skeleton-wrap">
          <div class="skel-bubble" style="width:68%;align-self:flex-start"></div>
          <div class="skel-bubble" style="width:52%;align-self:flex-end"></div>
          <div class="skel-bubble" style="width:76%;align-self:flex-start;height:66px"></div>
        </div>
      `};const p=o.length===0?`<div class="empty-state">
          <div>当前会话暂无消息，直接发一条消息开始吧</div>
          <button class="btn sm" id="btn-sync-history-empty" style="margin-top:12px">↻ 重新同步历史记录</button>
        </div>`:`<div class="history-top-bar">
            <button class="history-pill-btn" id="btn-load-earlier">↑ 加载更早历史</button>
          </div>`+o.map(h=>{const b=Array.isArray(h.images)&&h.images.length>0?`<div class="msg-imgs">${h.images.map(g=>`<img class="msg-img" src="${c(g)}" alt="" loading="lazy" />`).join("")}</div>`:"",$=h.content?se(h.content):"";return`
            <div class="msg-row ${h.role}">
              <div class="bubble">${$}${b}</div>
            </div>
          `}).join("");return{fp:r,isWorking:s,needsApproval:i,html:p+(s?`<div class="msg-row assistant">
        <div class="bubble" style="display:inline-flex;align-items:center;gap:9px;color:var(--text-muted)">
          <span class="typing-dots"><i></i><i></i><i></i></span>
          <span style="font-size:13.5px">Muse 正在思考回复…</span>
        </div>
      </div>`:"")}}function ae(t){const e=t?.messages??[],n=e[e.length-1],o=`${t?.id||""}|${e.length}|${n?.status||""}|${n?.content.slice(-80)||""}`;if(e.length===0)return{fp:o,html:'<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>'};const s=e.map(i=>{const r=i.role==="user",p=i.status==="streaming"||i.status==="pending"?'<span class="badge working"><span class="pulse-dot"></span>回复中</span>':i.status==="error"||i.status==="needs_auth"?`<span class="badge err">${i.status==="needs_auth"?"待授权":"失败"}</span>`:"";return`
        <div class="msg-row ${r?"user":"assistant"}">
          ${r?"":`<div class="msg-sender">${c(i.senderName)} ${p}</div>`}
          <div class="bubble">${se(i.content||i.error||(i.status==="pending"?"等待响应…":""))}</div>
        </div>
      `}).join("");return{fp:o,html:s}}function ye(){return`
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
  `}function U(){if(!k)return"";const t=D(),e=v?.groups.length??0;return`
    <div class="switcher-backdrop" id="switcher-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="切换 Muse 账号">
      <div class="sheet-grabber-wrap" id="btn-close-sheet">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span class="conn-dot ${J()}"></span>
          <span>切换 Muse 账号 (${t.length})</span>
        </div>
        <button class="icon-btn" id="btn-sw-refresh" style="width:30px;height:30px" title="同步状态与额度" aria-label="同步状态">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
      ${t.length>0?`<div class="avatar-rail">
              ${t.map(n=>`
                    <button class="avatar-rail-btn ${u==="account_chat"&&a===n.id?"active":""}" data-switch-account="${c(n.id)}">
                      <div class="sw-av-wrap">
                        <div class="avatar lg">${n.avatarUrl?`<img src="${c(n.avatarUrl)}" alt="" />`:c(R(n.alias))}</div>
                        <span class="sw-status-dot ${oe(n)}"></span>
                      </div>
                      <span class="avatar-rail-name">${c(n.alias)}</span>
                    </button>
                  `).join("")}
            </div>`:""}
      <div class="switcher-list">
        ${t.length===0?'<div class="empty-state" style="padding:20px 10px">暂无账号，请先在电脑端添加</div>':t.map(n=>{const o=u==="account_chat"&&a===n.id,s=F(n),i=n.botState==="needs_auth"?'<span class="badge warn">待授权</span>':n.botState==="working"?'<span class="badge working"><span class="pulse-dot"></span>工作中</span>':"";return`
                    <button class="switcher-item ${o?"active":""}" data-switch-account="${c(n.id)}">
                      <div class="sw-meta">
                        <div class="sw-name-row">
                          <span class="sw-name">${n.pinned?"📌 ":""}${c(n.alias)}</span>
                          ${i}
                        </div>
                        <div class="sw-quota-mini">
                          <div class="quota-bar"><div class="quota-fill ${s.isExtra?"extra":s.pct>=98?"full":""}" style="width:${Math.min(100,Math.max(0,s.pct))}%"></div></div>
                          <span>${c(s.label)}</span>
                        </div>
                      </div>
                      ${o?'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>':""}
                    </button>
                  `}).join("")}
      </div>
      <div class="switcher-foot">
        <button class="sw-foot-btn" id="btn-sw-best">⚡ 最充裕</button>
        <button class="sw-foot-btn ${u==="groups"||u==="group_chat"?"active":""}" id="btn-sw-groups">💬 群聊${e?` (${e})`:""}</button>
        <button class="sw-foot-btn ${u==="connection"?"active":""}" id="btn-sw-conn">⚙️ 连接</button>
      </div>
    </div>
  `}function le(){const t=D(),e=t.find(s=>s.id===a)||t[0]||null,n=t.some(s=>s.botState==="needs_auth"),o=t.length;return`
    <button class="composer-av-btn" data-open-switcher="1" aria-expanded="${k?"true":"false"}" aria-label="切换 Muse 账号">
      <div class="composer-av-circle">
        ${e?.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(R(e?.alias||"M"))}
      </div>
      ${n?'<span class="composer-av-badge warn">!</span>':o>1?`<span class="composer-av-badge">${o}</span>`:""}
    </button>
  `}function ke(t){const e=t?v?.accounts.find(r=>r.id===t):null;if(!e)return`
      <header class="app-header">
        <div class="header-left">
          <span class="conn-dot ${J()}"></span>
          <div>
            <div class="header-title">Muse Switcher</div>
            <div class="header-sub">${c(w.error||"正在连接电脑端…")}</div>
          </div>
        </div>
        <div class="header-actions">
          <button class="icon-btn" id="btn-refresh-snapshot" aria-label="刷新">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </header>
      <main class="main-scroll">
        <div class="empty-state">${v?"电脑端还没有添加 Muse 账号":"正在连接电脑端 Muse Switcher…"}</div>
      </main>
      ${U()}
    `;const n=re(e);C=n.fp;const o=v?.quickPrompts??[],s=F(e),i=n.isWorking?"Muse 正在回复…":w.error?w.error:`${s.label}${w.latencyMs!=null?` · ${w.latencyMs}ms`:""}`;return`
    <header class="app-header">
      <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
        <div class="sw-av-wrap">
          <div class="avatar sm">${e.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(R(e.alias))}</div>
          <span class="sw-status-dot ${oe(e)}"></span>
        </div>
        <div style="min-width:0;text-align:left">
          <div class="header-title-row">
            <span class="header-title">${c(e.alias)}</span>
            <svg class="header-chevron ${k?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
          </div>
          <div class="header-sub" id="chat-header-sub">${c(i)}</div>
        </div>
      </button>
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
      ${n.needsApproval?`<div class="approval-banner">
              <span>⚠️ 该账号有待确认的工具授权</span>
              <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
            </div>`:""}
    </div>
    <div class="chat-messages" id="chat-messages-scroll">${n.html}</div>
    ${L&&o.length?`<div class="quick-chips">
            ${o.map(r=>`<button class="chip" data-quick-prompt="${c(r.content)}">${c(r.label)}</button>`).join("")}
          </div>`:""}
    <div class="composer-bar">
      ${le()}
      <div class="composer-pill">
        ${o.length?`<button class="composer-inline-btn ${L?"active":""}" id="btn-toggle-prompts" title="快捷指令" aria-label="快捷指令">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>
              </button>`:""}
        <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${c(e.alias)} 发消息…"></textarea>
        <button id="btn-send-chat" class="send-btn" ${x?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${U()}
  `}function $e(){const t=v?.groups??[];return`
    <header class="app-header">
      <div class="header-left">
        <button class="icon-btn" data-open-switcher="1" aria-label="切换账号">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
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
  `}function Ee(t){const e=A.get(t)||v?.groups.find(s=>s.id===t),n=ae(e);O=n.fp;const o=e?.members??[];return`
    <header class="app-header">
      <div class="header-left">
        <button class="icon-btn" id="btn-back-groups" aria-label="返回群聊列表">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <div style="min-width:0">
          <div class="header-title">${c(e?.name||"群聊")}</div>
          <div class="header-sub">${o.length} 位成员 · ${c(e?.workflowMode||"parallel")}</div>
        </div>
      </div>
      <div class="header-actions">
        <button class="icon-btn" id="btn-refresh-group" aria-label="刷新群聊">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </header>
    <div class="chat-messages" id="chat-messages-scroll">${n.html}</div>
    <div class="quick-chips">
      <button class="chip" data-mention="@Muse ">@Muse 自动选号</button>
      ${o.map(s=>`<button class="chip" data-mention="@${c(s.name)} ">@${c(s.name)}</button>`).join("")}
    </div>
    <div class="composer-bar">
      ${le()}
      <div class="composer-pill">
        <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
        <button id="btn-send-group" class="send-btn" ${x?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${U()}
  `}function Se(){const t=l?.config;return`
    <header class="app-header">
      <div class="header-left">
        <button class="icon-btn" data-open-switcher="1" aria-label="切换账号">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <div>
          <div class="header-title">连接状态</div>
          <div class="header-sub">${w.hostOnline?"电脑端在线":w.error||"等待连接"}</div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>当前配对信息</h2>
        <div class="kv-row"><span>连接方式</span><span>${t?.mode==="relay"?"公网端到端加密 Relay":"局域网 / Tailscale 直连"}</span></div>
        <div class="kv-row"><span>目标地址</span><span>${c(t?.mode==="relay"?t.relayUrl:t?.hostUrl||"-")}</span></div>
        <div class="kv-row"><span>电脑端主机</span><span>${c(v?.hostName||"-")} (${c(v?.platform||"-")})</span></div>
        <div class="kv-row"><span>桌面端版本</span><span>${v?.appVersion?`v${c(v.appVersion)}`:"-"}</span></div>
        <div class="kv-row"><span>往返延迟</span><span>${w.latencyMs!=null?`${w.latencyMs} ms`:"-"}</span></div>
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
  `}function j(t){if(u!=="account_chat"||a!==t)return!1;const e=v?.accounts.find(p=>p.id===t),n=document.getElementById("chat-messages-scroll");if(!e||!n)return!1;const o=re(e);if(o.fp===C)return!0;const s=n.scrollHeight-n.scrollTop-n.clientHeight<120;C=o.fp,n.innerHTML=o.html,de(),s&&(n.scrollTop=n.scrollHeight);const i=document.getElementById("chat-header-sub");if(i){const p=F(e);i.textContent=o.isWorking?"Muse 正在回复…":`${p.label}${w.latencyMs!=null?` · ${w.latencyMs}ms`:""}`}const r=document.getElementById("approval-banner-slot");return r&&(r.innerHTML=o.needsApproval?`<div class="approval-banner">
          <span>⚠️ 该账号有待确认的工具授权</span>
          <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
        </div>`:"",document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void ce())),!0}function xe(t){if(u!=="group_chat"||y!==t)return!1;const e=document.getElementById("chat-messages-scroll");if(!e)return!1;const n=A.get(t)||v?.groups.find(i=>i.id===t),o=ae(n);if(o.fp===O)return!0;const s=e.scrollHeight-e.scrollTop-e.clientHeight<120;return O=o.fp,e.innerHTML=o.html,s&&(e.scrollTop=e.scrollHeight),!0}function f(t=!1){const e=document.getElementById("app");if(!e)return;const n=document.activeElement,o=n?.id||"",s=n&&(o==="chat-input"||o==="group-input"||o==="pair-url-input")?n.value:null;if(l?u==="group_chat"&&y?e.innerHTML=Ee(y):u==="groups"?e.innerHTML=$e():u==="connection"?e.innerHTML=Se():(ie(),e.innerHTML=ke(a)):e.innerHTML=ye(),s!==null&&o){const r=document.getElementById(o);r&&(r.value=s,r instanceof HTMLTextAreaElement&&S(r),r.focus())}const i=document.getElementById("chat-messages-scroll");i&&t&&(i.scrollTop=i.scrollHeight),Ce()}async function B(t=!0){if(l)try{const e=a,n=await l.rpc("relay.snapshot"),o=JSON.stringify({a:n.accounts.map(i=>[i.id,i.alias,i.authState,i.botState,i.quotaPercent,i.quotaText]),g:n.groups.map(i=>[i.id,i.messageCount])});v=n,ie();const s=!e&&!!a;s||!k&&o!==T&&u!=="account_chat"?(T=o,f(s)):o!==T&&(T=o,a&&!j(a)&&!k&&f(!1)),u==="account_chat"&&a&&(!M.has(a)||a!==e)&&I(a,!0)}catch(e){t||d(e instanceof Error?e.message:"刷新失败")}}async function I(t,e=!0){if(l)try{const n=M.has(t),o=await l.rpc("relay.getChat",{accountId:t});if(M.set(t,o),u==="account_chat"&&a===t){if(!j(t))f(!n);else if(!n){const s=document.getElementById("chat-messages-scroll");s&&(s.scrollTop=s.scrollHeight)}}}catch(n){e||d(n instanceof Error?n.message:"读取对话失败")}}async function _(t,e=!0){if(l)try{const n=A.has(t),o=await l.rpc("relay.getGroup",{groupId:t});A.set(t,o),u==="group_chat"&&y===t&&(xe(t)||f(!n))}catch(n){e||d(n instanceof Error?n.message:"读取群聊失败")}}function Be(){N&&window.clearInterval(N);let t=0;N=window.setInterval(()=>{!l||document.hidden||(t+=1,u==="account_chat"&&a?(I(a,!0),t%4===0&&B(!0)):u==="group_chat"&&y?_(y,!0):B(!0))},2400)}async function W(t){ee(t),l?.destroy(),l=new ve(t,e=>{w=e;const n=document.querySelector(".conn-dot");n&&(n.className=`conn-dot ${J()}`)}),f(!1),await l.connect(),t.mode==="relay"?window.setTimeout(()=>void B(!0),450):await B(!1),Be()}function H(t){a=t,be(t),u="account_chat",k=!1,L=!1,C="",f(!0),I(t,!1)}async function ce(){if(!(!a||!l))try{await l.rpc("relay.approvePending",{accountId:a}),d("已发送允许指令"),window.setTimeout(()=>a&&void I(a,!0),900)}catch(t){d(t instanceof Error?t.message:"授权操作失败")}}async function Ie(){if(!a||!l)return;const t=a,e=document.getElementById("btn-load-earlier");e&&(e.disabled=!0,e.textContent="正在加载更早历史…");try{const n=await l.rpc("relay.loadEarlierChat",{accountId:t},2e4);M.set(t,n),u==="account_chat"&&a===t&&(C="",j(t))}catch(n){d(n instanceof Error?n.message:"加载更早历史失败"),e&&(e.disabled=!1,e.textContent="↑ 加载更早历史")}}function de(){document.getElementById("btn-load-earlier")?.addEventListener("click",()=>void Ie()),document.getElementById("btn-sync-history-empty")?.addEventListener("click",()=>{a&&(d("正在同步当前账号历史记录…",1600),C="",I(a,!1))})}function Ce(){de(),document.getElementById("btn-pair-submit")?.addEventListener("click",()=>{const s=document.getElementById("pair-url-input")?.value||"",i=Z(s,window.location.origin);if(!i){/^wss?:\/\//i.test(s.trim())||s.includes(".workers.dev")?d("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴",4e3):d("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接",3200);return}te(i),W(i),d("配对成功，正在连接电脑端…")}),document.querySelectorAll("[data-open-switcher]").forEach(s=>{s.addEventListener("click",()=>{k=!k,f(!1)})}),document.getElementById("switcher-backdrop")?.addEventListener("click",()=>{k=!1,f(!1)}),document.getElementById("btn-close-sheet")?.addEventListener("click",()=>{k=!1,f(!1)}),document.querySelectorAll("[data-switch-account]").forEach(s=>{s.addEventListener("click",()=>{const i=s.dataset.switchAccount;i&&H(i)})}),document.getElementById("btn-sw-refresh")?.addEventListener("click",async()=>{d("正在同步全部账号状态…",1200);try{await l?.rpc("relay.refreshQuota",{})}catch{}T="",await B(!1),f(!1)}),document.getElementById("btn-sw-best")?.addEventListener("click",async()=>{if(l){k=!1;try{const s=await l.rpc("relay.switchBest",{handoff:!1});s?.accountId&&(d(`已切至最充裕号：${s.alias||""}`),H(s.accountId))}catch(s){d(s instanceof Error?s.message:"切换失败")}}}),document.getElementById("btn-sw-groups")?.addEventListener("click",()=>{k=!1,u="groups",y=null,f(!1),B(!0)}),document.getElementById("btn-sw-conn")?.addEventListener("click",()=>{k=!1,u="connection",f(!1)}),document.getElementById("btn-refresh-snapshot")?.addEventListener("click",async()=>{d("正在同步电脑端状态…",1200),T="",await B(!1),f(!1)}),document.querySelectorAll("[data-open-group]").forEach(s=>{s.addEventListener("click",()=>{const i=s.dataset.openGroup;i&&(y=i,u="group_chat",O="",f(!0),_(i,!1))})}),document.getElementById("btn-back-groups")?.addEventListener("click",()=>{y=null,u="groups",f(!1),B(!0)}),document.getElementById("btn-refresh-chat")?.addEventListener("click",()=>{a&&(C="",I(a,!1))}),document.getElementById("btn-refresh-group")?.addEventListener("click",()=>{y&&(O="",_(y,!1))}),document.getElementById("btn-new-chat")?.addEventListener("click",async()=>{if(!(!a||!l))try{await l.rpc("relay.newChat",{accountId:a}),M.delete(a),G.delete(a),C="",d("已开启新对话"),f(!0),window.setTimeout(()=>a&&void I(a,!0),1200)}catch(s){d(s instanceof Error?s.message:"开启新对话失败")}}),document.getElementById("btn-handoff-chat")?.addEventListener("click",async()=>{if(!(!a||!l)){d("正在提取上下文并切换最充裕号…");try{const s=await l.rpc("relay.switchBest",{currentAccountId:a,handoff:!0});s?.accountId&&(d(`已续聊切换至 ${s.alias||"最充裕号"}`),H(s.accountId))}catch(s){d(s instanceof Error?s.message:"跨号续聊失败")}}}),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void ce()),document.getElementById("btn-toggle-prompts")?.addEventListener("click",()=>{L=!L,f(!1)}),document.querySelectorAll("[data-quick-prompt]").forEach(s=>{s.addEventListener("click",()=>{const i=document.getElementById("chat-input");if(!i)return;i.value=s.dataset.quickPrompt||"",S(i),L=!1,f(!1);const r=document.getElementById("chat-input");r&&(r.value=s.dataset.quickPrompt||"",S(r),r.focus())})}),document.querySelectorAll("[data-mention]").forEach(s=>{s.addEventListener("click",()=>{const i=document.getElementById("group-input");if(!i)return;const r=s.dataset.mention||"";i.value=i.value?`${i.value.trimEnd()} ${r}`:r,S(i),i.focus()})});const t=document.getElementById("chat-input");t?.addEventListener("input",()=>S(t));const e=document.getElementById("group-input");e?.addEventListener("input",()=>S(e));const n=async()=>{const s=document.getElementById("chat-input");if(!s||!a||!l||x)return;const i=s.value.trim();if(!i)return;const r=a;x=!0,s.value="",S(s),G.set(r,{text:i,atMs:Date.now()}),j(r);const p=document.getElementById("btn-send-chat");p&&(p.disabled=!0);try{await l.rpc("relay.sendChat",{accountId:r,text:i},35e3),window.setTimeout(()=>a===r&&void I(r,!0),900)}catch(m){d(m instanceof Error?m.message:"发送失败")}finally{x=!1;const m=document.getElementById("btn-send-chat");m&&(m.disabled=!1)}};document.getElementById("btn-send-chat")?.addEventListener("click",()=>void n()),t?.addEventListener("keydown",s=>{s.key==="Enter"&&!s.shiftKey&&!s.isComposing&&(s.preventDefault(),n())});const o=async()=>{const s=document.getElementById("group-input");if(!s||!y||!l||x)return;const i=s.value.trim();if(!i)return;const r=y;x=!0,s.value="",S(s);const p=document.getElementById("btn-send-group");p&&(p.disabled=!0);try{await l.rpc("relay.sendGroup",{groupId:r,text:i},35e3),await _(r,!0)}catch(m){d(m instanceof Error?m.message:"群聊发送失败")}finally{x=!1;const m=document.getElementById("btn-send-group");m&&(m.disabled=!1)}};document.getElementById("btn-send-group")?.addEventListener("click",()=>void o()),e?.addEventListener("keydown",s=>{s.key==="Enter"&&!s.shiftKey&&!s.isComposing&&(s.preventDefault(),o())}),document.getElementById("btn-copy-pair-url")?.addEventListener("click",async()=>{if(!l)return;const s=fe(l.config);try{await navigator.clipboard.writeText(s),d("已复制完整配对链接，可在 Safari 直接打开")}catch{d("请直接复制浏览器地址栏链接即可",2800)}}),document.getElementById("btn-reconnect")?.addEventListener("click",()=>{l&&(W(l.config),d("正在重新连接…"))}),document.getElementById("btn-unpair")?.addEventListener("click",()=>{l?.destroy(),l=null,v=null,M.clear(),A.clear(),a=null,y=null,k=!1,me(),d("已解除配对"),f(!1)})}"serviceWorker"in navigator&&window.location.protocol!=="file:"&&window.addEventListener("load",()=>{navigator.serviceWorker.register("./sw.js").catch(()=>{})});const Me=ge(),Y=Me||he();Y?W(Y):f(!1);
