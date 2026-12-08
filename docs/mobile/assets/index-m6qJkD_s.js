(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const l of document.querySelectorAll('link[rel="modulepreload"]'))n(l);new MutationObserver(l=>{for(const r of l)if(r.type==="childList")for(const a of r.addedNodes)a.tagName==="LINK"&&a.rel==="modulepreload"&&n(a)}).observe(document,{childList:!0,subtree:!0});function s(l){const r={};return l.integrity&&(r.integrity=l.integrity),l.referrerPolicy&&(r.referrerPolicy=l.referrerPolicy),l.crossOrigin==="use-credentials"?r.credentials="include":l.crossOrigin==="anonymous"?r.credentials="omit":r.credentials="same-origin",r}function n(l){if(l.ep)return;l.ep=!0;const r=s(l);fetch(l.href,r)}})();const ie="muse_mobile_relay_conn_v1";function Se(t){const e=t.length%4===0?"":"=".repeat(4-t.length%4),s=(t+e).replace(/-/g,"+").replace(/_/g,"/"),n=atob(s),l=new Uint8Array(n.length);for(let r=0;r<n.length;r++)l[r]=n.charCodeAt(r);return l}function oe(t){let e="";for(let s=0;s<t.length;s++)e+=String.fromCharCode(t[s]);return btoa(e)}function le(t){const e=atob(t),s=new Uint8Array(e.length);for(let n=0;n<e.length;n++)s[n]=e.charCodeAt(n);return s}function pe(t,e){const s=(t||"").trim();if(!s)return null;let n="",l=e||"";if(s.includes("#")){const E=s.indexOf("#"),m=s.slice(0,E);if(n=s.slice(E+1),/^https?:\/\//i.test(m))try{l=new URL(m).origin}catch{}}else if(s.includes("?")){const E=s.indexOf("?"),m=s.slice(0,E);if(n=s.slice(E+1),/^https?:\/\//i.test(m))try{l=new URL(m).origin}catch{}}else if(s.includes("="))n=s;else return null;const r=new URLSearchParams(n),a=(r.get("relay")||"").trim(),i=(r.get("room")||"").trim(),u=(r.get("key")||"").trim();if(a&&i&&u)return{mode:"relay",relayUrl:a.replace(/\/+$/,""),roomId:i,e2eeKey:u};const f=(r.get("pair")||r.get("token")||"").trim(),g=(r.get("host")||l||"").trim().replace(/\/+$/,"");return f&&g&&/^https?:\/\//i.test(g)?{mode:"lan",hostUrl:g,token:f}:null}function Le(){try{const t=localStorage.getItem(ie);if(!t)return null;const e=JSON.parse(t);if(e&&e.mode==="lan"&&e.hostUrl&&e.token||e&&e.mode==="relay"&&e.relayUrl&&e.roomId&&e.e2eeKey)return e}catch{}return null}function he(t){return t.mode==="relay"?`#relay=${encodeURIComponent(t.relayUrl)}&room=${encodeURIComponent(t.roomId)}&key=${encodeURIComponent(t.e2eeKey)}`:typeof window<"u"&&window.location.origin===t.hostUrl?`#pair=${encodeURIComponent(t.token)}`:`#host=${encodeURIComponent(t.hostUrl)}&pair=${encodeURIComponent(t.token)}`}function Ie(t){return`${typeof window<"u"?`${window.location.origin}${window.location.pathname}`:"https://lucaisgrowing.github.io/muse-switcher/mobile/"}${he(t)}`}function ve(t){try{const e=he(t);window.location.hash!==e&&window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}${e}`)}catch{}}function ge(t){try{localStorage.setItem(ie,JSON.stringify(t))}catch{}ve(t)}function Me(){try{localStorage.removeItem(ie)}catch{}try{window.history.replaceState(null,"",window.location.pathname+window.location.search)}catch{}}function Te(){const t=window.location.hash||"";if(!t||t.length<4)return null;const e=pe(window.location.href,window.location.origin);return e&&ge(e),e}class Ce{constructor(e,s){this.ws=null,this.cryptoKey=null,this.pending=new Map,this.reconnectTimer=null,this.pingTimer=null,this.destroyed=!1,this.status={connected:!1,hostOnline:!1,latencyMs:null,error:null},this.cfg=e,this.onStatusChange=s}get config(){return this.cfg}emitStatus(e){this.status={...this.status,...e},this.onStatusChange(this.status)}async connect(){if(this.cfg.mode==="lan"){this.emitStatus({connected:!0,hostOnline:!0,error:null});return}if(!this.cryptoKey){const e=Se(this.cfg.e2eeKey);if(e.length!==32){this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效（需 32 字节）"});return}const s=e.buffer.slice(e.byteOffset,e.byteOffset+e.byteLength);this.cryptoKey=await crypto.subtle.importKey("raw",s,"AES-GCM",!1,["encrypt","decrypt"])}this.openWebSocket()}openWebSocket(){if(this.destroyed||this.cfg.mode!=="relay"||this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const s=`${this.cfg.relayUrl.replace(/^http:\/\//i,"ws://").replace(/^https:\/\//i,"wss://")}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;try{const n=new WebSocket(s);this.ws=n,n.onopen=()=>{this.emitStatus({connected:!0,error:null}),this.pingTimer&&window.clearInterval(this.pingTimer),this.pingTimer=window.setInterval(()=>{this.ws&&this.ws.readyState===WebSocket.OPEN&&this.ws.send(JSON.stringify({type:"ping",ts:Date.now()}))},22e3)},n.onmessage=l=>{this.handleWsMessage(String(l.data||""))},n.onerror=()=>{this.emitStatus({error:"中继连接异常，正在重试…"})},n.onclose=()=>{this.emitStatus({connected:!1,hostOnline:!1}),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null),this.destroyed||(this.reconnectTimer=window.setTimeout(()=>this.openWebSocket(),2500))}}catch(n){this.emitStatus({connected:!1,hostOnline:!1,error:n instanceof Error?n.message:"无法建立 WebSocket 连接"})}}async handleWsMessage(e){let s;try{s=JSON.parse(e)}catch{return}if(s.type==="presence"||s.type==="pong"){this.emitStatus({connected:!0,hostOnline:!!s.hostOnline,error:s.hostOnline?null:"电脑端 Muse Switcher 暂未在线"});return}if(s.type==="error"){const n=typeof s.id=="string"?s.id:"",l=s.message==="host_offline"?"电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联":String(s.message||"中继返回错误");if(n&&this.pending.has(n)){const r=this.pending.get(n);window.clearTimeout(r.timer),this.pending.delete(n),r.reject(new Error(l))}else this.emitStatus({hostOnline:s.message!=="host_offline",error:l});return}if(s.type==="e2ee"&&typeof s.iv=="string"&&typeof s.ct=="string"&&this.cryptoKey)try{const n=le(s.iv),l=le(s.ct),r=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),a=l.buffer.slice(l.byteOffset,l.byteOffset+l.byteLength),i=await crypto.subtle.decrypt({name:"AES-GCM",iv:r},this.cryptoKey,a),u=new TextDecoder().decode(i),f=JSON.parse(u);if(f.id&&this.pending.has(f.id)){const g=this.pending.get(f.id);window.clearTimeout(g.timer),this.pending.delete(f.id),f.ok?g.resolve(f.data):g.reject(new Error(f.error||"桌面端执行失败"))}}catch{}}async rpc(e,s={},n=25e3){const l=performance.now();if(this.cfg.mode==="lan"){const g=new AbortController,E=window.setTimeout(()=>g.abort(),n);try{const m=await fetch(`${this.cfg.hostUrl}/api/rpc`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${this.cfg.token}`},body:JSON.stringify({method:e,params:s}),signal:g.signal});if(window.clearTimeout(E),m.status===401)throw new Error("配对令牌已失效，请在电脑端重新扫码配对");const S=await m.json(),Z=Math.round(performance.now()-l);if(!S.ok)throw new Error(S.error||`请求失败 (${m.status})`);return this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Z,error:null}),S.data}catch(m){window.clearTimeout(E);const S=m instanceof Error&&m.name==="AbortError"?"请求超时，请检查手机与电脑是否在同一网络":m instanceof Error?m.message:"连接电脑失败";throw this.emitStatus({connected:!1,hostOnline:!1,error:S}),new Error(S)}}if(this.cryptoKey||await this.connect(),!this.ws||this.ws.readyState!==WebSocket.OPEN)throw this.openWebSocket(),new Error("正在连接公网加密中继，请稍候重试…");const r=`m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`,a=new TextEncoder().encode(JSON.stringify({id:r,method:e,params:s})),i=crypto.getRandomValues(new Uint8Array(12)),u=await crypto.subtle.encrypt({name:"AES-GCM",iv:i},this.cryptoKey,a),f={v:1,type:"e2ee",id:r,iv:oe(i),ct:oe(new Uint8Array(u))};return new Promise((g,E)=>{const m=window.setTimeout(()=>{this.pending.delete(r),E(new Error("远程响应超时，请确认电脑端在线"))},n);this.pending.set(r,{resolve:S=>{this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Math.round(performance.now()-l),error:null}),g(S)},reject:E,timer:m}),this.ws.send(JSON.stringify(f))})}destroy(){this.destroyed=!0,this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.pingTimer&&window.clearInterval(this.pingTimer);for(const e of this.pending.values())window.clearTimeout(e.timer),e.reject(new Error("连接已关闭"));this.pending.clear();try{this.ws?.close()}catch{}this.ws=null}}const fe="muse_mobile_last_account_v1",be="https://github.com/lucaisgrowing/muse-switcher",_e='<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.94c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>';let d=null,w={connected:!1,hostOnline:!1,latencyMs:null,error:null},b=null,h="account_chat",o=null,$=null,y=!1,k=!1,ne=!1,W=!1,U=!1,T=new Map,z=new Map,J=new Map,K=new Map,R=new Map,_=!1,V=null,X=null,ee=null,B="",G="",j="";function c(t){return String(t??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function me(t){let e=c(t);return e=e.replace(/```([\s\S]*?)```/g,(s,n)=>`<pre><code>${n.trim()}</code></pre>`),e=e.replace(/`([^`\n]+)`/g,"<code>$1</code>"),e=e.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>"),e=e.replace(/(https?:\/\/[^\s<>"')]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'),e}function p(t,e=2200){V=t,ce(),X&&window.clearTimeout(X),X=window.setTimeout(()=>{V=null,ce()},e)}function ce(){let t=document.getElementById("muse-mobile-toast");if(!V){t?.remove();return}t||(t=document.createElement("div"),t.id="muse-mobile-toast",t.className="toast",document.body.appendChild(t)),t.textContent=V}function N(t){return(t||"M").trim().slice(0,1).toUpperCase()}function Ae(t){try{localStorage.setItem(fe,t)}catch{}}function je(){try{return localStorage.getItem(fe)}catch{return null}}function re(){return[...b?.accounts??[]].sort((e,s)=>+!!s.pinned-+!!e.pinned)}function O(){const t=re();if(t.length===0){o=null;return}if(o&&t.some(s=>s.id===o))return;const e=je();if(e&&t.some(s=>s.id===e)){o=e;return}if(b?.activeAccountId&&t.some(s=>s.id===b.activeAccountId)){o=b.activeAccountId;return}o=t[0].id}function P(){return d?w.connected&&w.hostOnline?"ok":w.connected?"warn":"err":""}function F(t){return t.botState==="needs_auth"?"warn":t.botState==="working"?"working":t.authState==="authenticated"?"ok":t.authState==="logged_out"?"err":""}function Q(t){const e=t.quotaDetail;if(e){const n=e.planUsedPercent??t.quotaPercent??0;return n>=99&&e.extraLabel?{pct:e.extraUsedPercent??0,label:`基础满 · 额外 ${e.extraUsedPercent??0}%`,isExtra:!0}:{pct:n,label:`${e.planLabel||"基础"} ${n}%`,isExtra:!1}}const s=t.quotaPercent??0;return{pct:s,label:t.quotaText||(t.quotaPercent!=null?`已用 ${s}%`:"在线"),isExtra:!1}}function C(t){t.style.height="auto",t.style.height=`${Math.min(118,Math.max(32,t.scrollHeight))}px`}function we(t){const e=T.get(t.id),s=K.get(t.id),n=[...e?.messages??[]];s&&Date.now()-s.atMs<45e3&&(n.some(g=>g.role==="user"&&g.content.trim()===s.text.trim())||n.push({role:"user",content:s.text}));const l=!!(e?.isGenerating||t.botState==="working"),r=!!(e?.hasPendingApproval||t.botState==="needs_auth"),a=`${t.id}|${l?1:0}|${r?1:0}|${n.length}|${n[n.length-1]?.content.slice(-80)||""}|${e?1:0}`;if(!e&&n.length===0)return{fp:a,isWorking:l,needsApproval:r,html:`
        <div class="skeleton-wrap">
          <div class="skel-bubble" style="width:68%;align-self:flex-start"></div>
          <div class="skel-bubble" style="width:52%;align-self:flex-end"></div>
          <div class="skel-bubble" style="width:76%;align-self:flex-start;height:66px"></div>
        </div>
      `};const i=n.length===0?`<div class="empty-state">
          <div>当前会话暂无消息，直接发一条消息开始吧</div>
          <button class="btn sm" id="btn-sync-history-empty" style="margin-top:12px">↻ 重新同步历史记录</button>
        </div>`:`<div class="history-top-bar">
            <button class="history-pill-btn" id="btn-load-earlier">↑ 加载更早历史</button>
          </div>`+n.map((f,g)=>{const m=(g>0?n[g-1].role:null)!==f.role,S=Array.isArray(f.images)&&f.images.length>0?`<div class="msg-imgs">${f.images.map(Be=>`<img class="msg-img" src="${c(Be)}" alt="" loading="lazy" />`).join("")}</div>`:"",Z=f.content?me(f.content):"",xe=m?f.role==="assistant"?`<div class="msg-sender">
                    <span class="msg-mini-av">${t.avatarUrl?`<img src="${c(t.avatarUrl)}" alt="" />`:c(N(t.alias))}</span>
                    <span>${c(t.alias)}</span>
                  </div>`:'<div class="msg-sender user-side"><span>我</span></div>':"";return`
            <div class="msg-row ${f.role}">
              ${xe}
              <div class="bubble">${Z}${S}</div>
            </div>
          `}).join("");return{fp:a,isWorking:l,needsApproval:r,html:i+(l?`<div class="msg-row assistant">
        <div class="bubble" style="display:inline-flex;align-items:center;gap:9px;color:var(--text-muted)">
          <span class="typing-dots"><i></i><i></i><i></i></span>
          <span style="font-size:13.5px">Muse 正在思考回复…</span>
        </div>
      </div>`:"")}}function ye(t){const e=t?.messages??[],s=e[e.length-1],n=`${t?.id||""}|${e.length}|${s?.status||""}|${s?.content.slice(-80)||""}`;if(e.length===0)return{fp:n,html:'<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>'};const l=e.map(r=>{const a=r.role==="user",i=r.status==="streaming"||r.status==="pending"?'<span class="badge working"><span class="pulse-dot"></span>回复中</span>':r.status==="error"||r.status==="needs_auth"?`<span class="badge err">${r.status==="needs_auth"?"待授权":"失败"}</span>`:"";return`
        <div class="msg-row ${a?"user":"assistant"}">
          ${a?"":`<div class="msg-sender">${c(r.senderName)} ${i}</div>`}
          <div class="bubble">${me(r.content||r.error||(r.status==="pending"?"等待响应…":""))}</div>
        </div>
      `}).join("");return{fp:n,html:l}}function A(){const t=d?w.hostOnline?`${d.config.mode==="relay"?"E2EE":"LAN"}${w.latencyMs!=null?` · ${w.latencyMs}ms`:""}`:w.error?"重连中":"连接中":"手机互联";return`
    <div class="brand-bar">
      <div class="brand-bar-left">
        <img class="brand-mini-ico" src="./icon-192.png" alt="" />
        <span class="brand-title">Muse Switcher</span>
      </div>
      <div class="brand-bar-right">
        ${d?`<button class="brand-status-pill ${h==="relay_settings"?"active":""}" id="btn-open-relay-settings" title="Relay 手机互联连接设置" aria-label="Relay 连接设置">
                <span class="conn-dot ${P()}"></span>
                <span id="brand-status-text">${c(t)}</span>
              </button>`:`<span class="brand-status-pill">
                <span class="conn-dot ${P()}"></span>
                <span>${c(t)}</span>
              </span>`}
        <a class="brand-gh-link" href="${be}" target="_blank" rel="noopener noreferrer" title="Muse Switcher GitHub" aria-label="GitHub 开源仓库">
          ${_e}
        </a>
      </div>
    </div>
  `}function q(){if(!d)return"";const t=b?.groups.length??0,e=h==="account_chat",s=h==="spaces",n=h==="groups"||h==="group_chat",l=h==="account_settings";return`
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
      <button class="tabbar-btn ${l?"active":""}" data-nav-tab="account_settings">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        <span>账号设置</span>
      </button>
    </nav>
  `}function Ue(){if(!k)return"";const t=o?b?.accounts.find(r=>r.id===o):null,e=o?z.get(o):null,s=e?.threads??[],n=(e?.navTabs??[]).filter(r=>r.pathname!=="/"&&r.label),l=e?.newSideChatLabel?`+ ${e.newSideChatLabel.replace(/^\+\s*/,"")}`:"+ 新对话";return`
    <div class="switcher-backdrop" id="threads-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="旁聊与会话列表">
      <div class="sheet-grabber-wrap" id="btn-close-threads">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span>旁聊与会话 · ${c(t?.alias||"Muse")}</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center">
          <button class="btn sm" id="btn-drawer-new-chat" data-new-side-label="${c(e?.newSideChatLabel||"")}">${c(l)}</button>
          <button class="icon-btn" id="btn-drawer-refresh-threads" style="width:30px;height:30px" title="刷新旁聊列表" aria-label="刷新旁聊">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
      <div class="switcher-list">
        ${ne&&s.length===0?'<div class="empty-state" style="padding:24px 12px">正在打开并同步电脑端旁聊列表…</div>':s.length===0?`<div class="empty-state" style="padding:20px 12px">
                  <div>暂未扫描到旁聊条目，请点右上角 ↻ 重试，或点下方进入主对话 / 空间 / 账号设置</div>
                </div>`:s.map((r,a)=>`
                  <button class="thread-item ${r.active?"active":""}" data-select-thread-idx="${a}" data-thread-href="${c(r.href||"")}" data-thread-label="${c(r.title)}">
                    <div class="thread-ico">
                      ${r.isSideChat?'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>':'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'}
                      ${r.unread?'<span class="unread-dot" style="top:-2px;right:-2px"></span>':""}
                    </div>
                    <div class="thread-meta">
                      <div class="thread-title">${c(r.title)}</div>
                      ${r.preview?`<div class="thread-sub">${c(r.preview)}</div>`:""}
                    </div>
                    ${r.active?'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>':""}
                  </button>
                `).join("")}
        ${n.length>0?`<div class="drawer-section-label">${c(t?.alias||"Muse")} 网页功能</div>
               ${n.map(r=>`
                   <button class="thread-item ${r.active?"active":""}" data-open-muse-nav-href="${c(r.href||"")}" data-open-muse-nav-label="${c(r.label)}">
                     <div class="thread-ico">
                       <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
                     </div>
                     <div class="thread-meta">
                       <div class="thread-title">${c(r.label)}</div>
                       ${r.pathname?`<div class="thread-sub">muse.ai${c(r.pathname)}</div>`:""}
                     </div>
                   </button>
                 `).join("")}`:""}
      </div>
      <div class="switcher-foot">
        <button class="sw-foot-btn" id="btn-drawer-go-main">💬 主对话</button>
        <button class="sw-foot-btn" id="btn-drawer-go-spaces">🗂️ 空间</button>
        <button class="sw-foot-btn" id="btn-drawer-go-acc-settings">⚙️ 账号设置</button>
      </div>
    </div>
  `}function Oe(){return`
    <header class="app-header">
      ${A()}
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
  `}function H(){if(!y)return"";const t=re();return`
    <div class="switcher-backdrop" id="switcher-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="切换 Muse 账号">
      <div class="sheet-grabber-wrap" id="btn-close-sheet">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span class="conn-dot ${P()}"></span>
          <span>切换 Muse 账号 (${t.length})</span>
        </div>
        <button class="icon-btn" id="btn-sw-refresh" style="width:30px;height:30px" title="同步状态与额度" aria-label="同步状态">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
      ${t.length>0?`<div class="avatar-rail">
              ${t.map(e=>`
                    <button class="avatar-rail-btn ${h==="account_chat"&&o===e.id?"active":""}" data-switch-account="${c(e.id)}">
                      <div class="sw-av-wrap">
                        <div class="avatar lg">${e.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(N(e.alias))}</div>
                        <span class="sw-status-dot ${F(e)}"></span>
                      </div>
                      <span class="avatar-rail-name">${c(e.alias)}</span>
                    </button>
                  `).join("")}
            </div>`:""}
      <div class="switcher-list">
        ${t.length===0?'<div class="empty-state" style="padding:20px 10px">暂无账号，请先在电脑端添加</div>':t.map(e=>{const s=h==="account_chat"&&o===e.id,n=Q(e),l=e.botState==="needs_auth"?'<span class="badge warn">待授权</span>':e.botState==="working"?'<span class="badge working"><span class="pulse-dot"></span>工作中</span>':"";return`
                    <button class="switcher-item ${s?"active":""}" data-switch-account="${c(e.id)}">
                      <div class="sw-meta">
                        <div class="sw-name-row">
                          <span class="sw-name">${e.pinned?"📌 ":""}${c(e.alias)}</span>
                          ${l}
                        </div>
                        <div class="sw-quota-mini">
                          <div class="quota-bar"><div class="quota-fill ${n.isExtra?"extra":n.pct>=98?"full":""}" style="width:${Math.min(100,Math.max(0,n.pct))}%"></div></div>
                          <span>${c(n.label)}</span>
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
  `}function ke(){const t=re(),e=t.find(l=>l.id===o)||t[0]||null,s=t.some(l=>l.botState==="needs_auth"),n=t.length;return`
    <button class="composer-av-btn" data-open-switcher="1" aria-expanded="${y?"true":"false"}" aria-label="切换 Muse 账号">
      <div class="composer-av-circle">
        ${e?.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(N(e?.alias||"M"))}
      </div>
      ${s?'<span class="composer-av-badge warn">!</span>':n>1?`<span class="composer-av-badge">${n}</span>`:""}
    </button>
  `}function qe(t){const e=t?b?.accounts.find(u=>u.id===t):null;if(!e)return`
      <header class="app-header">
        ${A()}
        <div class="header-main-row">
          <div class="header-left">
            <span class="conn-dot ${P()}"></span>
            <div>
              <div class="header-title">正在同步账号</div>
              <div class="header-sub">${c(w.error||"正在连接电脑端…")}</div>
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
      ${q()}
      ${H()}
    `;const s=we(e);B=s.fp;const n=b?.quickPrompts??[],l=Q(e),a=!!z.get(e.id)?.threads?.some(u=>u.unread),i=s.isWorking?"Muse 正在回复…":w.error?w.error:l.label;return`
    <header class="app-header">
      ${A()}
      <div class="header-main-row">
        <button class="icon-btn hamburger-btn" id="btn-open-threads" title="旁聊与会话列表" aria-label="旁聊列表">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="16" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          ${a?'<span class="unread-dot"></span>':""}
        </button>
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(N(e.alias))}</div>
            <span class="sw-status-dot ${F(e)}"></span>
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${c(e.alias)}</span>
              <svg class="header-chevron ${y?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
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
      </div>
    </header>
    <div id="approval-banner-slot">
      ${s.needsApproval?`<div class="approval-banner">
              <span>⚠️ 该账号有待确认的工具授权</span>
              <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
            </div>`:""}
    </div>
    <div class="chat-messages" id="chat-messages-scroll">${s.html}</div>
    ${U&&n.length?`<div class="quick-chips">
            ${n.map(u=>`<button class="chip" data-quick-prompt="${c(u.content)}">${c(u.label)}</button>`).join("")}
          </div>`:""}
    <div class="composer-bar">
      ${ke()}
      <div class="composer-pill">
        ${n.length?`<button class="composer-inline-btn ${U?"active":""}" id="btn-toggle-prompts" title="快捷指令" aria-label="快捷指令">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>
              </button>`:""}
        <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${c(e.alias)} 发消息…"></textarea>
        <button id="btn-send-chat" class="send-btn" ${_?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${q()}
    ${Ue()}
    ${H()}
  `}function He(){const t=o?b?.accounts.find(i=>i.id===o):null,e=`${o||""}:spaces`,s=J.get(e),n=s?.items??[],l=s?.actions??[],r=s?.tabs??[],a=(s?.navTabs??[]).filter(i=>!/settings|设置/i.test((i.pathname||"")+" "+i.label));return`
    <header class="app-header">
      ${A()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t?.avatarUrl?`<img src="${c(t.avatarUrl)}" alt="" />`:c(N(t?.alias||"M"))}</div>
            ${t?`<span class="sw-status-dot ${F(t)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${c(s?.title||"空间")} · ${c(t?.alias||"Muse")}</span>
              <svg class="header-chevron ${y?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub">${c(s?.url?s.url.replace(/^https?:\/\//,""):"muse.ai/spaces")}</div>
          </div>
        </button>
        <div class="header-actions">
          <button class="icon-btn" id="btn-refresh-spaces" title="刷新空间" aria-label="刷新空间">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      ${a.length>0?`<div class="sub-tabs">
              ${a.map(i=>`<button class="sub-tab ${i.active?"active":""}" data-open-space-href="${c(i.href||"")}" data-open-space-label="${c(i.label)}">${c(i.label)}</button>`).join("")}
            </div>`:""}
      ${r.length>0?`<div class="sub-tabs">
              ${r.map(i=>`<button class="sub-tab ${i.active?"active":""}" data-open-space-href="${c(i.href||"")}" data-open-space-label="${c(i.label)}">${c(i.label)}</button>`).join("")}
            </div>`:""}
      ${l.length>0?`<div class="action-pills">
              ${l.slice(0,6).map(i=>`<button class="chip" data-section-action="${c(i.label)}">${c(i.label)}</button>`).join("")}
            </div>`:""}
      ${W&&!s?`<div class="skeleton-wrap">
              <div class="skel-bubble" style="width:100%;height:68px"></div>
              <div class="skel-bubble" style="width:100%;height:68px"></div>
              <div class="skel-bubble" style="width:100%;height:68px"></div>
            </div>`:n.length>0?`<div class="spaces-list">
                ${n.map(i=>`
                  <button class="space-card" data-open-space-href="${c(i.href||"")}" data-open-space-label="${c(i.title)}">
                    <div class="thread-ico">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/></svg>
                    </div>
                    <div class="space-card-meta">
                      <div class="space-card-title">${c(i.title)}</div>
                      ${i.subtitle?`<div class="space-card-sub">${c(i.subtitle)}</div>`:""}
                    </div>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                  </button>
                `).join("")}
              </div>`:`<div class="card">
                <h2>${c(s?.title||"Muse 空间 (Spaces)")}</h2>
                <p>已同步当前账号的 Muse 空间页面。${s?.summaryText?"":"如果空间列表为空，可以点击右上角刷新或直接在电脑端查看。"}</p>
                ${s?.summaryText?`<div class="summary-pre">${c(s.summaryText)}</div>`:""}
                <div style="display:flex;gap:8px;margin-top:12px">
                  <button class="btn primary sm" id="btn-spaces-reload" style="flex:1">↻ 重新读取空间</button>
                  <button class="btn sm" id="btn-spaces-focus-desktop" style="flex:1">🖥️ 在电脑端显示</button>
                </div>
              </div>`}
    </main>
    ${q()}
    ${H()}
  `}function Pe(){const t=b?.groups??[];return`
    <header class="app-header">
      ${A()}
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
    ${q()}
    ${H()}
  `}function Ne(t){const e=R.get(t)||b?.groups.find(l=>l.id===t),s=ye(e);G=s.fp;const n=e?.members??[];return`
    <header class="app-header">
      ${A()}
      <div class="header-main-row">
        <div class="header-left">
          <button class="icon-btn" id="btn-back-groups" aria-label="返回群聊列表">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <div style="min-width:0">
            <div class="header-title">${c(e?.name||"群聊")}</div>
            <div class="header-sub">${n.length} 位成员 · ${c(e?.workflowMode||"parallel")}</div>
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
      ${n.map(l=>`<button class="chip" data-mention="@${c(l.name)} ">@${c(l.name)}</button>`).join("")}
    </div>
    <div class="composer-bar">
      ${ke()}
      <div class="composer-pill">
        <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
        <button id="btn-send-group" class="send-btn" ${_?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${q()}
    ${H()}
  `}function Re(){const t=o?b?.accounts.find(i=>i.id===o):null,e=t?.quotaDetail,s=t?Q(t):null,n=J.get(`${o||""}:settings`),l=n?.tabs??[],r=n?.items??[],a=n?.actions??[];return`
    <header class="app-header">
      ${A()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t?.avatarUrl?`<img src="${c(t.avatarUrl)}" alt="" />`:c(N(t?.alias||"M"))}</div>
            ${t?`<span class="sw-status-dot ${F(t)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${c(t?.alias||"Muse")} · 账号设置</span>
              <svg class="header-chevron ${y?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub">${c(t?.email||"单账号 Muse 网页设置与额度同步")}</div>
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
              <h2>${c(t.alias)} · 额度与快捷控制</h2>
              ${t.email?`<div class="kv-row"><span>绑定邮箱</span><span>${c(t.email)}</span></div>`:""}
              <div class="kv-row"><span>${c(e?.planLabel||"基础额度")}</span><span>${c(e?.planValue||s?.label||"-")}</span></div>
              ${e?.planSubtext?`<div class="kv-row"><span>重置时间</span><span>${c(e.planSubtext)}</span></div>`:""}
              ${e?.extraLabel?`<div class="kv-row"><span>${c(e.extraLabel)}</span><span>${c(e.extraValue||`${e.extraUsedPercent??0}%`)}</span></div>`:""}
              <div class="settings-quick-grid">
                <button class="settings-quick-btn" id="btn-set-refresh-quota">⚡ 同步额度</button>
                <button class="settings-quick-btn" id="btn-set-reload-web">🔄 刷新网页</button>
                <button class="settings-quick-btn" id="btn-set-focus-desktop">🖥️ 电脑端显示</button>
                <button class="settings-quick-btn" id="btn-set-go-chat">💬 返回对话</button>
              </div>
            </div>`:""}
      <div class="card">
        <h2>${c(t?.alias||"当前账号")} · Muse 网页设置</h2>
        <p>${c(n?.url?n.url.replace(/^https?:\/\//,""):"正在从电脑端同步该账号的 Muse 网页设置…")}</p>
        ${l.length>0?`<div class="sub-tabs">
                ${l.map(i=>`<button class="sub-tab ${i.active?"active":""}" data-open-settings-href="${c(i.href||"")}" data-open-settings-label="${c(i.label)}">${c(i.label)}</button>`).join("")}
              </div>`:""}
        ${a.length>0?`<div class="action-pills">
                ${a.slice(0,6).map(i=>`<button class="chip" data-open-settings-label="${c(i.label)}">${c(i.label)}</button>`).join("")}
              </div>`:""}
        ${W&&!n?`<div class="skeleton-wrap">
                <div class="skel-bubble" style="width:100%;height:54px"></div>
                <div class="skel-bubble" style="width:100%;height:54px"></div>
              </div>`:r.length>0?`<div class="spaces-list">
                  ${r.slice(0,20).map(i=>`
                    <button class="space-card" data-open-settings-href="${c(i.href||"")}" data-open-settings-label="${c(i.title)}">
                      <div class="space-card-meta">
                        <div class="space-card-title">${c(i.title)}</div>
                        ${i.subtitle?`<div class="space-card-sub">${c(i.subtitle)}</div>`:""}
                      </div>
                      ${i.isToggle?`<span class="badge ${i.checked?"ok":""}">${i.checked?"已开启":"已关闭"}</span>`:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>'}
                    </button>
                  `).join("")}
                </div>`:n?.summaryText?`<div class="summary-pre">${c(n.summaryText)}</div>`:'<p style="margin-bottom:0">暂未读取到该账号的网页设置项，请点右上角 ↻ 重试或点上方「电脑端显示」直接查看。</p>'}
      </div>
    </main>
    ${q()}
    ${H()}
  `}function Ge(){const t=d?.config;return`
    <header class="app-header">
      ${A()}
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
        <div class="kv-row"><span>目标地址</span><span>${c(t?.mode==="relay"?t.relayUrl:t?.hostUrl||"-")}</span></div>
        <div class="kv-row"><span>电脑端主机</span><span>${c(b?.hostName||"-")} (${c(b?.platform||"-")})</span></div>
        <div class="kv-row"><span>桌面端版本</span><span>${b?.appVersion?`v${c(b.appVersion)}`:"-"}</span></div>
        <div class="kv-row"><span>往返延迟</span><span>${w.latencyMs!=null?`${w.latencyMs} ms`:"-"}</span></div>
        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button id="btn-copy-pair-url" class="btn" style="flex:1">复制配对链接</button>
          <button id="btn-reconnect" class="btn primary" style="flex:1">重新连接</button>
          <button id="btn-unpair" class="btn danger" style="flex:1">解除配对</button>
        </div>
      </div>
      <div class="card">
        <h2>关于 Muse Switcher</h2>
        <p style="margin-bottom:0">• <strong>iPhone Safari</strong>：点底部「分享」→「添加到主屏幕」，即可全屏秒开并记住配对。<br/>• <strong>开源项目</strong>：<a href="${be}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600">github.com/lucaisgrowing/muse-switcher</a></p>
      </div>
    </main>
    ${q()}
    ${H()}
  `}function Y(t){if(h!=="account_chat"||o!==t)return!1;const e=b?.accounts.find(i=>i.id===t),s=document.getElementById("chat-messages-scroll");if(!e||!s)return!1;const n=we(e);if(n.fp===B)return!0;const l=s.scrollHeight-s.scrollTop-s.clientHeight<120;B=n.fp,s.innerHTML=n.html,Ee(),l&&(s.scrollTop=s.scrollHeight);const r=document.getElementById("chat-header-sub");if(r){const i=Q(e);r.textContent=n.isWorking?"Muse 正在回复…":`${i.label}${w.latencyMs!=null?` · ${w.latencyMs}ms`:""}`}const a=document.getElementById("approval-banner-slot");return a&&(a.innerHTML=n.needsApproval?`<div class="approval-banner">
          <span>⚠️ 该账号有待确认的工具授权</span>
          <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
        </div>`:"",document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void $e())),!0}function Ke(t){if(h!=="group_chat"||$!==t)return!1;const e=document.getElementById("chat-messages-scroll");if(!e)return!1;const s=R.get(t)||b?.groups.find(r=>r.id===t),n=ye(s);if(n.fp===G)return!0;const l=e.scrollHeight-e.scrollTop-e.clientHeight<120;return G=n.fp,e.innerHTML=n.html,l&&(e.scrollTop=e.scrollHeight),!0}function v(t=!1){const e=document.getElementById("app");if(!e)return;const s=document.activeElement,n=s?.id||"",l=s&&(n==="chat-input"||n==="group-input"||n==="pair-url-input")?s.value:null;if(d?h==="group_chat"&&$?e.innerHTML=Ne($):h==="groups"?e.innerHTML=Pe():h==="spaces"?(O(),e.innerHTML=He()):h==="account_settings"?(O(),e.innerHTML=Re()):h==="relay_settings"?e.innerHTML=Ge():(O(),e.innerHTML=qe(o)):e.innerHTML=Oe(),l!==null&&n){const a=document.getElementById(n);a&&(a.value=l,a instanceof HTMLTextAreaElement&&C(a),a.focus())}const r=document.getElementById("chat-messages-scroll");r&&t&&(r.scrollTop=r.scrollHeight),Ve()}async function M(t=!0){if(d)try{const e=o,s=await d.rpc("relay.snapshot"),n=JSON.stringify({a:s.accounts.map(r=>[r.id,r.alias,r.authState,r.botState,r.quotaPercent,r.quotaText]),g:s.groups.map(r=>[r.id,r.messageCount])});b=s,O();const l=!e&&!!o;l||!y&&n!==j&&h!=="account_chat"?(j=n,v(l)):n!==j&&(j=n,o&&!Y(o)&&!y&&v(!1)),h==="account_chat"&&o&&(!T.has(o)||o!==e)&&I(o,!0)}catch(e){t||p(e instanceof Error?e.message:"刷新失败")}}async function I(t,e=!0){if(d)try{const s=T.has(t),n=await d.rpc("relay.getChat",{accountId:t});if(T.set(t,n),h==="account_chat"&&o===t){if(!Y(t))v(!s);else if(!s){const l=document.getElementById("chat-messages-scroll");l&&(l.scrollTop=l.scrollHeight)}}}catch(s){e||p(s instanceof Error?s.message:"读取对话失败")}}async function D(t,e=!0){if(d)try{const s=R.has(t),n=await d.rpc("relay.getGroup",{groupId:t});R.set(t,n),h==="group_chat"&&$===t&&(Ke(t)||v(!s))}catch(s){e||p(s instanceof Error?s.message:"读取群聊失败")}}function De(){ee&&window.clearInterval(ee);let t=0;ee=window.setInterval(()=>{!d||document.hidden||(t+=1,h==="account_chat"&&o?(I(o,!0),t%4===0&&M(!0)):h==="group_chat"&&$?D($,!0):M(!0))},2400)}async function ae(t){ve(t),d?.destroy(),d=new Ce(t,e=>{w=e;const s=document.getElementById("brand-status-text"),n=document.getElementById("btn-open-relay-settings");if(s&&n){const l=e.hostOnline?`${t.mode==="relay"?"E2EE":"LAN"}${e.latencyMs!=null?` · ${e.latencyMs}ms`:""}`:e.error?"重连中":"连接中";s.textContent=l;const r=n.querySelector(".conn-dot");r&&(r.className=`conn-dot ${P()}`)}else{const l=document.querySelector(".conn-dot");l&&(l.className=`conn-dot ${P()}`)}}),v(!1),await d.connect(),t.mode==="relay"?window.setTimeout(()=>void M(!0),450):await M(!1),De()}function te(t){if(o=t,Ae(t),y=!1,k=!1,U=!1,h==="spaces"){v(!1),x(t,"spaces",!1);return}if(h==="account_settings"){v(!1),x(t,"settings",!1);return}h="account_chat",B="",v(!0),I(t,!1)}async function de(t,e=!0){if(d){ne=!0,k&&v(!1);try{const s=await d.rpc("relay.listThreads",{accountId:t},18e3);z.set(t,s)}catch(s){e||p(s instanceof Error?s.message:"同步旁聊列表失败")}finally{ne=!1,(k||h==="account_chat")&&v(!1)}}}async function se(t,e){if(!d||!o)return;const s=o;k=!1,h="account_chat",p(`正在切换到「${e||"会话"}」…`,1400),v(!1);try{const n=await d.rpc("relay.selectThread",{accountId:s,href:t||void 0,label:e||void 0},22e3);T.set(s,n),B="",o===s&&h==="account_chat"&&v(!0)}catch(n){p(n instanceof Error?n.message:"切换旁聊失败")}}async function x(t,e,s=!0,n){if(d){W=!0,(h==="spaces"||h==="account_settings")&&v(!1);try{const l=await d.rpc("relay.navigateSection",{accountId:t,section:e,url:n?.url,clickLabel:n?.clickLabel},22e3),r=n?.targetBucket??(e==="settings"||h==="account_settings"?"settings":"spaces");J.set(`${t}:${r}`,l)}catch(l){s||p(l instanceof Error?l.message:"读取页面失败")}finally{W=!1,v(!1)}}}function L(t){if(y=!1,k=!1,U=!1,t==="groups"){h="groups",$=null,v(!1),M(!0);return}if(t==="spaces"){O(),h="spaces",v(!1),o&&x(o,"spaces",!1,{targetBucket:"spaces"});return}if(t==="account_settings"){O(),h="account_settings",v(!1),o&&x(o,"settings",!1,{targetBucket:"settings"});return}if(t==="relay_settings"){h="relay_settings",v(!1);return}if(O(),h="account_chat",B="",v(!0),o){const e=o;d?.rpc("relay.navigateSection",{accountId:e,section:"chat"}).catch(()=>{}),I(e,!0)}}async function $e(){if(!(!o||!d))try{await d.rpc("relay.approvePending",{accountId:o}),p("已发送允许指令"),window.setTimeout(()=>o&&void I(o,!0),900)}catch(t){p(t instanceof Error?t.message:"授权操作失败")}}async function We(){if(!o||!d)return;const t=o,e=document.getElementById("btn-load-earlier");e&&(e.disabled=!0,e.textContent="正在加载更早历史…");try{const s=await d.rpc("relay.loadEarlierChat",{accountId:t},2e4);T.set(t,s),h==="account_chat"&&o===t&&(B="",Y(t))}catch(s){p(s instanceof Error?s.message:"加载更早历史失败"),e&&(e.disabled=!1,e.textContent="↑ 加载更早历史")}}function Ee(){document.getElementById("btn-load-earlier")?.addEventListener("click",()=>void We()),document.getElementById("btn-sync-history-empty")?.addEventListener("click",()=>{o&&(p("正在同步当前账号历史记录…",1600),B="",I(o,!1))})}function Ve(){Ee(),document.getElementById("btn-pair-submit")?.addEventListener("click",()=>{const a=document.getElementById("pair-url-input")?.value||"",i=pe(a,window.location.origin);if(!i){/^wss?:\/\//i.test(a.trim())||a.includes(".workers.dev")?p("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴",4e3):p("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接",3200);return}ge(i),ae(i),p("配对成功，正在连接电脑端…")}),document.querySelectorAll("[data-open-switcher]").forEach(a=>{a.addEventListener("click",()=>{k=!1,y=!y,v(!1)})}),document.getElementById("btn-open-threads")?.addEventListener("click",()=>{y=!1,k=!k,v(!1),k&&o&&de(o,!1)}),document.getElementById("threads-backdrop")?.addEventListener("click",()=>{k=!1,v(!1)}),document.getElementById("btn-close-threads")?.addEventListener("click",()=>{k=!1,v(!1)}),document.getElementById("btn-drawer-refresh-threads")?.addEventListener("click",()=>{o&&de(o,!1)}),document.getElementById("btn-open-relay-settings")?.addEventListener("click",()=>{L("relay_settings")}),document.getElementById("btn-back-from-relay")?.addEventListener("click",()=>{L("account_chat")}),document.getElementById("btn-drawer-new-chat")?.addEventListener("click",async a=>{if(!o||!d)return;const i=a.currentTarget?.dataset.newSideLabel||"";k=!1;try{i?(await se("",i),p("已发起新旁聊")):(await d.rpc("relay.newChat",{accountId:o}),T.delete(o),K.delete(o),B="",p("已开启新对话"),v(!0),window.setTimeout(()=>o&&void I(o,!0),1200))}catch(u){p(u instanceof Error?u.message:"开启新对话失败")}}),document.querySelectorAll("[data-select-thread-idx]").forEach(a=>{a.addEventListener("click",()=>{se(a.dataset.threadHref||"",a.dataset.threadLabel||"")})}),document.querySelectorAll("[data-open-muse-nav-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!o)return;const i=a.dataset.openMuseNavHref||"",u=a.dataset.openMuseNavLabel||"";k=!1,/spaces|空间/i.test(i+" "+u)?L("spaces"):/settings|设置/i.test(i+" "+u)?L("account_settings"):(h="spaces",v(!1),await x(o,"openItem",!1,{url:i,clickLabel:u,targetBucket:"spaces"}))})}),document.getElementById("btn-drawer-go-main")?.addEventListener("click",()=>{se("https://muse.ai/","主对话")}),document.getElementById("btn-drawer-go-spaces")?.addEventListener("click",()=>L("spaces")),document.getElementById("btn-drawer-go-acc-settings")?.addEventListener("click",()=>L("account_settings")),document.querySelectorAll("[data-nav-tab]").forEach(a=>{a.addEventListener("click",()=>{const i=a.dataset.navTab;i&&L(i)})}),document.getElementById("btn-refresh-spaces")?.addEventListener("click",()=>{o&&x(o,"spaces",!1,{targetBucket:"spaces"})}),document.getElementById("btn-spaces-reload")?.addEventListener("click",()=>{o&&x(o,"spaces",!1,{targetBucket:"spaces"})}),document.getElementById("btn-spaces-focus-desktop")?.addEventListener("click",async()=>{!o||!d||(await d.rpc("relay.navigateSection",{accountId:o,section:"focusDesktop"}),p("已在电脑端切到该账号前台"))}),document.querySelectorAll("[data-open-space-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!o)return;const i=a.dataset.openSpaceHref||"",u=a.dataset.openSpaceLabel||"";p(`正在打开「${u}」…`,1400),await x(o,"openItem",!1,{url:i,clickLabel:u,targetBucket:"spaces"})})}),document.querySelectorAll("[data-section-action]").forEach(a=>{a.addEventListener("click",async()=>{if(!o)return;const i=a.dataset.sectionAction||"";p(`已触发「${i}」`,1400),await x(o,"openItem",!1,{clickLabel:i,targetBucket:"spaces"})})}),document.getElementById("btn-set-refresh-quota")?.addEventListener("click",async()=>{p("正在同步全部账号额度…",1400);try{await d?.rpc("relay.refreshQuota",{})}catch{}j="",await M(!1),v(!1)}),document.getElementById("btn-set-reload-web")?.addEventListener("click",async()=>{!o||!d||(p("正在刷新该账号的 Muse 网页…",1500),await d.rpc("relay.navigateSection",{accountId:o,section:"reload"}),p("网页已刷新"))}),document.getElementById("btn-set-open-muse-settings")?.addEventListener("click",()=>{o&&(p("正在同步该账号的 Muse 网页设置…",1500),x(o,"settings",!1,{targetBucket:"settings"}))}),document.getElementById("btn-set-focus-desktop")?.addEventListener("click",async()=>{!o||!d||(await d.rpc("relay.navigateSection",{accountId:o,section:"focusDesktop"}),p("已在电脑端切到该账号前台"))}),document.getElementById("btn-set-go-chat")?.addEventListener("click",()=>L("account_chat")),document.querySelectorAll("[data-open-settings-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!o)return;const i=a.dataset.openSettingsHref||"",u=a.dataset.openSettingsLabel||"";p(`正在同步「${u}」…`,1400),await x(o,"openItem",!1,{url:i,clickLabel:u,targetBucket:"settings"})})}),document.getElementById("switcher-backdrop")?.addEventListener("click",()=>{y=!1,v(!1)}),document.getElementById("btn-close-sheet")?.addEventListener("click",()=>{y=!1,v(!1)}),document.querySelectorAll("[data-switch-account]").forEach(a=>{a.addEventListener("click",()=>{const i=a.dataset.switchAccount;i&&te(i)})}),document.getElementById("btn-sw-refresh")?.addEventListener("click",async()=>{p("正在同步全部账号状态…",1200);try{await d?.rpc("relay.refreshQuota",{})}catch{}j="",await M(!1),v(!1)}),document.getElementById("btn-sw-best")?.addEventListener("click",async()=>{if(d){y=!1;try{const a=await d.rpc("relay.switchBest",{handoff:!1});a?.accountId&&(p(`已切至最充裕号：${a.alias||""}`),te(a.accountId))}catch(a){p(a instanceof Error?a.message:"切换失败")}}}),document.getElementById("btn-sw-acc-settings")?.addEventListener("click",()=>L("account_settings")),document.getElementById("btn-sw-relay-conn")?.addEventListener("click",()=>L("relay_settings")),document.getElementById("btn-refresh-snapshot")?.addEventListener("click",async()=>{p("正在同步电脑端状态…",1200),j="",await M(!1),v(!1)}),document.querySelectorAll("[data-open-group]").forEach(a=>{a.addEventListener("click",()=>{const i=a.dataset.openGroup;i&&($=i,h="group_chat",G="",v(!0),D(i,!1))})}),document.getElementById("btn-back-groups")?.addEventListener("click",()=>{$=null,h="groups",v(!1),M(!0)}),document.getElementById("btn-refresh-chat")?.addEventListener("click",()=>{o&&(B="",I(o,!1))}),document.getElementById("btn-refresh-group")?.addEventListener("click",()=>{$&&(G="",D($,!1))}),document.getElementById("btn-new-chat")?.addEventListener("click",async()=>{if(!(!o||!d))try{await d.rpc("relay.newChat",{accountId:o}),T.delete(o),K.delete(o),B="",p("已开启新对话"),v(!0),window.setTimeout(()=>o&&void I(o,!0),1200)}catch(a){p(a instanceof Error?a.message:"开启新对话失败")}}),document.getElementById("btn-handoff-chat")?.addEventListener("click",async()=>{if(!(!o||!d)){p("正在提取上下文并切换最充裕号…");try{const a=await d.rpc("relay.switchBest",{currentAccountId:o,handoff:!0});a?.accountId&&(p(`已续聊切换至 ${a.alias||"最充裕号"}`),te(a.accountId))}catch(a){p(a instanceof Error?a.message:"跨号续聊失败")}}}),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void $e()),document.getElementById("btn-toggle-prompts")?.addEventListener("click",()=>{U=!U,v(!1)}),document.querySelectorAll("[data-quick-prompt]").forEach(a=>{a.addEventListener("click",()=>{const i=document.getElementById("chat-input");if(!i)return;i.value=a.dataset.quickPrompt||"",C(i),U=!1,v(!1);const u=document.getElementById("chat-input");u&&(u.value=a.dataset.quickPrompt||"",C(u),u.focus())})}),document.querySelectorAll("[data-mention]").forEach(a=>{a.addEventListener("click",()=>{const i=document.getElementById("group-input");if(!i)return;const u=a.dataset.mention||"";i.value=i.value?`${i.value.trimEnd()} ${u}`:u,C(i),i.focus()})});const t=document.getElementById("chat-input");t?.addEventListener("input",()=>C(t));const e=document.getElementById("group-input");e?.addEventListener("input",()=>C(e));const s=document.getElementById("app"),n=a=>{s?.classList.toggle("kb-open",a)};t?.addEventListener("focus",()=>n(!0)),t?.addEventListener("blur",()=>window.setTimeout(()=>n(!1),120)),e?.addEventListener("focus",()=>n(!0)),e?.addEventListener("blur",()=>window.setTimeout(()=>n(!1),120));const l=async()=>{const a=document.getElementById("chat-input");if(!a||!o||!d||_)return;const i=a.value.trim();if(!i)return;const u=o;_=!0,a.value="",C(a),K.set(u,{text:i,atMs:Date.now()}),Y(u);const f=document.getElementById("btn-send-chat");f&&(f.disabled=!0);try{await d.rpc("relay.sendChat",{accountId:u,text:i},35e3),window.setTimeout(()=>o===u&&void I(u,!0),900)}catch(g){p(g instanceof Error?g.message:"发送失败")}finally{_=!1;const g=document.getElementById("btn-send-chat");g&&(g.disabled=!1)}};document.getElementById("btn-send-chat")?.addEventListener("click",()=>void l()),t?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),l())});const r=async()=>{const a=document.getElementById("group-input");if(!a||!$||!d||_)return;const i=a.value.trim();if(!i)return;const u=$;_=!0,a.value="",C(a);const f=document.getElementById("btn-send-group");f&&(f.disabled=!0);try{await d.rpc("relay.sendGroup",{groupId:u,text:i},35e3),await D(u,!0)}catch(g){p(g instanceof Error?g.message:"群聊发送失败")}finally{_=!1;const g=document.getElementById("btn-send-group");g&&(g.disabled=!1)}};document.getElementById("btn-send-group")?.addEventListener("click",()=>void r()),e?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),r())}),document.getElementById("btn-copy-pair-url")?.addEventListener("click",async()=>{if(!d)return;const a=Ie(d.config);try{await navigator.clipboard.writeText(a),p("已复制完整配对链接，可在 Safari 直接打开")}catch{p("请直接复制浏览器地址栏链接即可",2800)}}),document.getElementById("btn-reconnect")?.addEventListener("click",()=>{d&&(ae(d.config),p("正在重新连接…"))}),document.getElementById("btn-unpair")?.addEventListener("click",()=>{d?.destroy(),d=null,b=null,T.clear(),z.clear(),J.clear(),R.clear(),o=null,$=null,y=!1,k=!1,Me(),p("已解除配对"),v(!1)})}"serviceWorker"in navigator&&window.location.protocol!=="file:"&&window.addEventListener("load",()=>{navigator.serviceWorker.register("./sw.js").catch(()=>{})});const ze=Te(),ue=ze||Le();ue?ae(ue):v(!1);
