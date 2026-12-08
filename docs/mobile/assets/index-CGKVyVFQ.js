(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))n(i);new MutationObserver(i=>{for(const r of i)if(r.type==="childList")for(const a of r.addedNodes)a.tagName==="LINK"&&a.rel==="modulepreload"&&n(a)}).observe(document,{childList:!0,subtree:!0});function s(i){const r={};return i.integrity&&(r.integrity=i.integrity),i.referrerPolicy&&(r.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?r.credentials="include":i.crossOrigin==="anonymous"?r.credentials="omit":r.credentials="same-origin",r}function n(i){if(i.ep)return;i.ep=!0;const r=s(i);fetch(i.href,r)}})();const le="muse_mobile_relay_conn_v1";function Ce(t){const e=t.length%4===0?"":"=".repeat(4-t.length%4),s=(t+e).replace(/-/g,"+").replace(/_/g,"/"),n=atob(s),i=new Uint8Array(n.length);for(let r=0;r<n.length;r++)i[r]=n.charCodeAt(r);return i}function pe(t){let e="";for(let s=0;s<t.length;s++)e+=String.fromCharCode(t[s]);return btoa(e)}function he(t){const e=atob(t),s=new Uint8Array(e.length);for(let n=0;n<e.length;n++)s[n]=e.charCodeAt(n);return s}function be(t,e){const s=(t||"").trim();if(!s)return null;let n="",i=e||"";if(s.includes("#")){const E=s.indexOf("#"),m=s.slice(0,E);if(n=s.slice(E+1),/^https?:\/\//i.test(m))try{i=new URL(m).origin}catch{}}else if(s.includes("?")){const E=s.indexOf("?"),m=s.slice(0,E);if(n=s.slice(E+1),/^https?:\/\//i.test(m))try{i=new URL(m).origin}catch{}}else if(s.includes("="))n=s;else return null;const r=new URLSearchParams(n),a=(r.get("relay")||"").trim(),c=(r.get("room")||"").trim(),p=(r.get("key")||"").trim();if(a&&c&&p)return{mode:"relay",relayUrl:a.replace(/\/+$/,""),roomId:c,e2eeKey:p};const f=(r.get("pair")||r.get("token")||"").trim(),u=(r.get("host")||i||"").trim().replace(/\/+$/,"");return f&&u&&/^https?:\/\//i.test(u)?{mode:"lan",hostUrl:u,token:f}:null}function Te(){try{const t=localStorage.getItem(le);if(!t)return null;const e=JSON.parse(t);if(e&&e.mode==="lan"&&e.hostUrl&&e.token||e&&e.mode==="relay"&&e.relayUrl&&e.roomId&&e.e2eeKey)return e}catch{}return null}function me(t){return t.mode==="relay"?`#relay=${encodeURIComponent(t.relayUrl)}&room=${encodeURIComponent(t.roomId)}&key=${encodeURIComponent(t.e2eeKey)}`:typeof window<"u"&&window.location.origin===t.hostUrl?`#pair=${encodeURIComponent(t.token)}`:`#host=${encodeURIComponent(t.hostUrl)}&pair=${encodeURIComponent(t.token)}`}function _e(t){return`${typeof window<"u"?`${window.location.origin}${window.location.pathname}`:"https://lucaisgrowing.github.io/muse-switcher/mobile/"}${me(t)}`}function we(t){try{const e=me(t);window.location.hash!==e&&window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}${e}`)}catch{}}function ye(t){try{localStorage.setItem(le,JSON.stringify(t))}catch{}we(t)}function Ae(){try{localStorage.removeItem(le)}catch{}try{window.history.replaceState(null,"",window.location.pathname+window.location.search)}catch{}}function je(){const t=window.location.hash||"";if(!t||t.length<4)return null;const e=be(window.location.href,window.location.origin);return e&&ye(e),e}class Ue{constructor(e,s){this.ws=null,this.cryptoKey=null,this.pending=new Map,this.reconnectTimer=null,this.pingTimer=null,this.destroyed=!1,this.status={connected:!1,hostOnline:!1,latencyMs:null,error:null},this.cfg=e,this.onStatusChange=s}get config(){return this.cfg}emitStatus(e){this.status={...this.status,...e},this.onStatusChange(this.status)}async connect(){if(this.cfg.mode==="lan"){this.emitStatus({connected:!0,hostOnline:!0,error:null});return}if(!this.cryptoKey){const e=Ce(this.cfg.e2eeKey);if(e.length!==32){this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效（需 32 字节）"});return}const s=e.buffer.slice(e.byteOffset,e.byteOffset+e.byteLength);this.cryptoKey=await crypto.subtle.importKey("raw",s,"AES-GCM",!1,["encrypt","decrypt"])}this.openWebSocket()}openWebSocket(){if(this.destroyed||this.cfg.mode!=="relay"||this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const s=`${this.cfg.relayUrl.replace(/^http:\/\//i,"ws://").replace(/^https:\/\//i,"wss://")}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;try{const n=new WebSocket(s);this.ws=n,n.onopen=()=>{this.emitStatus({connected:!0,error:null}),this.pingTimer&&window.clearInterval(this.pingTimer),this.pingTimer=window.setInterval(()=>{this.ws&&this.ws.readyState===WebSocket.OPEN&&this.ws.send(JSON.stringify({type:"ping",ts:Date.now()}))},22e3)},n.onmessage=i=>{this.handleWsMessage(String(i.data||""))},n.onerror=()=>{this.emitStatus({error:"中继连接异常，正在重试…"})},n.onclose=()=>{this.emitStatus({connected:!1,hostOnline:!1}),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null),this.destroyed||(this.reconnectTimer=window.setTimeout(()=>this.openWebSocket(),2500))}}catch(n){this.emitStatus({connected:!1,hostOnline:!1,error:n instanceof Error?n.message:"无法建立 WebSocket 连接"})}}async handleWsMessage(e){let s;try{s=JSON.parse(e)}catch{return}if(s.type==="presence"||s.type==="pong"){this.emitStatus({connected:!0,hostOnline:!!s.hostOnline,error:s.hostOnline?null:"电脑端 Muse Switcher 暂未在线"});return}if(s.type==="error"){const n=typeof s.id=="string"?s.id:"",i=s.message==="host_offline"?"电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联":String(s.message||"中继返回错误");if(n&&this.pending.has(n)){const r=this.pending.get(n);window.clearTimeout(r.timer),this.pending.delete(n),r.reject(new Error(i))}else this.emitStatus({hostOnline:s.message!=="host_offline",error:i});return}if(s.type==="e2ee"&&typeof s.iv=="string"&&typeof s.ct=="string"&&this.cryptoKey)try{const n=he(s.iv),i=he(s.ct),r=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),a=i.buffer.slice(i.byteOffset,i.byteOffset+i.byteLength),c=await crypto.subtle.decrypt({name:"AES-GCM",iv:r},this.cryptoKey,a),p=new TextDecoder().decode(c),f=JSON.parse(p);if(f.id&&this.pending.has(f.id)){const u=this.pending.get(f.id);window.clearTimeout(u.timer),this.pending.delete(f.id),f.ok?u.resolve(f.data):u.reject(new Error(f.error||"桌面端执行失败"))}}catch{}}async rpc(e,s={},n=25e3){const i=performance.now();if(this.cfg.mode==="lan"){const u=new AbortController,E=window.setTimeout(()=>u.abort(),n);try{const m=await fetch(`${this.cfg.hostUrl}/api/rpc`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${this.cfg.token}`},body:JSON.stringify({method:e,params:s}),signal:u.signal});if(window.clearTimeout(E),m.status===401)throw new Error("配对令牌已失效，请在电脑端重新扫码配对");const L=await m.json(),te=Math.round(performance.now()-i);if(!L.ok)throw new Error(L.error||`请求失败 (${m.status})`);return this.emitStatus({connected:!0,hostOnline:!0,latencyMs:te,error:null}),L.data}catch(m){window.clearTimeout(E);const L=m instanceof Error&&m.name==="AbortError"?"请求超时，请检查手机与电脑是否在同一网络":m instanceof Error?m.message:"连接电脑失败";throw this.emitStatus({connected:!1,hostOnline:!1,error:L}),new Error(L)}}if(this.cryptoKey||await this.connect(),!this.ws||this.ws.readyState!==WebSocket.OPEN)throw this.openWebSocket(),new Error("正在连接公网加密中继，请稍候重试…");const r=`m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`,a=new TextEncoder().encode(JSON.stringify({id:r,method:e,params:s})),c=crypto.getRandomValues(new Uint8Array(12)),p=await crypto.subtle.encrypt({name:"AES-GCM",iv:c},this.cryptoKey,a),f={v:1,type:"e2ee",id:r,iv:pe(c),ct:pe(new Uint8Array(p))};return new Promise((u,E)=>{const m=window.setTimeout(()=>{this.pending.delete(r),E(new Error("远程响应超时，请确认电脑端在线"))},n);this.pending.set(r,{resolve:L=>{this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Math.round(performance.now()-i),error:null}),u(L)},reject:E,timer:m}),this.ws.send(JSON.stringify(f))})}destroy(){this.destroyed=!0,this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.pingTimer&&window.clearInterval(this.pingTimer);for(const e of this.pending.values())window.clearTimeout(e.timer),e.reject(new Error("连接已关闭"));this.pending.clear();try{this.ws?.close()}catch{}this.ws=null}}const ke="muse_mobile_last_account_v1",$e="https://github.com/lucaisgrowing/muse-switcher",Oe='<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.94c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>';let d=null,w={connected:!1,hostOnline:!1,latencyMs:null,error:null},b=null,h="account_chat",o=null,$=null,y=!1,k=!1,re=!1,j=!1,H=!1,M=new Map,W=new Map,Y=new Map,S=null,ce=new Map,z=new Map,D=new Map,A=!1,F=null,se=null,ne=null,x="",K="",q="";function l(t){return String(t??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function de(t){let e=l(t);return e=e.replace(/```([\s\S]*?)```/g,(s,n)=>`<pre><code>${n.trim()}</code></pre>`),e=e.replace(/`([^`\n]+)`/g,"<code>$1</code>"),e=e.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>"),e=e.replace(/(https?:\/\/[^\s<>"')]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'),e}function v(t,e=2200){F=t,ve(),se&&window.clearTimeout(se),se=window.setTimeout(()=>{F=null,ve()},e)}function ve(){let t=document.getElementById("muse-mobile-toast");if(!F){t?.remove();return}t||(t=document.createElement("div"),t.id="muse-mobile-toast",t.className="toast",document.body.appendChild(t)),t.textContent=F}function G(t){return(t||"M").trim().slice(0,1).toUpperCase()}function qe(t){try{localStorage.setItem(ke,t)}catch{}}function He(){try{return localStorage.getItem(ke)}catch{return null}}function ue(){return[...b?.accounts??[]].sort((e,s)=>+!!s.pinned-+!!e.pinned)}function P(){const t=ue();if(t.length===0){o=null;return}if(o&&t.some(s=>s.id===o))return;const e=He();if(e&&t.some(s=>s.id===e)){o=e;return}if(b?.activeAccountId&&t.some(s=>s.id===b.activeAccountId)){o=b.activeAccountId;return}o=t[0].id}function N(){return d?w.connected&&w.hostOnline?"ok":w.connected?"warn":"err":""}function Z(t){return t.botState==="needs_auth"?"warn":t.botState==="working"?"working":t.authState==="authenticated"?"ok":t.authState==="logged_out"?"err":""}function X(t){const e=t.quotaDetail;if(e){const n=e.planUsedPercent??t.quotaPercent??0;return n>=99&&e.extraLabel?{pct:e.extraUsedPercent??0,label:`基础满 · 额外 ${e.extraUsedPercent??0}%`,isExtra:!0}:{pct:n,label:`${e.planLabel||"基础"} ${n}%`,isExtra:!1}}const s=t.quotaPercent??0;return{pct:s,label:t.quotaText||(t.quotaPercent!=null?`已用 ${s}%`:"在线"),isExtra:!1}}function _(t){t.style.height="auto",t.style.height=`${Math.min(118,Math.max(32,t.scrollHeight))}px`}function Ee(t){const e=M.get(t.id),s=z.get(t.id),n=[...e?.messages??[]];s&&Date.now()-s.atMs<45e3&&(n.some(u=>u.role==="user"&&u.content.trim()===s.text.trim())||n.push({role:"user",content:s.text}));const i=!!(e?.isGenerating||t.botState==="working"),r=!!(e?.hasPendingApproval||t.botState==="needs_auth"),a=`${t.id}|${i?1:0}|${r?1:0}|${n.length}|${n[n.length-1]?.content.slice(-80)||""}|${e?1:0}`;if(!e&&n.length===0)return{fp:a,isWorking:i,needsApproval:r,html:`
        <div class="skeleton-wrap">
          <div class="skel-bubble" style="width:68%;align-self:flex-start"></div>
          <div class="skel-bubble" style="width:52%;align-self:flex-end"></div>
          <div class="skel-bubble" style="width:76%;align-self:flex-start;height:66px"></div>
        </div>
      `};const c=n.length===0?`<div class="empty-state">
          <div>当前会话暂无消息，直接发一条消息开始吧</div>
          <button class="btn sm" id="btn-sync-history-empty" style="margin-top:12px">↻ 重新同步历史记录</button>
        </div>`:`<div class="history-top-bar">
            <button class="history-pill-btn" id="btn-load-earlier">↑ 加载更早历史</button>
          </div>`+n.map((f,u)=>{const m=(u>0?n[u-1].role:null)!==f.role,L=Array.isArray(f.images)&&f.images.length>0?`<div class="msg-imgs">${f.images.map(Me=>`<img class="msg-img" src="${l(Me)}" alt="" loading="lazy" />`).join("")}</div>`:"",te=f.content?de(f.content):"",Ie=m?f.role==="assistant"?`<div class="msg-sender">
                    <span class="msg-mini-av">${t.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(G(t.alias))}</span>
                    <span>${l(t.alias)}</span>
                  </div>`:'<div class="msg-sender user-side"><span>我</span></div>':"";return`
            <div class="msg-row ${f.role}">
              ${Ie}
              <div class="bubble">${te}${L}</div>
            </div>
          `}).join("");return{fp:a,isWorking:i,needsApproval:r,html:c+(i?`<div class="msg-row assistant">
        <div class="bubble" style="display:inline-flex;align-items:center;gap:9px;color:var(--text-muted)">
          <span class="typing-dots"><i></i><i></i><i></i></span>
          <span style="font-size:13.5px">Muse 正在思考回复…</span>
        </div>
      </div>`:"")}}function xe(t){const e=t?.messages??[],s=e[e.length-1],n=`${t?.id||""}|${e.length}|${s?.status||""}|${s?.content.slice(-80)||""}`;if(e.length===0)return{fp:n,html:'<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>'};const i=e.map(r=>{const a=r.role==="user",c=r.status==="streaming"||r.status==="pending"?'<span class="badge working"><span class="pulse-dot"></span>回复中</span>':r.status==="error"||r.status==="needs_auth"?`<span class="badge err">${r.status==="needs_auth"?"待授权":"失败"}</span>`:"";return`
        <div class="msg-row ${a?"user":"assistant"}">
          ${a?"":`<div class="msg-sender">${l(r.senderName)} ${c}</div>`}
          <div class="bubble">${de(r.content||r.error||(r.status==="pending"?"等待响应…":""))}</div>
        </div>
      `}).join("");return{fp:n,html:i}}function T(){const t=d?w.hostOnline?`${d.config.mode==="relay"?"E2EE":"LAN"}${w.latencyMs!=null?` · ${w.latencyMs}ms`:""}`:w.error?"重连中":"连接中":"手机互联";return`
    <div class="brand-bar">
      <div class="brand-bar-left">
        <img class="brand-mini-ico" src="./icon-192.png" alt="" />
        <span class="brand-title">Muse Switcher</span>
      </div>
      <div class="brand-bar-right">
        ${d?`<button class="brand-status-pill ${h==="relay_settings"?"active":""}" id="btn-open-relay-settings" title="Relay 手机互联连接设置" aria-label="Relay 连接设置">
                <span class="conn-dot ${N()}"></span>
                <span id="brand-status-text">${l(t)}</span>
              </button>`:`<span class="brand-status-pill">
                <span class="conn-dot ${N()}"></span>
                <span>${l(t)}</span>
              </span>`}
        <a class="brand-gh-link" href="${$e}" target="_blank" rel="noopener noreferrer" title="Muse Switcher GitHub" aria-label="GitHub 开源仓库">
          ${Oe}
        </a>
      </div>
    </div>
  `}function U(){if(!d)return"";const t=b?.groups.length??0,e=h==="account_chat",s=h==="spaces",n=h==="groups"||h==="group_chat",i=h==="account_settings";return`
    <nav class="bottom-tabbar" aria-label="Muse 导航">
      <button class="tabbar-btn ${e?"active":""}" data-nav-tab="account_chat">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        <span>对话</span>
      </button>
      <button class="tabbar-btn ${s?"active":""}" data-nav-tab="spaces">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/></svg>
        <span>空间</span>
      </button>
      <button class="tabbar-btn ${n?"active":""}" data-nav-tab="groups">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        ${t>0?`<span class="tabbar-badge">${t}</span>`:""}
        <span>群聊</span>
      </button>
      <button class="tabbar-btn ${i?"active":""}" data-nav-tab="account_settings">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        <span>账号设置</span>
      </button>
    </nav>
  `}function Pe(){if(!k)return"";const t=o?b?.accounts.find(i=>i.id===o):null,e=o?W.get(o):null,s=e?.threads??[],n=e?.newSideChatLabel?`+ ${e.newSideChatLabel.replace(/^\+\s*/,"")}`:"+ 新对话";return`
    <div class="switcher-backdrop" id="threads-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="旁聊列表">
      <div class="sheet-grabber-wrap" id="btn-close-threads">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span>旁聊 · ${l(t?.alias||"Muse")}</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center">
          <button class="btn sm" id="btn-drawer-new-chat" data-new-side-label="${l(e?.newSideChatLabel||"")}">${l(n)}</button>
          <button class="icon-btn" id="btn-drawer-refresh-threads" style="width:30px;height:30px" title="刷新旁聊列表" aria-label="刷新旁聊">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
      <div class="switcher-list">
        ${re&&s.length===0?'<div class="empty-state" style="padding:24px 12px">正在从电脑端同步旁聊列表…</div>':s.length===0?`<div class="empty-state" style="padding:20px 12px">
                  <div>当前账号暂无旁聊，点右上角可新建或刷新</div>
                </div>`:s.map((i,r)=>`
                  <button class="thread-item ${i.active?"active":""}" data-select-thread-idx="${r}" data-thread-href="${l(i.href||"")}" data-thread-label="${l(i.title)}">
                    <div class="thread-ico">
                      ${i.isSideChat?'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>':'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'}
                      ${i.unread?'<span class="unread-dot" style="top:-2px;right:-2px"></span>':""}
                    </div>
                    <div class="thread-meta">
                      <div class="thread-title">${l(i.title)}</div>
                      ${i.preview?`<div class="thread-sub">${l(i.preview)}</div>`:""}
                    </div>
                    ${i.active?'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>':""}
                  </button>
                `).join("")}
      </div>
      <div class="switcher-foot">
        <button class="sw-foot-btn" id="btn-drawer-go-main">💬 主聊天</button>
        <button class="sw-foot-btn" id="btn-drawer-go-spaces">🗂️ 空间</button>
        <button class="sw-foot-btn" id="btn-drawer-go-acc-settings">⚙️ 账号设置</button>
      </div>
    </div>
  `}function Ne(){return`
    <header class="app-header">
      ${T()}
      <div class="header-main-row">
        <div class="header-left">
          <div class="avatar sm" style="background:transparent"><img src="./icon-192.png" alt="Muse Switcher" /></div>
          <div>
            <div class="header-title">手机互联 · 配对电脑</div>
            <div class="header-sub">通过一个移动端管理电脑上的全部 Muse 账号</div>
          </div>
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
  `}function O(){if(!y)return"";const t=ue();return`
    <div class="switcher-backdrop" id="switcher-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="切换 Muse 账号">
      <div class="sheet-grabber-wrap" id="btn-close-sheet">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span class="conn-dot ${N()}"></span>
          <span>切换 Muse 账号 (${t.length})</span>
        </div>
        <button class="icon-btn" id="btn-sw-refresh" style="width:30px;height:30px" title="同步状态与额度" aria-label="同步状态">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
      ${t.length>0?`<div class="avatar-rail">
              ${t.map(e=>`
                    <button class="avatar-rail-btn ${h==="account_chat"&&o===e.id?"active":""}" data-switch-account="${l(e.id)}">
                      <div class="sw-av-wrap">
                        <div class="avatar lg">${e.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(G(e.alias))}</div>
                        <span class="sw-status-dot ${Z(e)}"></span>
                      </div>
                      <span class="avatar-rail-name">${l(e.alias)}</span>
                    </button>
                  `).join("")}
            </div>`:""}
      <div class="switcher-list">
        ${t.length===0?'<div class="empty-state" style="padding:20px 10px">暂无账号，请先在电脑端添加</div>':t.map(e=>{const s=h==="account_chat"&&o===e.id,n=X(e),i=e.botState==="needs_auth"?'<span class="badge warn">待授权</span>':e.botState==="working"?'<span class="badge working"><span class="pulse-dot"></span>工作中</span>':"";return`
                    <button class="switcher-item ${s?"active":""}" data-switch-account="${l(e.id)}">
                      <div class="sw-meta">
                        <div class="sw-name-row">
                          <span class="sw-name">${e.pinned?"📌 ":""}${l(e.alias)}</span>
                          ${i}
                        </div>
                        <div class="sw-quota-mini">
                          <div class="quota-bar"><div class="quota-fill ${n.isExtra?"extra":n.pct>=98?"full":""}" style="width:${Math.min(100,Math.max(0,n.pct))}%"></div></div>
                          <span>${l(n.label)}</span>
                        </div>
                      </div>
                      ${s?'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>':""}
                    </button>
                  `}).join("")}
      </div>
      <div class="switcher-foot">
        <button class="sw-foot-btn" id="btn-sw-best">⚡ 最充裕</button>
        <button class="sw-foot-btn ${h==="account_settings"?"active":""}" id="btn-sw-acc-settings">⚙️ 账号设置</button>
        <button class="sw-foot-btn ${h==="relay_settings"?"active":""}" id="btn-sw-relay-conn">🔗 Relay 连接</button>
      </div>
    </div>
  `}function Se(){const t=ue(),e=t.find(i=>i.id===o)||t[0]||null,s=t.some(i=>i.botState==="needs_auth"),n=t.length;return`
    <button class="composer-av-btn" data-open-switcher="1" aria-expanded="${y?"true":"false"}" aria-label="切换 Muse 账号">
      <div class="composer-av-circle">
        ${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(G(e?.alias||"M"))}
      </div>
      ${s?'<span class="composer-av-badge warn">!</span>':n>1?`<span class="composer-av-badge">${n}</span>`:""}
    </button>
  `}function Ge(t){const e=t?b?.accounts.find(p=>p.id===t):null;if(!e)return`
      <header class="app-header">
        ${T()}
        <div class="header-main-row">
          <div class="header-left">
            <span class="conn-dot ${N()}"></span>
            <div>
              <div class="header-title">正在同步账号</div>
              <div class="header-sub">${l(w.error||"正在连接电脑端…")}</div>
            </div>
          </div>
          <div class="header-actions">
            <button class="icon-btn" id="btn-refresh-snapshot" aria-label="刷新">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
          </div>
        </div>
      </header>
      <main class="main-scroll">
        <div class="empty-state">${b?"电脑端还没有添加 Muse 账号":"正在连接电脑端 Muse Switcher…"}</div>
      </main>
      ${U()}
      ${O()}
    `;const s=Ee(e);x=s.fp;const n=b?.quickPrompts??[],i=X(e),a=!!W.get(e.id)?.threads?.some(p=>p.unread),c=s.isWorking?"Muse 正在回复…":w.error?w.error:i.label;return`
    <header class="app-header">
      ${T()}
      <div class="header-main-row">
        <button class="icon-btn hamburger-btn" id="btn-open-threads" title="旁聊与会话列表" aria-label="旁聊列表">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="16" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          ${a?'<span class="unread-dot"></span>':""}
        </button>
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(G(e.alias))}</div>
            <span class="sw-status-dot ${Z(e)}"></span>
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${l(e.alias)}</span>
              <svg class="header-chevron ${y?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub" id="chat-header-sub">${l(c)}</div>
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
      </div>
    </header>
    <div id="approval-banner-slot">
      ${s.needsApproval?`<div class="approval-banner">
              <span>⚠️ 该账号有待确认的工具授权</span>
              <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
            </div>`:""}
    </div>
    <div class="chat-messages" id="chat-messages-scroll">${s.html}</div>
    ${H&&n.length?`<div class="quick-chips">
            ${n.map(p=>`<button class="chip" data-quick-prompt="${l(p.content)}">${l(p.label)}</button>`).join("")}
          </div>`:""}
    <div class="composer-bar">
      ${Se()}
      <div class="composer-pill">
        ${n.length?`<button class="composer-inline-btn ${H?"active":""}" id="btn-toggle-prompts" title="快捷指令" aria-label="快捷指令">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>
              </button>`:""}
        <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${l(e.alias)} 发消息…"></textarea>
        <button id="btn-send-chat" class="send-btn" ${A?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${U()}
    ${Pe()}
    ${O()}
  `}function Re(){const t=o?b?.accounts.find(r=>r.id===o):null;if(S&&S.accountId===o){const r=S,a=r.tabs??[],c=r.items??[],p=r.actions??[],f=r.messages??[];return`
      <header class="app-header">
        ${T()}
        <div class="header-main-row">
          <div class="header-left">
            <button class="icon-btn" id="btn-back-spaces-list" aria-label="返回空间列表">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <div style="min-width:0">
              <div class="header-title">${l(r.title)}</div>
              <div class="header-sub">${l(t?.alias||"Muse")} · 空间内容</div>
            </div>
          </div>
          <div class="header-actions">
            ${r.hasComposer||f.length>0?'<button class="btn sm primary" id="btn-space-open-chat">💬 去对话</button>':""}
            <button class="icon-btn" id="btn-refresh-space-detail" title="刷新空间内容" aria-label="刷新空间内容">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
          </div>
        </div>
      </header>
      <main class="main-scroll">
        ${a.length>0?`<div class="sub-tabs">
                ${a.map(u=>`<button class="sub-tab ${u.active?"active":""}" data-open-space-href="${l(u.href||"")}" data-open-space-label="${l(u.label)}">${l(u.label)}</button>`).join("")}
              </div>`:""}
        ${p.length>0?`<div class="action-pills">
                ${p.slice(0,6).map(u=>`<button class="chip" data-space-action="${l(u.label)}">${l(u.label)}</button>`).join("")}
              </div>`:""}
        ${c.length>0?`<div class="spaces-list" style="margin-bottom:12px">
                ${c.map(u=>`
                  <button class="space-card" data-open-space-href="${l(u.href||"")}" data-open-space-label="${l(u.title)}">
                    <div class="space-card-meta">
                      <div class="space-card-title">${l(u.title)}</div>
                      ${u.subtitle?`<div class="space-card-sub">${l(u.subtitle)}</div>`:""}
                    </div>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>
                  </button>
                `).join("")}
              </div>`:""}
        ${f.length>0?`<div class="card">
                <h2>空间内最近记录</h2>
                <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
                  ${f.slice(-8).map(u=>`
                    <div class="msg-row ${u.role}" style="max-width:100%">
                      <div class="msg-sender ${u.role==="user"?"user-side":""}"><span>${u.role==="user"?"我":l(t?.alias||"Muse")}</span></div>
                      <div class="bubble">${de(u.content)}</div>
                    </div>
                  `).join("")}
                </div>
              </div>`:r.summaryText?`<div class="card">
                  <h2>${l(r.title)}</h2>
                  <div class="summary-pre">${l(r.summaryText)}</div>
                </div>`:`<div class="card">
                  <h2>${l(r.title)}</h2>
                  <p style="margin-bottom:0">该空间暂无可读文本内容，可点右上角 ↻ 刷新或切换到电脑端查看。</p>
                </div>`}
      </main>
      ${U()}
      ${O()}
    `}const e=o?Y.get(o):null,s=o?W.get(o)?.spaces??[]:[],n=(e?.spaces&&e.spaces.length>0?e.spaces:s)??[],i=e?.newSpaceLabel||"";return`
    <header class="app-header">
      ${T()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t?.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(G(t?.alias||"M"))}</div>
            ${t?`<span class="sw-status-dot ${Z(t)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">空间 · ${l(t?.alias||"Muse")}</span>
              <svg class="header-chevron ${y?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub">${n.length>0?`共 ${n.length} 个空间`:"同步当前账号的 Muse 空间"}</div>
          </div>
        </button>
        <div class="header-actions">
          ${i?`<button class="btn sm" id="btn-new-space" data-new-space-label="${l(i)}">+ 新建</button>`:""}
          <button class="icon-btn" id="btn-refresh-spaces" title="刷新空间列表" aria-label="刷新空间">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      ${j&&n.length===0?`<div class="skeleton-wrap">
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
            </div>`:n.length>0?`<div class="spaces-list">
                ${n.map(r=>`
                  <button class="space-card" data-open-space-href="${l(r.href||"")}" data-open-space-label="${l(r.title)}">
                    <div class="thread-ico">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/></svg>
                      ${r.unread?'<span class="unread-dot" style="top:-2px;right:-2px"></span>':""}
                    </div>
                    <div class="space-card-meta">
                      <div class="space-card-title">${l(r.title)}</div>
                      ${r.preview?`<div class="space-card-sub">${l(r.preview)}</div>`:""}
                    </div>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                  </button>
                `).join("")}
              </div>`:`<div class="card">
                <h2>${l(t?.alias||"当前账号")} · 空间</h2>
                <p>暂未扫描到空间条目，可点击下方重新同步，或在电脑端确认该账号已打开侧边栏。</p>
                <div style="display:flex;gap:8px;margin-top:12px">
                  <button class="btn primary sm" id="btn-spaces-reload" style="flex:1">↻ 重新同步空间</button>
                  <button class="btn sm" id="btn-spaces-focus-desktop" style="flex:1">🖥️ 在电脑端显示</button>
                </div>
              </div>`}
    </main>
    ${U()}
    ${O()}
  `}function De(){const t=b?.groups??[];return`
    <header class="app-header">
      ${T()}
      <div class="header-main-row">
        <div class="header-left">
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
      </div>
    </header>
    <main class="main-scroll">
      ${t.length===0?'<div class="empty-state">电脑端还没有创建群聊，可在电脑端「群聊室」新建</div>':`<div class="section-list">
              ${t.map(e=>`
                  <article class="group-card" data-open-group="${l(e.id)}">
                    <div class="acc-top">
                      <div class="avatar" style="background:linear-gradient(135deg,#6366f1,#8b5cf6)">群</div>
                      <div class="acc-meta">
                        <div class="acc-name-row">
                          <span class="acc-name">${l(e.name)}</span>
                          <span class="badge">${e.members.length} 成员</span>
                        </div>
                        <div class="acc-email">${l(e.lastPreview||`${e.messageCount} 条消息`)}</div>
                      </div>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                    </div>
                  </article>
                `).join("")}
            </div>`}
    </main>
    ${U()}
    ${O()}
  `}function Ke(t){const e=D.get(t)||b?.groups.find(i=>i.id===t),s=xe(e);K=s.fp;const n=e?.members??[];return`
    <header class="app-header">
      ${T()}
      <div class="header-main-row">
        <div class="header-left">
          <button class="icon-btn" id="btn-back-groups" aria-label="返回群聊列表">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <div style="min-width:0">
            <div class="header-title">${l(e?.name||"群聊")}</div>
            <div class="header-sub">${n.length} 位成员 · ${l(e?.workflowMode||"parallel")}</div>
          </div>
        </div>
        <div class="header-actions">
          <button class="icon-btn" id="btn-refresh-group" aria-label="刷新群聊">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
    </header>
    <div class="chat-messages" id="chat-messages-scroll">${s.html}</div>
    <div class="quick-chips">
      <button class="chip" data-mention="@Muse ">@Muse 自动选号</button>
      ${n.map(i=>`<button class="chip" data-mention="@${l(i.name)} ">@${l(i.name)}</button>`).join("")}
    </div>
    <div class="composer-bar">
      ${Se()}
      <div class="composer-pill">
        <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
        <button id="btn-send-group" class="send-btn" ${A?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${U()}
    ${O()}
  `}function We(){const t=o?b?.accounts.find(c=>c.id===o):null,e=t?.quotaDetail,s=t?X(t):null,n=ce.get(`${o||""}:settings`),i=n?.tabs??[],r=n?.items??[],a=n?.actions??[];return`
    <header class="app-header">
      ${T()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t?.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(G(t?.alias||"M"))}</div>
            ${t?`<span class="sw-status-dot ${Z(t)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${l(t?.alias||"Muse")} · 账号设置</span>
              <svg class="header-chevron ${y?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub">${l(t?.email||"单账号 Muse 网页设置与额度同步")}</div>
          </div>
        </button>
        <div class="header-actions">
          <button class="icon-btn" id="btn-set-open-muse-settings" title="重新同步 Muse 设置" aria-label="同步设置">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      ${t?`<div class="card">
              <h2>${l(t.alias)} · 额度与快捷控制</h2>
              ${t.email?`<div class="kv-row"><span>绑定邮箱</span><span>${l(t.email)}</span></div>`:""}
              <div class="kv-row"><span>${l(e?.planLabel||"基础额度")}</span><span>${l(e?.planValue||s?.label||"-")}</span></div>
              ${e?.planSubtext?`<div class="kv-row"><span>重置时间</span><span>${l(e.planSubtext)}</span></div>`:""}
              ${e?.extraLabel?`<div class="kv-row"><span>${l(e.extraLabel)}</span><span>${l(e.extraValue||`${e.extraUsedPercent??0}%`)}</span></div>`:""}
              <div class="settings-quick-grid">
                <button class="settings-quick-btn" id="btn-set-refresh-quota">⚡ 同步额度</button>
                <button class="settings-quick-btn" id="btn-set-reload-web">🔄 刷新网页</button>
                <button class="settings-quick-btn" id="btn-set-focus-desktop">🖥️ 电脑端显示</button>
                <button class="settings-quick-btn" id="btn-set-go-chat">💬 返回对话</button>
              </div>
            </div>`:""}
      <div class="card">
        <h2>${l(t?.alias||"当前账号")} · Muse 网页设置</h2>
        <p>${l(n?.url?n.url.replace(/^https?:\/\//,""):"正在从电脑端同步该账号的 Muse 网页设置…")}</p>
        ${i.length>0?`<div class="sub-tabs">
                ${i.map(c=>`<button class="sub-tab ${c.active?"active":""}" data-open-settings-href="${l(c.href||"")}" data-open-settings-label="${l(c.label)}">${l(c.label)}</button>`).join("")}
              </div>`:""}
        ${a.length>0?`<div class="action-pills">
                ${a.slice(0,6).map(c=>`<button class="chip" data-open-settings-label="${l(c.label)}">${l(c.label)}</button>`).join("")}
              </div>`:""}
        ${j&&!n?`<div class="skeleton-wrap">
                <div class="skel-bubble" style="width:100%;height:54px"></div>
                <div class="skel-bubble" style="width:100%;height:54px"></div>
              </div>`:r.length>0?`<div class="spaces-list">
                  ${r.slice(0,20).map(c=>`
                    <button class="space-card" data-open-settings-href="${l(c.href||"")}" data-open-settings-label="${l(c.title)}">
                      <div class="space-card-meta">
                        <div class="space-card-title">${l(c.title)}</div>
                        ${c.subtitle?`<div class="space-card-sub">${l(c.subtitle)}</div>`:""}
                      </div>
                      ${c.isToggle?`<span class="badge ${c.checked?"ok":""}">${c.checked?"已开启":"已关闭"}</span>`:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>'}
                    </button>
                  `).join("")}
                </div>`:n?.summaryText?`<div class="summary-pre">${l(n.summaryText)}</div>`:'<p style="margin-bottom:0">暂未读取到该账号的网页设置项，请点右上角 ↻ 重试或点上方「电脑端显示」直接查看。</p>'}
      </div>
    </main>
    ${U()}
    ${O()}
  `}function Ve(){const t=d?.config;return`
    <header class="app-header">
      ${T()}
      <div class="header-main-row">
        <div class="header-left">
          <button class="icon-btn" id="btn-back-from-relay" aria-label="返回">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <div>
            <div class="header-title">Muse Relay 互联设置</div>
            <div class="header-sub">${w.hostOnline?"电脑端在线":w.error||"等待连接"}</div>
          </div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>手机互联连接状态</h2>
        <div class="kv-row"><span>连接方式</span><span>${t?.mode==="relay"?"公网端到端加密 Relay":"局域网 / Tailscale 直连"}</span></div>
        <div class="kv-row"><span>目标地址</span><span>${l(t?.mode==="relay"?t.relayUrl:t?.hostUrl||"-")}</span></div>
        <div class="kv-row"><span>电脑端主机</span><span>${l(b?.hostName||"-")} (${l(b?.platform||"-")})</span></div>
        <div class="kv-row"><span>桌面端版本</span><span>${b?.appVersion?`v${l(b.appVersion)}`:"-"}</span></div>
        <div class="kv-row"><span>往返延迟</span><span>${w.latencyMs!=null?`${w.latencyMs} ms`:"-"}</span></div>
        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button id="btn-copy-pair-url" class="btn" style="flex:1">复制配对链接</button>
          <button id="btn-reconnect" class="btn primary" style="flex:1">重新连接</button>
          <button id="btn-unpair" class="btn danger" style="flex:1">解除配对</button>
        </div>
      </div>
      <div class="card">
        <h2>关于 Muse Switcher</h2>
        <p style="margin-bottom:0">• <strong>iPhone Safari</strong>：点底部「分享」→「添加到主屏幕」，即可全屏秒开并记住配对。<br/>• <strong>开源项目</strong>：<a href="${$e}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600">github.com/lucaisgrowing/muse-switcher</a></p>
      </div>
    </main>
    ${U()}
    ${O()}
  `}function ee(t){if(h!=="account_chat"||o!==t)return!1;const e=b?.accounts.find(c=>c.id===t),s=document.getElementById("chat-messages-scroll");if(!e||!s)return!1;const n=Ee(e);if(n.fp===x)return!0;const i=s.scrollHeight-s.scrollTop-s.clientHeight<120;x=n.fp,s.innerHTML=n.html,Le(),i&&(s.scrollTop=s.scrollHeight);const r=document.getElementById("chat-header-sub");if(r){const c=X(e);r.textContent=n.isWorking?"Muse 正在回复…":`${c.label}${w.latencyMs!=null?` · ${w.latencyMs}ms`:""}`}const a=document.getElementById("approval-banner-slot");return a&&(a.innerHTML=n.needsApproval?`<div class="approval-banner">
          <span>⚠️ 该账号有待确认的工具授权</span>
          <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
        </div>`:"",document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Be())),!0}function ze(t){if(h!=="group_chat"||$!==t)return!1;const e=document.getElementById("chat-messages-scroll");if(!e)return!1;const s=D.get(t)||b?.groups.find(r=>r.id===t),n=xe(s);if(n.fp===K)return!0;const i=e.scrollHeight-e.scrollTop-e.clientHeight<120;return K=n.fp,e.innerHTML=n.html,i&&(e.scrollTop=e.scrollHeight),!0}function g(t=!1){const e=document.getElementById("app");if(!e)return;const s=document.activeElement,n=s?.id||"",i=s&&(n==="chat-input"||n==="group-input"||n==="pair-url-input")?s.value:null;if(d?h==="group_chat"&&$?e.innerHTML=Ke($):h==="groups"?e.innerHTML=De():h==="spaces"?(P(),e.innerHTML=Re()):h==="account_settings"?(P(),e.innerHTML=We()):h==="relay_settings"?e.innerHTML=Ve():(P(),e.innerHTML=Ge(o)):e.innerHTML=Ne(),i!==null&&n){const a=document.getElementById(n);a&&(a.value=i,a instanceof HTMLTextAreaElement&&_(a),a.focus())}const r=document.getElementById("chat-messages-scroll");r&&t&&(r.scrollTop=r.scrollHeight),Qe()}async function C(t=!0){if(d)try{const e=o,s=await d.rpc("relay.snapshot"),n=JSON.stringify({a:s.accounts.map(r=>[r.id,r.alias,r.authState,r.botState,r.quotaPercent,r.quotaText]),g:s.groups.map(r=>[r.id,r.messageCount])});b=s,P();const i=!e&&!!o;i||!y&&n!==q&&h!=="account_chat"?(q=n,g(i)):n!==q&&(q=n,o&&!ee(o)&&!y&&g(!1)),h==="account_chat"&&o&&(!M.has(o)||o!==e)&&B(o,!0)}catch(e){t||v(e instanceof Error?e.message:"刷新失败")}}async function B(t,e=!0){if(d)try{const s=M.has(t),n=await d.rpc("relay.getChat",{accountId:t});if(M.set(t,n),h==="account_chat"&&o===t){if(!ee(t))g(!s);else if(!s){const i=document.getElementById("chat-messages-scroll");i&&(i.scrollTop=i.scrollHeight)}}}catch(s){e||v(s instanceof Error?s.message:"读取对话失败")}}async function J(t,e=!0){if(d)try{const s=D.has(t),n=await d.rpc("relay.getGroup",{groupId:t});D.set(t,n),h==="group_chat"&&$===t&&(ze(t)||g(!s))}catch(s){e||v(s instanceof Error?s.message:"读取群聊失败")}}function Je(){ne&&window.clearInterval(ne);let t=0;ne=window.setInterval(()=>{!d||document.hidden||(t+=1,h==="account_chat"&&o?(B(o,!0),t%4===0&&C(!0)):h==="group_chat"&&$?J($,!0):C(!0))},2400)}async function oe(t){we(t),d?.destroy(),d=new Ue(t,e=>{w=e;const s=document.getElementById("brand-status-text"),n=document.getElementById("btn-open-relay-settings");if(s&&n){const i=e.hostOnline?`${t.mode==="relay"?"E2EE":"LAN"}${e.latencyMs!=null?` · ${e.latencyMs}ms`:""}`:e.error?"重连中":"连接中";s.textContent=i;const r=n.querySelector(".conn-dot");r&&(r.className=`conn-dot ${N()}`)}else{const i=document.querySelector(".conn-dot");i&&(i.className=`conn-dot ${N()}`)}}),g(!1),await d.connect(),t.mode==="relay"?window.setTimeout(()=>void C(!0),450):await C(!1),Je()}function ae(t){if(o=t,qe(t),y=!1,k=!1,H=!1,S=null,h==="spaces"){g(!1),Q(t,!1);return}if(h==="account_settings"){g(!1),R(t,"settings",!1,{targetBucket:"settings"});return}h="account_chat",x="",g(!0),B(t,!1)}async function ge(t,e=!0){if(d){re=!0,k&&g(!1);try{const s=await d.rpc("relay.listThreads",{accountId:t},18e3);W.set(t,s),Array.isArray(s.spaces)&&s.spaces.length>0&&Y.set(t,{accountId:t,title:"空间",url:s.url,spaces:s.spaces,navTabs:s.navTabs,newSpaceLabel:s.newSpaceLabel})}catch(s){e||v(s instanceof Error?s.message:"同步旁聊列表失败")}finally{re=!1,(k||h==="account_chat")&&g(!1)}}}async function Q(t,e=!0){if(d){j=!0,h==="spaces"&&g(!1);try{const s=await d.rpc("relay.listSpaces",{accountId:t},2e4);Y.set(t,s)}catch(s){e||v(s instanceof Error?s.message:"同步空间列表失败")}finally{j=!1,h==="spaces"&&g(!1)}}}async function V(t,e){if(!d||!o)return;const s=o;j=!0,v(`正在打开「${e||"空间"}」…`,1400);try{const n=await d.rpc("relay.openSpace",{accountId:s,href:t||void 0,label:e||void 0},24e3);S=n,n.messages&&n.messages.length>0&&M.set(s,{accountId:s,title:n.title,url:n.url,isGenerating:!!n.isGenerating,hasPendingApproval:!1,messages:n.messages})}catch(n){v(n instanceof Error?n.message:"打开空间失败")}finally{j=!1,g(!1)}}async function ie(t,e){if(!d||!o)return;const s=o;k=!1,h="account_chat",v(`正在切换到「${e||"会话"}」…`,1400),g(!1);try{const n=await d.rpc("relay.selectThread",{accountId:s,href:t||void 0,label:e||void 0},22e3);M.set(s,n),x="",o===s&&h==="account_chat"&&g(!0)}catch(n){v(n instanceof Error?n.message:"切换旁聊失败")}}async function R(t,e,s=!0,n){if(d){j=!0,(h==="spaces"||h==="account_settings")&&g(!1);try{const i=await d.rpc("relay.navigateSection",{accountId:t,section:e,url:n?.url,clickLabel:n?.clickLabel},22e3),r=n?.targetBucket??(e==="settings"||h==="account_settings"?"settings":"spaces");ce.set(`${t}:${r}`,i)}catch(i){s||v(i instanceof Error?i.message:"读取页面失败")}finally{j=!1,g(!1)}}}function I(t){if(y=!1,k=!1,H=!1,t==="groups"){h="groups",$=null,g(!1),C(!0);return}if(t==="spaces"){P(),S=null,h="spaces",g(!1),o&&Q(o,!1);return}if(t==="account_settings"){P(),h="account_settings",g(!1),o&&R(o,"settings",!1,{targetBucket:"settings"});return}if(t==="relay_settings"){h="relay_settings",g(!1);return}if(P(),h="account_chat",x="",g(!0),o){const e=o;d?.rpc("relay.navigateSection",{accountId:e,section:"chat"}).catch(()=>{}),B(e,!0)}}async function Be(){if(!(!o||!d))try{await d.rpc("relay.approvePending",{accountId:o}),v("已发送允许指令"),window.setTimeout(()=>o&&void B(o,!0),900)}catch(t){v(t instanceof Error?t.message:"授权操作失败")}}async function Fe(){if(!o||!d)return;const t=o,e=document.getElementById("btn-load-earlier");e&&(e.disabled=!0,e.textContent="正在加载更早历史…");try{const s=await d.rpc("relay.loadEarlierChat",{accountId:t},2e4);M.set(t,s),h==="account_chat"&&o===t&&(x="",ee(t))}catch(s){v(s instanceof Error?s.message:"加载更早历史失败"),e&&(e.disabled=!1,e.textContent="↑ 加载更早历史")}}function Le(){document.getElementById("btn-load-earlier")?.addEventListener("click",()=>void Fe()),document.getElementById("btn-sync-history-empty")?.addEventListener("click",()=>{o&&(v("正在同步当前账号历史记录…",1600),x="",B(o,!1))})}function Qe(){Le(),document.getElementById("btn-pair-submit")?.addEventListener("click",()=>{const a=document.getElementById("pair-url-input")?.value||"",c=be(a,window.location.origin);if(!c){/^wss?:\/\//i.test(a.trim())||a.includes(".workers.dev")?v("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴",4e3):v("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接",3200);return}ye(c),oe(c),v("配对成功，正在连接电脑端…")}),document.querySelectorAll("[data-open-switcher]").forEach(a=>{a.addEventListener("click",()=>{k=!1,y=!y,g(!1)})}),document.getElementById("btn-open-threads")?.addEventListener("click",()=>{y=!1,k=!k,g(!1),k&&o&&ge(o,!1)}),document.getElementById("threads-backdrop")?.addEventListener("click",()=>{k=!1,g(!1)}),document.getElementById("btn-close-threads")?.addEventListener("click",()=>{k=!1,g(!1)}),document.getElementById("btn-drawer-refresh-threads")?.addEventListener("click",()=>{o&&ge(o,!1)}),document.getElementById("btn-open-relay-settings")?.addEventListener("click",()=>{I("relay_settings")}),document.getElementById("btn-back-from-relay")?.addEventListener("click",()=>{I("account_chat")}),document.getElementById("btn-drawer-new-chat")?.addEventListener("click",async a=>{if(!o||!d)return;const c=a.currentTarget?.dataset.newSideLabel||"";k=!1;try{c?(await ie("",c),v("已发起新旁聊")):(await d.rpc("relay.newChat",{accountId:o}),M.delete(o),z.delete(o),x="",v("已开启新对话"),g(!0),window.setTimeout(()=>o&&void B(o,!0),1200))}catch(p){v(p instanceof Error?p.message:"开启新对话失败")}}),document.querySelectorAll("[data-select-thread-idx]").forEach(a=>{a.addEventListener("click",()=>{ie(a.dataset.threadHref||"",a.dataset.threadLabel||"")})}),document.querySelectorAll("[data-open-muse-nav-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!o)return;const c=a.dataset.openMuseNavHref||"",p=a.dataset.openMuseNavLabel||"";k=!1,/spaces|空间/i.test(c+" "+p)?I("spaces"):/settings|设置/i.test(c+" "+p)?I("account_settings"):(h="spaces",g(!1),await R(o,"openItem",!1,{url:c,clickLabel:p,targetBucket:"spaces"}))})}),document.getElementById("btn-drawer-go-main")?.addEventListener("click",()=>{ie("https://muse.ai/","主对话")}),document.getElementById("btn-drawer-go-spaces")?.addEventListener("click",()=>I("spaces")),document.getElementById("btn-drawer-go-acc-settings")?.addEventListener("click",()=>I("account_settings")),document.querySelectorAll("[data-nav-tab]").forEach(a=>{a.addEventListener("click",()=>{const c=a.dataset.navTab;c&&I(c)})}),document.getElementById("btn-refresh-spaces")?.addEventListener("click",()=>{o&&Q(o,!1)}),document.getElementById("btn-spaces-reload")?.addEventListener("click",()=>{o&&Q(o,!1)}),document.getElementById("btn-new-space")?.addEventListener("click",a=>{const c=a.currentTarget?.dataset.newSpaceLabel||"新建空间";V("",c)}),document.getElementById("btn-back-spaces-list")?.addEventListener("click",()=>{S=null,g(!1)}),document.getElementById("btn-refresh-space-detail")?.addEventListener("click",()=>{S&&V(S.url||"",S.title||"")}),document.getElementById("btn-space-open-chat")?.addEventListener("click",()=>{h="account_chat",x="",g(!0),o&&B(o,!0)}),document.getElementById("btn-spaces-focus-desktop")?.addEventListener("click",async()=>{!o||!d||(await d.rpc("relay.navigateSection",{accountId:o,section:"focusDesktop"}),v("已在电脑端切到该账号前台"))}),document.querySelectorAll("[data-open-space-label]").forEach(a=>{a.addEventListener("click",()=>{V(a.dataset.openSpaceHref||"",a.dataset.openSpaceLabel||"")})}),document.querySelectorAll("[data-space-action]").forEach(a=>{a.addEventListener("click",()=>{V("",a.dataset.spaceAction||"")})}),document.getElementById("btn-set-refresh-quota")?.addEventListener("click",async()=>{v("正在同步全部账号额度…",1400);try{await d?.rpc("relay.refreshQuota",{})}catch{}q="",await C(!1),g(!1)}),document.getElementById("btn-set-reload-web")?.addEventListener("click",async()=>{!o||!d||(v("正在刷新该账号的 Muse 网页…",1500),await d.rpc("relay.navigateSection",{accountId:o,section:"reload"}),v("网页已刷新"))}),document.getElementById("btn-set-open-muse-settings")?.addEventListener("click",()=>{o&&(v("正在同步该账号的 Muse 网页设置…",1500),R(o,"settings",!1,{targetBucket:"settings"}))}),document.getElementById("btn-set-focus-desktop")?.addEventListener("click",async()=>{!o||!d||(await d.rpc("relay.navigateSection",{accountId:o,section:"focusDesktop"}),v("已在电脑端切到该账号前台"))}),document.getElementById("btn-set-go-chat")?.addEventListener("click",()=>I("account_chat")),document.querySelectorAll("[data-open-settings-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!o)return;const c=a.dataset.openSettingsHref||"",p=a.dataset.openSettingsLabel||"";v(`正在同步「${p}」…`,1400),await R(o,"openItem",!1,{url:c,clickLabel:p,targetBucket:"settings"})})}),document.getElementById("switcher-backdrop")?.addEventListener("click",()=>{y=!1,g(!1)}),document.getElementById("btn-close-sheet")?.addEventListener("click",()=>{y=!1,g(!1)}),document.querySelectorAll("[data-switch-account]").forEach(a=>{a.addEventListener("click",()=>{const c=a.dataset.switchAccount;c&&ae(c)})}),document.getElementById("btn-sw-refresh")?.addEventListener("click",async()=>{v("正在同步全部账号状态…",1200);try{await d?.rpc("relay.refreshQuota",{})}catch{}q="",await C(!1),g(!1)}),document.getElementById("btn-sw-best")?.addEventListener("click",async()=>{if(d){y=!1;try{const a=await d.rpc("relay.switchBest",{handoff:!1});a?.accountId&&(v(`已切至最充裕号：${a.alias||""}`),ae(a.accountId))}catch(a){v(a instanceof Error?a.message:"切换失败")}}}),document.getElementById("btn-sw-acc-settings")?.addEventListener("click",()=>I("account_settings")),document.getElementById("btn-sw-relay-conn")?.addEventListener("click",()=>I("relay_settings")),document.getElementById("btn-refresh-snapshot")?.addEventListener("click",async()=>{v("正在同步电脑端状态…",1200),q="",await C(!1),g(!1)}),document.querySelectorAll("[data-open-group]").forEach(a=>{a.addEventListener("click",()=>{const c=a.dataset.openGroup;c&&($=c,h="group_chat",K="",g(!0),J(c,!1))})}),document.getElementById("btn-back-groups")?.addEventListener("click",()=>{$=null,h="groups",g(!1),C(!0)}),document.getElementById("btn-refresh-chat")?.addEventListener("click",()=>{o&&(x="",B(o,!1))}),document.getElementById("btn-refresh-group")?.addEventListener("click",()=>{$&&(K="",J($,!1))}),document.getElementById("btn-new-chat")?.addEventListener("click",async()=>{if(!(!o||!d))try{await d.rpc("relay.newChat",{accountId:o}),M.delete(o),z.delete(o),x="",v("已开启新对话"),g(!0),window.setTimeout(()=>o&&void B(o,!0),1200)}catch(a){v(a instanceof Error?a.message:"开启新对话失败")}}),document.getElementById("btn-handoff-chat")?.addEventListener("click",async()=>{if(!(!o||!d)){v("正在提取上下文并切换最充裕号…");try{const a=await d.rpc("relay.switchBest",{currentAccountId:o,handoff:!0});a?.accountId&&(v(`已续聊切换至 ${a.alias||"最充裕号"}`),ae(a.accountId))}catch(a){v(a instanceof Error?a.message:"跨号续聊失败")}}}),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Be()),document.getElementById("btn-toggle-prompts")?.addEventListener("click",()=>{H=!H,g(!1)}),document.querySelectorAll("[data-quick-prompt]").forEach(a=>{a.addEventListener("click",()=>{const c=document.getElementById("chat-input");if(!c)return;c.value=a.dataset.quickPrompt||"",_(c),H=!1,g(!1);const p=document.getElementById("chat-input");p&&(p.value=a.dataset.quickPrompt||"",_(p),p.focus())})}),document.querySelectorAll("[data-mention]").forEach(a=>{a.addEventListener("click",()=>{const c=document.getElementById("group-input");if(!c)return;const p=a.dataset.mention||"";c.value=c.value?`${c.value.trimEnd()} ${p}`:p,_(c),c.focus()})});const t=document.getElementById("chat-input");t?.addEventListener("input",()=>_(t));const e=document.getElementById("group-input");e?.addEventListener("input",()=>_(e));const s=document.getElementById("app"),n=a=>{s?.classList.toggle("kb-open",a)};t?.addEventListener("focus",()=>n(!0)),t?.addEventListener("blur",()=>window.setTimeout(()=>n(!1),120)),e?.addEventListener("focus",()=>n(!0)),e?.addEventListener("blur",()=>window.setTimeout(()=>n(!1),120));const i=async()=>{const a=document.getElementById("chat-input");if(!a||!o||!d||A)return;const c=a.value.trim();if(!c)return;const p=o;A=!0,a.value="",_(a),z.set(p,{text:c,atMs:Date.now()}),ee(p);const f=document.getElementById("btn-send-chat");f&&(f.disabled=!0);try{await d.rpc("relay.sendChat",{accountId:p,text:c},35e3),window.setTimeout(()=>o===p&&void B(p,!0),900)}catch(u){v(u instanceof Error?u.message:"发送失败")}finally{A=!1;const u=document.getElementById("btn-send-chat");u&&(u.disabled=!1)}};document.getElementById("btn-send-chat")?.addEventListener("click",()=>void i()),t?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),i())});const r=async()=>{const a=document.getElementById("group-input");if(!a||!$||!d||A)return;const c=a.value.trim();if(!c)return;const p=$;A=!0,a.value="",_(a);const f=document.getElementById("btn-send-group");f&&(f.disabled=!0);try{await d.rpc("relay.sendGroup",{groupId:p,text:c},35e3),await J(p,!0)}catch(u){v(u instanceof Error?u.message:"群聊发送失败")}finally{A=!1;const u=document.getElementById("btn-send-group");u&&(u.disabled=!1)}};document.getElementById("btn-send-group")?.addEventListener("click",()=>void r()),e?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),r())}),document.getElementById("btn-copy-pair-url")?.addEventListener("click",async()=>{if(!d)return;const a=_e(d.config);try{await navigator.clipboard.writeText(a),v("已复制完整配对链接，可在 Safari 直接打开")}catch{v("请直接复制浏览器地址栏链接即可",2800)}}),document.getElementById("btn-reconnect")?.addEventListener("click",()=>{d&&(oe(d.config),v("正在重新连接…"))}),document.getElementById("btn-unpair")?.addEventListener("click",()=>{d?.destroy(),d=null,b=null,M.clear(),W.clear(),Y.clear(),S=null,ce.clear(),D.clear(),o=null,$=null,y=!1,k=!1,Ae(),v("已解除配对"),g(!1)})}"serviceWorker"in navigator&&window.location.protocol!=="file:"&&window.addEventListener("load",()=>{navigator.serviceWorker.register("./sw.js").catch(()=>{})});const Ye=je(),fe=Ye||Te();fe?oe(fe):g(!1);
