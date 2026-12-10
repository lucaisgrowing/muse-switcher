(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const r of document.querySelectorAll('link[rel="modulepreload"]'))n(r);new MutationObserver(r=>{for(const o of r)if(o.type==="childList")for(const c of o.addedNodes)c.tagName==="LINK"&&c.rel==="modulepreload"&&n(c)}).observe(document,{childList:!0,subtree:!0});function s(r){const o={};return r.integrity&&(o.integrity=r.integrity),r.referrerPolicy&&(o.referrerPolicy=r.referrerPolicy),r.crossOrigin==="use-credentials"?o.credentials="include":r.crossOrigin==="anonymous"?o.credentials="omit":o.credentials="same-origin",o}function n(r){if(r.ep)return;r.ep=!0;const o=s(r);fetch(r.href,o)}})();const xe="muse_mobile_relay_conn_v1";function Ye(e){const t=e.length%4===0?"":"=".repeat(4-e.length%4),s=(e+t).replace(/-/g,"+").replace(/_/g,"/"),n=atob(s),r=new Uint8Array(n.length);for(let o=0;o<n.length;o++)r[o]=n.charCodeAt(o);return r}function Le(e){let t="";for(let s=0;s<e.length;s++)t+=String.fromCharCode(e[s]);return btoa(t)}function Me(e){const t=atob(e),s=new Uint8Array(t.length);for(let n=0;n<t.length;n++)s[n]=t.charCodeAt(n);return s}function _e(e,t){const s=(e||"").trim();if(!s)return null;let n="",r=t||"";if(s.includes("#")){const b=s.indexOf("#"),g=s.slice(0,b);if(n=s.slice(b+1),/^https?:\/\//i.test(g))try{r=new URL(g).origin}catch{}}else if(s.includes("?")){const b=s.indexOf("?"),g=s.slice(0,b);if(n=s.slice(b+1),/^https?:\/\//i.test(g))try{r=new URL(g).origin}catch{}}else if(s.includes("="))n=s;else return null;const o=new URLSearchParams(n),c=(o.get("relay")||"").trim(),h=(o.get("room")||"").trim(),i=(o.get("key")||"").trim();if(c&&h&&i)return{mode:"relay",relayUrl:c.replace(/\/+$/,""),roomId:h,e2eeKey:i};const d=(o.get("pair")||o.get("token")||"").trim(),p=(o.get("host")||r||"").trim().replace(/\/+$/,"");return d&&p&&/^https?:\/\//i.test(p)?{mode:"lan",hostUrl:p,token:d}:null}function Ke(){try{const e=localStorage.getItem(xe);if(!e)return null;const t=JSON.parse(e);if(t&&t.mode==="lan"&&t.hostUrl&&t.token||t&&t.mode==="relay"&&t.relayUrl&&t.roomId&&t.e2eeKey)return t}catch{}return null}function Ae(e){return e.mode==="relay"?`#relay=${encodeURIComponent(e.relayUrl)}&room=${encodeURIComponent(e.roomId)}&key=${encodeURIComponent(e.e2eeKey)}`:typeof window<"u"&&window.location.origin===e.hostUrl?`#pair=${encodeURIComponent(e.token)}`:`#host=${encodeURIComponent(e.hostUrl)}&pair=${encodeURIComponent(e.token)}`}function Fe(e){return`${typeof window<"u"?`${window.location.origin}${window.location.pathname}`:"https://lucaisgrowing.github.io/muse-switcher/mobile/"}${Ae(e)}`}function Ue(e){try{const t=Ae(e);window.location.hash!==t&&window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}${t}`)}catch{}}function He(e){try{localStorage.setItem(xe,JSON.stringify(e))}catch{}Ue(e)}function Ve(){try{localStorage.removeItem(xe)}catch{}try{window.history.replaceState(null,"",window.location.pathname+window.location.search)}catch{}}function ze(){const e=window.location.hash||"";if(!e||e.length<4)return null;const t=_e(window.location.href,window.location.origin);return t&&He(t),t}class Je{constructor(t,s){this.ws=null,this.cryptoKey=null,this.pending=new Map,this.reconnectTimer=null,this.pingTimer=null,this.lastRxAt=0,this.onWakeBound=null,this.destroyed=!1,this.status={connected:!1,hostOnline:!1,latencyMs:null,error:null},this.cfg=t,this.onStatusChange=s}get config(){return this.cfg}emitStatus(t){this.status={...this.status,...t},this.onStatusChange(this.status)}async connect(){if(this.cfg.mode==="lan"){this.emitStatus({connected:!0,hostOnline:!0,error:null});return}if(!this.cryptoKey){const t=Ye(this.cfg.e2eeKey);if(t.length!==32){this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效（需 32 字节）"});return}const s=t.buffer.slice(t.byteOffset,t.byteOffset+t.byteLength);this.cryptoKey=await crypto.subtle.importKey("raw",s,"AES-GCM",!1,["encrypt","decrypt"])}this.attachWakeListeners(),this.openWebSocket()}attachWakeListeners(){this.onWakeBound||typeof window>"u"||(this.onWakeBound=()=>{if(this.destroyed||this.cfg.mode!=="relay"||typeof document<"u"&&document.visibilityState==="hidden")return;const t=this.lastRxAt>0&&Date.now()-this.lastRxAt>2e4;if(!this.ws||this.ws.readyState!==WebSocket.OPEN||t)this.forceReconnect();else try{this.ws.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}},window.addEventListener("online",this.onWakeBound),window.addEventListener("focus",this.onWakeBound),typeof document<"u"&&document.addEventListener("visibilitychange",this.onWakeBound))}forceReconnect(){if(this.destroyed||this.cfg.mode!=="relay")return;this.reconnectTimer&&(window.clearTimeout(this.reconnectTimer),this.reconnectTimer=null),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null);const t=this.ws;if(this.ws=null,t){t.onclose=null,t.onerror=null,t.onmessage=null;try{t.close()}catch{}}this.openWebSocket()}openWebSocket(){if(this.destroyed||this.cfg.mode!=="relay"||this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const s=`${this.cfg.relayUrl.replace(/^http:\/\//i,"ws://").replace(/^https:\/\//i,"wss://")}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;try{const n=new WebSocket(s);this.ws=n,this.lastRxAt=Date.now(),n.onopen=()=>{this.ws===n&&(this.lastRxAt=Date.now(),this.emitStatus({connected:!0,error:null}),this.pingTimer&&window.clearInterval(this.pingTimer),this.pingTimer=window.setInterval(()=>{if(!(this.ws!==n||n.readyState!==WebSocket.OPEN)){if(Date.now()-this.lastRxAt>34e3){this.forceReconnect();return}try{n.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}}},15e3))},n.onmessage=r=>{this.ws===n&&(this.lastRxAt=Date.now(),this.handleWsMessage(String(r.data||"")))},n.onerror=()=>{this.ws===n&&this.emitStatus({error:"中继连接异常，正在重试…"})},n.onclose=()=>{this.ws===n&&(this.ws=null,this.emitStatus({connected:!1,hostOnline:!1}),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null),this.destroyed||(this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.reconnectTimer=window.setTimeout(()=>this.openWebSocket(),2200)))}}catch(n){this.emitStatus({connected:!1,hostOnline:!1,error:n instanceof Error?n.message:"无法建立 WebSocket 连接"})}}async handleWsMessage(t){let s;try{s=JSON.parse(t)}catch{return}if(s.type==="presence"||s.type==="pong"){this.emitStatus({connected:!0,hostOnline:!!s.hostOnline,error:s.hostOnline?null:"电脑端 Muse Switcher 暂未在线"});return}if(s.type==="error"){const n=typeof s.id=="string"?s.id:"",r=s.message==="host_offline"?"电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联":String(s.message||"中继返回错误");if(n&&this.pending.has(n)){const o=this.pending.get(n);window.clearTimeout(o.timer),this.pending.delete(n),o.reject(new Error(r))}else this.emitStatus({hostOnline:s.message!=="host_offline",error:r});return}if(s.type==="e2ee"&&typeof s.iv=="string"&&typeof s.ct=="string"&&this.cryptoKey)try{const n=Me(s.iv),r=Me(s.ct),o=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),c=r.buffer.slice(r.byteOffset,r.byteOffset+r.byteLength),h=await crypto.subtle.decrypt({name:"AES-GCM",iv:o},this.cryptoKey,c),i=new TextDecoder().decode(h),d=JSON.parse(i);if(d.id&&this.pending.has(d.id)){const p=this.pending.get(d.id);window.clearTimeout(p.timer),this.pending.delete(d.id),d.ok?p.resolve(d.data):p.reject(new Error(d.error||"桌面端执行失败"))}}catch{}}async rpc(t,s={},n=25e3){const r=performance.now();if(this.cfg.mode==="lan"){const p=new AbortController,b=window.setTimeout(()=>p.abort(),n);try{const g=await fetch(`${this.cfg.hostUrl}/api/rpc`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${this.cfg.token}`},body:JSON.stringify({method:t,params:s}),signal:p.signal});if(window.clearTimeout(b),g.status===401)throw new Error("配对令牌已失效，请在电脑端重新扫码配对");const w=await g.json(),x=Math.round(performance.now()-r);if(!w.ok)throw new Error(w.error||`请求失败 (${g.status})`);return this.emitStatus({connected:!0,hostOnline:!0,latencyMs:x,error:null}),w.data}catch(g){window.clearTimeout(b);const w=g instanceof Error&&g.name==="AbortError"?"请求超时，请检查手机与电脑是否在同一网络":g instanceof Error?g.message:"连接电脑失败";throw this.emitStatus({connected:!1,hostOnline:!1,error:w}),new Error(w)}}if(this.cryptoKey||await this.connect(),!this.ws||this.ws.readyState!==WebSocket.OPEN)throw this.openWebSocket(),new Error("正在连接公网加密中继，请稍候重试…");const o=`m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`,c=new TextEncoder().encode(JSON.stringify({id:o,method:t,params:s})),h=crypto.getRandomValues(new Uint8Array(12)),i=await crypto.subtle.encrypt({name:"AES-GCM",iv:h},this.cryptoKey,c),d={v:1,type:"e2ee",id:o,iv:Le(h),ct:Le(new Uint8Array(i))};return new Promise((p,b)=>{const g=window.setTimeout(()=>{this.pending.delete(o),b(new Error("远程响应超时，请确认电脑端在线"))},n);this.pending.set(o,{resolve:w=>{this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Math.round(performance.now()-r),error:null}),p(w)},reject:b,timer:g}),this.ws.send(JSON.stringify(d))})}destroy(){this.destroyed=!0,this.onWakeBound&&typeof window<"u"&&(window.removeEventListener("online",this.onWakeBound),window.removeEventListener("focus",this.onWakeBound),typeof document<"u"&&document.removeEventListener("visibilitychange",this.onWakeBound),this.onWakeBound=null),this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.pingTimer&&window.clearInterval(this.pingTimer);for(const t of this.pending.values())window.clearTimeout(t.timer),t.reject(new Error("连接已关闭"));this.pending.clear();try{this.ws?.close()}catch{}this.ws=null}}const je="muse_mobile_last_account_v1",Oe="https://github.com/lucaisgrowing/muse-switcher",Xe='<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.94c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>';let u=null,L={connected:!1,hostOnline:!1,latencyMs:null,error:null},E=null,m="account_chat",a=null,I=null,S=!1,M=!1,$e=!1,H=!1,K=!1,_=new Map,de=new Map,me=new Map,ue=new Map,X=null,ne=!1,se=!1,J=0,ee=null,$=null,ae="native",F=!1,Be=new Map,pe=new Map,re=new Map,N=!1,ve=null,be=null,we=null,T="",oe="",Y="";function l(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function qe(e){const t=String(e||"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"").trim();let s=l(t);return s=s.replace(/```([\s\S]*?)```/g,(n,r)=>`<pre><code>${r.trim()}</code></pre>`),s=s.replace(/`([^`\n]+)`/g,"<code>$1</code>"),s=s.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>"),s=s.replace(/(https?:\/\/[^\s<>"')]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'),s}function f(e,t=2200){ve=e,Ie(),be&&window.clearTimeout(be),be=window.setTimeout(()=>{ve=null,Ie()},t)}function Ie(){let e=document.getElementById("muse-mobile-toast");if(!ve){e?.remove();return}e||(e=document.createElement("div"),e.id="muse-mobile-toast",e.className="toast",document.body.appendChild(e)),e.textContent=ve}function z(e){return(e||"M").trim().slice(0,1).toUpperCase()}function Qe(e){try{localStorage.setItem(je,e)}catch{}}function Ze(){try{return localStorage.getItem(je)}catch{return null}}function Se(){return[...E?.accounts??[]].sort((t,s)=>+!!s.pinned-+!!t.pinned)}function V(){const e=Se();if(e.length===0){a=null;return}if(a&&e.some(s=>s.id===a))return;const t=Ze();if(t&&e.some(s=>s.id===t)){a=t;return}if(E?.activeAccountId&&e.some(s=>s.id===E.activeAccountId)){a=E.activeAccountId;return}a=e[0].id}function Q(){return u?L.connected&&L.hostOnline?"ok":L.connected?"warn":"err":""}function le(e){return e.botState==="needs_auth"?"warn":e.botState==="working"?"working":e.authState==="authenticated"?"ok":e.authState==="logged_out"?"err":""}function fe(e){const t=e.quotaDetail;if(t){const n=t.planUsedPercent??e.quotaPercent??0;return n>=99&&t.extraLabel?{pct:t.extraUsedPercent??0,label:`基础满 · 额外 ${t.extraUsedPercent??0}%`,isExtra:!0}:{pct:n,label:`${t.planLabel||"基础"} ${n}%`,isExtra:!1}}const s=e.quotaPercent??0;return{pct:s,label:e.quotaText||(e.quotaPercent!=null?`已用 ${s}%`:"在线"),isExtra:!1}}function P(e){e.style.height="auto",e.style.height=`${Math.min(118,Math.max(32,e.scrollHeight))}px`}function Re(e){const t=_.get(e.id),s=pe.get(e.id),n=[...t?.messages??[]];s&&Date.now()-s.atMs<45e3&&(n.some(p=>p.role==="user"&&p.content.trim()===s.text.trim())||n.push({role:"user",content:s.text}));const r=!!(t?.isGenerating||e.botState==="working"),o=!!(t?.hasPendingApproval||e.botState==="needs_auth"),c=`${e.id}|${r?1:0}|${o?1:0}|${n.length}|${n[n.length-1]?.content.slice(-80)||""}|${t?1:0}`;if(!t&&n.length===0)return{fp:c,isWorking:r,needsApproval:o,html:`
        <div class="skeleton-wrap">
          <div class="skel-bubble" style="width:68%;align-self:flex-start"></div>
          <div class="skel-bubble" style="width:52%;align-self:flex-end"></div>
          <div class="skel-bubble" style="width:76%;align-self:flex-start;height:66px"></div>
        </div>
      `};const h=n.length===0?`<div class="empty-state">
          <div>当前会话暂无消息，直接发一条消息开始吧</div>
          <button class="btn sm" id="btn-sync-history-empty" style="margin-top:12px">↻ 重新同步历史记录</button>
        </div>`:`<div class="history-top-bar">
            <button class="history-pill-btn" id="btn-load-earlier">↑ 加载更早历史</button>
          </div>`+n.map((d,p)=>{const g=(p>0?n[p-1].role:null)!==d.role,w=Array.isArray(d.images)&&d.images.length>0?`<div class="msg-imgs">${d.images.map(k=>`<img class="msg-img" src="${l(k)}" alt="" loading="lazy" />`).join("")}</div>`:"",x=d.content?qe(d.content):"",W=g?d.role==="assistant"?`<div class="msg-sender">
                    <span class="msg-mini-av">${e.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(z(e.alias))}</span>
                    <span>${l(e.alias)}</span>
                  </div>`:'<div class="msg-sender user-side"><span>我</span></div>':"";return`
            <div class="msg-row ${d.role}">
              ${W}
              <div class="bubble">${x}${w}</div>
            </div>
          `}).join("");return{fp:c,isWorking:r,needsApproval:o,html:h+(r?`<div class="msg-row assistant">
        <div class="bubble" style="display:inline-flex;align-items:center;gap:9px;color:var(--text-muted)">
          <span class="typing-dots"><i></i><i></i><i></i></span>
          <span style="font-size:13.5px">Muse 正在思考回复…</span>
        </div>
      </div>`:"")}}function De(e){const t=e?.messages??[],s=t[t.length-1],n=`${e?.id||""}|${t.length}|${s?.status||""}|${s?.content.slice(-80)||""}`;if(t.length===0)return{fp:n,html:'<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>'};const r=t.map(o=>{const c=o.role==="user",h=o.status==="streaming"||o.status==="pending"?'<span class="badge working"><span class="pulse-dot"></span>回复中</span>':o.status==="error"||o.status==="needs_auth"?`<span class="badge err">${o.status==="needs_auth"?"待授权":"失败"}</span>`:"";return`
        <div class="msg-row ${c?"user":"assistant"}">
          ${c?"":`<div class="msg-sender">${l(o.senderName)} ${h}</div>`}
          <div class="bubble">${qe(o.content||o.error||(o.status==="pending"?"等待响应…":""))}</div>
        </div>
      `}).join("");return{fp:n,html:r}}function j(){const e=u?L.hostOnline?`${u.config.mode==="relay"?"E2EE":"LAN"}${L.latencyMs!=null?` · ${L.latencyMs}ms`:""}`:L.error?"重连中":"连接中":"手机互联";return`
    <div class="brand-bar">
      <div class="brand-bar-left">
        <img class="brand-mini-ico" src="./icon-192.png" alt="" />
        <span class="brand-title">Muse Switcher</span>
      </div>
      <div class="brand-bar-right">
        ${u?`<button class="brand-status-pill ${m==="relay_settings"?"active":""}" id="btn-open-relay-settings" title="Relay 手机互联连接设置" aria-label="Relay 连接设置">
                <span class="conn-dot ${Q()}"></span>
                <span id="brand-status-text">${l(e)}</span>
              </button>`:`<span class="brand-status-pill">
                <span class="conn-dot ${Q()}"></span>
                <span>${l(e)}</span>
              </span>`}
        <a class="brand-gh-link" href="${Oe}" target="_blank" rel="noopener noreferrer" title="Muse Switcher GitHub" aria-label="GitHub 开源仓库">
          ${Xe}
        </a>
      </div>
    </div>
  `}function R(){if(!u)return"";const e=E?.groups.length??0,t=m==="account_chat",s=m==="spaces",n=m==="groups"||m==="group_chat",r=m==="account_settings";return`
    <nav class="bottom-tabbar" aria-label="Muse 导航">
      <button class="tabbar-btn ${t?"active":""}" data-nav-tab="account_chat">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        <span>对话</span>
      </button>
      <button class="tabbar-btn ${s?"active":""}" data-nav-tab="spaces">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/></svg>
        <span>空间</span>
      </button>
      <button class="tabbar-btn ${n?"active":""}" data-nav-tab="groups">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        ${e>0?`<span class="tabbar-badge">${e}</span>`:""}
        <span>群聊</span>
      </button>
      <button class="tabbar-btn ${r?"active":""}" data-nav-tab="account_settings">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        <span>账号设置</span>
      </button>
    </nav>
  `}function et(){if(!M)return"";const e=a?E?.accounts.find(r=>r.id===a):null,t=a?de.get(a):null,s=t?.threads??[],n=t?.newSideChatLabel?`+ ${t.newSideChatLabel.replace(/^\+\s*/,"")}`:"+ 新对话";return`
    <div class="switcher-backdrop" id="threads-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="旁聊列表">
      <div class="sheet-grabber-wrap" id="btn-close-threads">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span>旁聊 · ${l(e?.alias||"Muse")}</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center">
          <button class="btn sm" id="btn-drawer-new-chat" data-new-side-label="${l(t?.newSideChatLabel||"")}">${l(n)}</button>
          <button class="icon-btn" id="btn-drawer-refresh-threads" style="width:30px;height:30px" title="刷新旁聊列表" aria-label="刷新旁聊">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
      <div class="switcher-list">
        ${$e&&s.length===0?'<div class="empty-state" style="padding:24px 12px">正在从电脑端同步旁聊列表…</div>':s.length===0?`<div class="empty-state" style="padding:20px 12px">
                  <div>当前账号暂无旁聊，点右上角可新建或刷新</div>
                </div>`:s.map((r,o)=>`
                  <button class="thread-item ${r.active?"active":""}" data-select-thread-idx="${o}" data-thread-href="${l(r.href||"")}" data-thread-label="${l(r.title)}">
                    <div class="thread-ico">
                      ${r.isSideChat?'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>':'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'}
                      ${r.unread?'<span class="unread-dot" style="top:-2px;right:-2px"></span>':""}
                    </div>
                    <div class="thread-meta">
                      <div class="thread-title">${l(r.title)}</div>
                      ${r.preview?`<div class="thread-sub">${l(r.preview)}</div>`:""}
                    </div>
                    ${r.active?'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>':""}
                  </button>
                `).join("")}
      </div>
      <div class="switcher-foot">
        <button class="sw-foot-btn" id="btn-drawer-go-main">💬 主聊天</button>
        <button class="sw-foot-btn" id="btn-drawer-go-spaces">🗂️ 空间</button>
        <button class="sw-foot-btn" id="btn-drawer-go-acc-settings">⚙️ 账号设置</button>
      </div>
    </div>
  `}function tt(){return`
    <header class="app-header">
      ${j()}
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
  `}function D(){if(!S)return"";const e=Se();return`
    <div class="switcher-backdrop" id="switcher-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="切换 Muse 账号">
      <div class="sheet-grabber-wrap" id="btn-close-sheet">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span class="conn-dot ${Q()}"></span>
          <span>切换 Muse 账号 (${e.length})</span>
        </div>
        <button class="icon-btn" id="btn-sw-refresh" style="width:30px;height:30px" title="同步状态与额度" aria-label="同步状态">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
      ${e.length>0?`<div class="avatar-rail">
              ${e.map(t=>`
                    <button class="avatar-rail-btn ${m==="account_chat"&&a===t.id?"active":""}" data-switch-account="${l(t.id)}">
                      <div class="sw-av-wrap">
                        <div class="avatar lg">${t.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(z(t.alias))}</div>
                        <span class="sw-status-dot ${le(t)}"></span>
                      </div>
                      <span class="avatar-rail-name">${l(t.alias)}</span>
                    </button>
                  `).join("")}
            </div>`:""}
      <div class="switcher-list">
        ${e.length===0?'<div class="empty-state" style="padding:20px 10px">暂无账号，请先在电脑端添加</div>':e.map(t=>{const s=m==="account_chat"&&a===t.id,n=fe(t),r=t.botState==="needs_auth"?'<span class="badge warn">待授权</span>':t.botState==="working"?'<span class="badge working"><span class="pulse-dot"></span>工作中</span>':"";return`
                    <button class="switcher-item ${s?"active":""}" data-switch-account="${l(t.id)}">
                      <div class="sw-meta">
                        <div class="sw-name-row">
                          <span class="sw-name">${t.pinned?"📌 ":""}${l(t.alias)}</span>
                          ${r}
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
        <button class="sw-foot-btn ${m==="account_settings"?"active":""}" id="btn-sw-acc-settings">⚙️ 账号设置</button>
        <button class="sw-foot-btn ${m==="relay_settings"?"active":""}" id="btn-sw-relay-conn">🔗 Relay 连接</button>
      </div>
    </div>
  `}function Pe(){const e=Se(),t=e.find(r=>r.id===a)||e[0]||null,s=e.some(r=>r.botState==="needs_auth"),n=e.length;return`
    <button class="composer-av-btn" data-open-switcher="1" aria-expanded="${S?"true":"false"}" aria-label="切换 Muse 账号">
      <div class="composer-av-circle">
        ${t?.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(z(t?.alias||"M"))}
      </div>
      ${s?'<span class="composer-av-badge warn">!</span>':n>1?`<span class="composer-av-badge">${n}</span>`:""}
    </button>
  `}function st(e){const t=e?E?.accounts.find(i=>i.id===e):null;if(!t)return`
      <header class="app-header">
        ${j()}
        <div class="header-main-row">
          <div class="header-left">
            <span class="conn-dot ${Q()}"></span>
            <div>
              <div class="header-title">正在同步账号</div>
              <div class="header-sub">${l(L.error||"正在连接电脑端…")}</div>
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
        <div class="empty-state">${E?"电脑端还没有添加 Muse 账号":"正在连接电脑端 Muse Switcher…"}</div>
      </main>
      ${R()}
      ${D()}
    `;const s=Re(t);T=s.fp;const n=E?.quickPrompts??[],r=fe(t),c=!!de.get(t.id)?.threads?.some(i=>i.unread),h=s.isWorking?"Muse 正在回复…":L.error?L.error:r.label;return`
    <header class="app-header">
      ${j()}
      <div class="header-main-row">
        <button class="icon-btn hamburger-btn" id="btn-open-threads" title="旁聊与会话列表" aria-label="旁聊列表">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="16" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          ${c?'<span class="unread-dot"></span>':""}
        </button>
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(z(t.alias))}</div>
            <span class="sw-status-dot ${le(t)}"></span>
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${l(t.alias)}</span>
              <svg class="header-chevron ${S?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub" id="chat-header-sub">${l(h)}</div>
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
    ${K&&n.length?`<div class="quick-chips">
            ${n.map(i=>`<button class="chip" data-quick-prompt="${l(i.content)}">${l(i.label)}</button>`).join("")}
          </div>`:""}
    <div class="composer-bar">
      ${Pe()}
      <div class="composer-pill">
        ${n.length?`<button class="composer-inline-btn ${K?"active":""}" id="btn-toggle-prompts" title="快捷指令" aria-label="快捷指令">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>
              </button>`:""}
        <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${l(t.alias)} 发消息…"></textarea>
        <button id="btn-send-chat" class="send-btn" ${N?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${R()}
    ${et()}
    ${D()}
  `}function nt(e){const t=`<script>
document.addEventListener("click", function(ev) {
  var t = ev.target && ev.target.closest ? ev.target.closest('[data-muse-act-id], a, button, [role="button"], [role="tab"], [role="switch"], input[type="checkbox"]') : null;
  if (!t) return;
  var actId = t.getAttribute("data-muse-act-id") || "";
  var label = ((t.innerText || t.getAttribute("aria-label") || t.getAttribute("title") || "") + "").replace(/\\s+/g, " ").trim().slice(0, 80);
  if (actId || label) {
    ev.preventDefault();
    ev.stopPropagation();
    window.parent.postMessage({ type: "__muse_phone_space_act__", actId: actId, label: label }, "*");
  }
}, true);
<\/script>`,s=`<style>
  *, *::before, *::after { box-sizing: border-box !important; }
  html, body {
    margin: 0 !important;
    padding: 12px 14px 36px !important;
    width: 100% !important;
    max-width: 100vw !important;
    height: auto !important;
    min-height: 100% !important;
    overflow-x: hidden !important;
    overflow-y: auto !important;
    -webkit-overflow-scrolling: touch !important;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
  }
  .sr-only, .visually-hidden, [hidden] { display: none !important; }
  img, video, svg, canvas, table, pre { max-width: 100% !important; height: auto; }
  table { display: block; overflow-x: auto; -webkit-overflow-scrolling: touch; }
  pre { overflow-x: auto; white-space: pre-wrap; word-break: break-word; }
  @media (max-width: 600px) {
    [style*="min-width"] { min-width: 0 !important; }
    [style*="grid-template-columns"] { grid-template-columns: minmax(0, 1fr) !important; }
  }
  a, button, [role="button"], [role="tab"], [data-muse-act-id] {
    cursor: pointer !important;
    -webkit-tap-highlight-color: rgba(0, 100, 224, 0.14);
  }
</style>`;if(e.spaceIsFullDoc&&e.spaceHtml){let w=e.spaceHtml.replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"");const x='<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />';return/<head[^>]*>/i.test(w)?w=w.replace(/<head([^>]*)>/i,`<head$1>${x}${s}`):w=`${x}${s}${w}`,/<\/body>/i.test(w)?w=w.replace(/<\/body>/i,`${t}</body>`):w+=t,w}const n=(e.spaceCss||"").replace(/<\/style/gi,"<\\/style"),r=(e.spaceHtml||"").replace(/<script\b[\s\S]*?<\/script>/gi,"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,""),o=(e.spaceLinks??[]).filter(w=>/^https?:\/\//i.test(w)).slice(0,16).map(w=>`<link rel="stylesheet" href="${l(w)}" />`).join(`
`),c=/^https?:\/\//i.test(e.spaceBaseUrl||"")?e.spaceBaseUrl:/^https?:\/\//i.test(e.url||"")?e.url:"https://muse.ai/",h=e.spaceHtmlClass?` class="${l(e.spaceHtmlClass)}"`:"",i=e.spaceHtmlTheme?` data-theme="${l(e.spaceHtmlTheme)}"`:"",d=e.spaceHtmlStyle?` style="${l(e.spaceHtmlStyle)}"`:"",b=!e.spaceBg||e.spaceBg==="rgba(0, 0, 0, 0)"||e.spaceBg==="transparent"?"":`background:${e.spaceBg};`,g=e.spaceColor?`color:${e.spaceColor};`:"";return`<!doctype html>
<html${h}${i}${d}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />
<base href="${l(c)}" target="_blank" />
${o}
<style>${n}</style>
${s}
<style>
  html, body { ${b} ${g} }
  body > div, body > main, body > section {
    max-width: 100% !important;
    height: auto !important;
    min-height: 0 !important;
    position: static !important;
    transform: none !important;
  }
</style>
</head>
<body>
${r}
${t}
</body>
</html>`}function at(){const e=a?E?.accounts.find(c=>c.id===a):null;if(X!==!1&&a){const c=ue.get(a),h=!!c?.snapshotDataUrl;return`
      <header class="app-header">
        ${j()}
        <div class="header-main-row">
          <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
            <div class="sw-av-wrap">
              <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(z(e?.alias||"M"))}</div>
              ${e?`<span class="sw-status-dot ${le(e)}"></span>`:""}
            </div>
            <div style="min-width:0;text-align:left">
              <div class="header-title-row">
                <span class="header-title">空间 · ${l(e?.alias||"Muse")}</span>
                <svg class="header-chevron ${S?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
              </div>
              <div class="header-sub">Muse 手机网页同步 · 点按与滑动直控</div>
            </div>
          </button>
          <div class="header-actions">
            <button class="icon-btn" id="btn-mirror-back" title="返回上一页" aria-label="返回">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <button class="icon-btn" id="btn-mirror-refresh" title="刷新画面" aria-label="刷新画面">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
          </div>
        </div>
      </header>
      <div class="space-full-wrap" style="background:#f5f7fa;touch-action:none">
        ${h?`<div id="mobile-mirror-stage" style="position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none">
                <img id="mobile-mirror-img" src="${c.snapshotDataUrl}" alt="Muse 空间" draggable="false" style="max-width:100%;max-height:100%;width:auto;height:100%;object-fit:contain;display:block;pointer-events:none;background:#fff" />
              </div>`:`<div class="empty-state" style="padding:36px 20px">
                <div style="font-size:14px;font-weight:600;margin-bottom:6px">正在加载 ${l(e?.alias||"Muse")} 手机空间…</div>
                <div style="font-size:12px;color:var(--text-muted)">首次打开会同步该账号的 Muse 手机网页，约需 2–3 秒</div>
              </div>`}
        <div id="mobile-mirror-busy" class="space-mirror-busy" style="display:${ne?"flex":"none"}">
          <span class="space-mirror-busy-pill">同步中…</span>
        </div>
      </div>
      ${R()}
      ${D()}
    `}if($&&$.accountId===a){const c=$,h=c.tabs??[],i=c.items??[],d=c.actions??[],p=c.messages??[],b=(c.spaceHtml||"").trim(),g=/<(?:img|svg|table|canvas|h1|h2|h3|article|section|button)/i.test(b),w=typeof c.visibleTextLen=="number"?c.visibleTextLen:b.replace(/<[^>]+>/g,"").trim().length,x=b.length>=40&&(w>=10||g||!!c.spaceIsFullDoc),W=!!c.snapshotDataUrl,k=c.diag?`来源: ${c.diag.source||"main"} · 子帧: ${c.diag.childFrames??0}/${c.diag.iframeCount??0}`:"";return`
      <header class="app-header">
        ${j()}
        <div class="header-main-row">
          <div class="header-left">
            <button class="icon-btn" id="btn-back-spaces-list" aria-label="返回空间列表">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <div style="min-width:0">
              <div class="header-title">${l(c.title)}</div>
              <div class="header-sub">${l(e?.alias||"Muse")} · 空间</div>
            </div>
          </div>
          <div class="header-actions">
            ${c.hasComposer||p.length>0?'<button class="btn sm primary" id="btn-space-open-chat">💬 对话</button>':""}
            <button class="icon-btn" id="btn-refresh-space-detail" title="刷新空间" aria-label="刷新空间">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
          </div>
        </div>
      </header>
      ${x?`<div class="space-full-wrap">
              <iframe id="space-live-iframe" class="space-full-iframe" sandbox="allow-scripts"></iframe>
              ${F||H?'<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>':""}
            </div>`:W?`<div class="space-full-wrap" style="overflow-y:auto;-webkit-overflow-scrolling:touch">
                <div class="space-snap-stage" id="space-mirror-stage" style="width:100%">
                  <img class="space-mirror-img" id="space-mirror-img" src="${c.snapshotDataUrl}" alt="${l(c.title)}" draggable="false" />
                </div>
                ${F||H?'<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>':""}
              </div>`:`<main class="main-scroll">
                ${h.length>0?`<div class="sub-tabs">
                        ${h.map(y=>`<button class="sub-tab ${y.active?"active":""}" data-open-space-href="${l(y.href||"")}" data-open-space-label="${l(y.label)}">${l(y.label)}</button>`).join("")}
                      </div>`:""}
                ${d.length>0?`<div class="action-pills">
                        ${d.slice(0,6).map(y=>`<button class="chip" data-space-action="${l(y.label)}">${l(y.label)}</button>`).join("")}
                      </div>`:""}
                ${i.length>0?`<div class="spaces-list" style="margin-bottom:12px">
                        ${i.map(y=>`
                          <button class="space-card" data-open-space-href="${l(y.href||"")}" data-open-space-label="${l(y.title)}">
                            <div class="space-card-meta">
                              <div class="space-card-title">${l(y.title)}</div>
                              ${y.subtitle?`<div class="space-card-sub">${l(y.subtitle)}</div>`:""}
                            </div>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>
                          </button>
                        `).join("")}
                      </div>`:""}
                <div class="card">
                  <h2>${l(c.title)}</h2>
                  <p style="margin-bottom:10px">空间内容正在电脑端加载，点击下方重新同步，或先在电脑端打开该空间。</p>
                  ${k?`<p style="font-size:11px;color:var(--text-muted);margin-bottom:10px">${l(k)}</p>`:""}
                  <div style="display:flex;gap:8px">
                    <button class="btn primary sm" id="btn-refresh-space-empty" style="flex:1">↻ 重新同步</button>
                    <button class="btn sm" id="btn-spaces-focus-desktop" style="flex:1">🖥️ 电脑端显示</button>
                  </div>
                </div>
              </main>`}
      ${R()}
      ${D()}
    `}const t=a?me.get(a):null,s=a?de.get(a)?.spaces??[]:[],n=t?.items&&t.items.length>0?t.items.filter(c=>!c.isToggle&&c.title&&c.title.length>=2).slice(0,24).map((c,h)=>({id:c.href||`sp_item_${h}`,title:c.title,preview:c.subtitle||"",href:c.href||""})):[],r=(t?.spaces&&t.spaces.length>0?t.spaces:s.length>0?s:n)??[],o=t?.newSpaceLabel||"";return`
    <header class="app-header">
      ${j()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(z(e?.alias||"M"))}</div>
            ${e?`<span class="sw-status-dot ${le(e)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">空间 · ${l(e?.alias||"Muse")}</span>
              <svg class="header-chevron ${S?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub">${r.length>0?`共 ${r.length} 个空间 · 点击同步网页`:"同步当前账号的 Muse 空间"}</div>
          </div>
        </button>
        <div class="header-actions">
          ${o?`<button class="btn sm" id="btn-new-space" data-new-space-label="${l(o)}">+ 新建</button>`:""}
          <button class="icon-btn" id="btn-refresh-spaces" title="刷新空间列表" aria-label="刷新空间">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      ${H&&r.length===0?`<div class="skeleton-wrap">
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
            </div>`:r.length>0?`<div class="spaces-list">
                ${r.map(c=>`
                  <button class="space-card" data-open-space-href="${l(c.href||"")}" data-open-space-label="${l(c.title)}">
                    <div class="thread-ico">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/></svg>
                      ${c.unread?'<span class="unread-dot" style="top:-2px;right:-2px"></span>':""}
                    </div>
                    <div class="space-card-meta">
                      <div class="space-card-title">${l(c.title)}</div>
                      ${c.preview?`<div class="space-card-sub">${l(c.preview)}</div>`:""}
                    </div>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                  </button>
                `).join("")}
              </div>`:`<div class="card">
                <h2>${l(e?.alias||"当前账号")} · 空间</h2>
                <p>暂未扫描到左侧空间列表，你可以重新同步，或直接查看电脑端当前打开的网页实景。</p>
                <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
                  <button class="btn primary sm" id="btn-spaces-reload" style="flex:1">↻ 重新同步列表</button>
                  <button class="btn sm" id="btn-spaces-live-current" style="flex:1">🖥️ 看当前网页实景</button>
                </div>
                <div style="margin-top:8px">
                  <button class="btn sm" id="btn-spaces-focus-desktop" style="width:100%">在电脑端切到该账号前台</button>
                </div>
              </div>`}
    </main>
    ${R()}
    ${D()}
  `}function it(){const e=E?.groups??[];return`
    <header class="app-header">
      ${j()}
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
      ${e.length===0?'<div class="empty-state">电脑端还没有创建群聊，可在电脑端「群聊室」新建</div>':`<div class="section-list">
              ${e.map(t=>`
                  <article class="group-card" data-open-group="${l(t.id)}">
                    <div class="acc-top">
                      <div class="avatar" style="background:linear-gradient(135deg,#6366f1,#8b5cf6)">群</div>
                      <div class="acc-meta">
                        <div class="acc-name-row">
                          <span class="acc-name">${l(t.name)}</span>
                          <span class="badge">${t.members.length} 成员</span>
                        </div>
                        <div class="acc-email">${l(t.lastPreview||`${t.messageCount} 条消息`)}</div>
                      </div>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                    </div>
                  </article>
                `).join("")}
            </div>`}
    </main>
    ${R()}
    ${D()}
  `}function rt(e){const t=re.get(e)||E?.groups.find(r=>r.id===e),s=De(t);oe=s.fp;const n=t?.members??[];return`
    <header class="app-header">
      ${j()}
      <div class="header-main-row">
        <div class="header-left">
          <button class="icon-btn" id="btn-back-groups" aria-label="返回群聊列表">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <div style="min-width:0">
            <div class="header-title">${l(t?.name||"群聊")}</div>
            <div class="header-sub">${n.length} 位成员 · ${l(t?.workflowMode||"parallel")}</div>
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
      ${n.map(r=>`<button class="chip" data-mention="@${l(r.name)} ">@${l(r.name)}</button>`).join("")}
    </div>
    <div class="composer-bar">
      ${Pe()}
      <div class="composer-pill">
        <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
        <button id="btn-send-group" class="send-btn" ${N?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${R()}
    ${D()}
  `}function ot(){const e=a?E?.accounts.find(h=>h.id===a):null,t=e?.quotaDetail,s=e?fe(e):null,n=Be.get(`${a||""}:settings`),r=n?.tabs??[],o=n?.items??[],c=n?.actions??[];return`
    <header class="app-header">
      ${j()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(z(e?.alias||"M"))}</div>
            ${e?`<span class="sw-status-dot ${le(e)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${l(e?.alias||"Muse")} · 账号设置</span>
              <svg class="header-chevron ${S?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub">${l(e?.email||"单账号 Muse 网页设置与额度同步")}</div>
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
      ${e?`<div class="card">
              <h2>${l(e.alias)} · 额度与快捷控制</h2>
              ${e.email?`<div class="kv-row"><span>绑定邮箱</span><span>${l(e.email)}</span></div>`:""}
              <div class="kv-row"><span>${l(t?.planLabel||"基础额度")}</span><span>${l(t?.planValue||s?.label||"-")}</span></div>
              ${t?.planSubtext?`<div class="kv-row"><span>重置时间</span><span>${l(t.planSubtext)}</span></div>`:""}
              ${t?.extraLabel?`<div class="kv-row"><span>${l(t.extraLabel)}</span><span>${l(t.extraValue||`${t.extraUsedPercent??0}%`)}</span></div>`:""}
              <div class="settings-quick-grid">
                <button class="settings-quick-btn" id="btn-set-refresh-quota">⚡ 同步额度</button>
                <button class="settings-quick-btn" id="btn-set-reload-web">🔄 刷新网页</button>
                <button class="settings-quick-btn" id="btn-set-focus-desktop">🖥️ 电脑端显示</button>
                <button class="settings-quick-btn" id="btn-set-go-chat">💬 返回对话</button>
              </div>
            </div>`:""}
      <div class="card">
        <h2>${l(e?.alias||"当前账号")} · Muse 网页设置</h2>
        <p>${l(n?.url?n.url.replace(/^https?:\/\//,""):"正在从电脑端同步该账号的 Muse 网页设置…")}</p>
        ${r.length>0?`<div class="sub-tabs">
                ${r.map(h=>`<button class="sub-tab ${h.active?"active":""}" data-open-settings-href="${l(h.href||"")}" data-open-settings-label="${l(h.label)}">${l(h.label)}</button>`).join("")}
              </div>`:""}
        ${c.length>0?`<div class="action-pills">
                ${c.slice(0,6).map(h=>`<button class="chip" data-open-settings-label="${l(h.label)}">${l(h.label)}</button>`).join("")}
              </div>`:""}
        ${H&&!n?`<div class="skeleton-wrap">
                <div class="skel-bubble" style="width:100%;height:54px"></div>
                <div class="skel-bubble" style="width:100%;height:54px"></div>
              </div>`:o.length>0?`<div class="spaces-list">
                  ${o.slice(0,20).map(h=>`
                    <button class="space-card" data-open-settings-href="${l(h.href||"")}" data-open-settings-label="${l(h.title)}">
                      <div class="space-card-meta">
                        <div class="space-card-title">${l(h.title)}</div>
                        ${h.subtitle?`<div class="space-card-sub">${l(h.subtitle)}</div>`:""}
                      </div>
                      ${h.isToggle?`<span class="badge ${h.checked?"ok":""}">${h.checked?"已开启":"已关闭"}</span>`:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>'}
                    </button>
                  `).join("")}
                </div>`:n?.summaryText?`<div class="summary-pre">${l(n.summaryText)}</div>`:'<p style="margin-bottom:0">暂未读取到该账号的网页设置项，请点右上角 ↻ 重试或点上方「电脑端显示」直接查看。</p>'}
      </div>
    </main>
    ${R()}
    ${D()}
  `}function lt(){const e=u?.config;return`
    <header class="app-header">
      ${j()}
      <div class="header-main-row">
        <div class="header-left">
          <button class="icon-btn" id="btn-back-from-relay" aria-label="返回">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <div>
            <div class="header-title">Muse Relay 互联设置</div>
            <div class="header-sub">${L.hostOnline?"电脑端在线":L.error||"等待连接"}</div>
          </div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>手机互联连接状态</h2>
        <div class="kv-row"><span>连接方式</span><span>${e?.mode==="relay"?"公网端到端加密 Relay":"局域网 / Tailscale 直连"}</span></div>
        <div class="kv-row"><span>目标地址</span><span>${l(e?.mode==="relay"?e.relayUrl:e?.hostUrl||"-")}</span></div>
        <div class="kv-row"><span>电脑端主机</span><span>${l(E?.hostName||"-")} (${l(E?.platform||"-")})</span></div>
        <div class="kv-row"><span>桌面端版本</span><span>${E?.appVersion?`v${l(E.appVersion)}`:"-"}</span></div>
        <div class="kv-row"><span>往返延迟</span><span>${L.latencyMs!=null?`${L.latencyMs} ms`:"-"}</span></div>
        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button id="btn-copy-pair-url" class="btn" style="flex:1">复制配对链接</button>
          <button id="btn-reconnect" class="btn primary" style="flex:1">重新连接</button>
          <button id="btn-unpair" class="btn danger" style="flex:1">解除配对</button>
        </div>
      </div>
      <div class="card">
        <h2>关于 Muse Switcher</h2>
        <p style="margin-bottom:0">• <strong>iPhone Safari</strong>：点底部「分享」→「添加到主屏幕」，即可全屏秒开并记住配对。<br/>• <strong>开源项目</strong>：<a href="${Oe}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600">github.com/lucaisgrowing/muse-switcher</a></p>
      </div>
    </main>
    ${R()}
    ${D()}
  `}function ge(e){if(m!=="account_chat"||a!==e)return!1;const t=E?.accounts.find(h=>h.id===e),s=document.getElementById("chat-messages-scroll");if(!t||!s)return!1;const n=Re(t);if(n.fp===T)return!0;const r=s.scrollHeight-s.scrollTop-s.clientHeight<120;T=n.fp,s.innerHTML=n.html,We(),r&&(s.scrollTop=s.scrollHeight);const o=document.getElementById("chat-header-sub");if(o){const h=fe(t);o.textContent=n.isWorking?"Muse 正在回复…":`${h.label}${L.latencyMs!=null?` · ${L.latencyMs}ms`:""}`}const c=document.getElementById("approval-banner-slot");return c&&(c.innerHTML=n.needsApproval?`<div class="approval-banner">
          <span>⚠️ 该账号有待确认的工具授权</span>
          <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
        </div>`:"",document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Ne())),!0}function ct(e){if(m!=="group_chat"||I!==e)return!1;const t=document.getElementById("chat-messages-scroll");if(!t)return!1;const s=re.get(e)||E?.groups.find(o=>o.id===e),n=De(s);if(n.fp===oe)return!0;const r=t.scrollHeight-t.scrollTop-t.clientHeight<120;return oe=n.fp,t.innerHTML=n.html,r&&(t.scrollTop=t.scrollHeight),!0}function v(e=!1){const t=document.getElementById("app");if(!t)return;const s=document.activeElement,n=s?.id||"",r=s&&(n==="chat-input"||n==="group-input"||n==="pair-url-input")?s.value:null;if(u?m==="group_chat"&&I?t.innerHTML=rt(I):m==="groups"?t.innerHTML=it():m==="spaces"?(V(),t.innerHTML=at()):m==="account_settings"?(V(),t.innerHTML=ot()):m==="relay_settings"?t.innerHTML=lt():(V(),t.innerHTML=st(a)):t.innerHTML=tt(),r!==null&&n){const c=document.getElementById(n);c&&(c.value=r,c instanceof HTMLTextAreaElement&&P(c),c.focus())}const o=document.getElementById("chat-messages-scroll");o&&e&&(o.scrollTop=o.scrollHeight),pt()}async function q(e=!0){if(u)try{const t=a,s=await u.rpc("relay.snapshot"),n=JSON.stringify({a:s.accounts.map(o=>[o.id,o.alias,o.authState,o.botState,o.quotaPercent,o.quotaText]),g:s.groups.map(o=>[o.id,o.messageCount])});E=s,V();const r=!t&&!!a;r||!S&&n!==Y&&m!=="account_chat"?(Y=n,v(r)):n!==Y&&(Y=n,a&&!ge(a)&&!S&&v(!1)),m==="account_chat"&&a&&(!_.has(a)||a!==t)&&C(a,!0)}catch(t){e||f(t instanceof Error?t.message:"刷新失败")}}async function C(e,t=!0){if(u)try{const s=_.has(e),n=await u.rpc("relay.getChat",{accountId:e});if(_.set(e,n),m==="account_chat"&&a===e){if(!ge(e))v(!s);else if(!s){const r=document.getElementById("chat-messages-scroll");r&&(r.scrollTop=r.scrollHeight)}}}catch(s){t||f(s instanceof Error?s.message:"读取对话失败")}}async function he(e,t=!0){if(u)try{const s=re.has(e),n=await u.rpc("relay.getGroup",{groupId:e});re.set(e,n),m==="group_chat"&&I===e&&(ct(e)||v(!s))}catch(s){t||f(s instanceof Error?s.message:"读取群聊失败")}}function dt(){we&&window.clearInterval(we);let e=0;we=window.setInterval(()=>{!u||document.hidden||(e+=1,m==="account_chat"&&a?(C(a,!0),e%4===0&&q(!0)):m==="spaces"&&a&&X!==!1&&!ne&&!se?e%2===0&&U(a,"refresh",void 0,!0):m==="group_chat"&&I?he(I,!0):q(!0))},2400)}async function Ee(e){Ue(e),u?.destroy(),u=new Je(e,t=>{L=t;const s=document.getElementById("brand-status-text"),n=document.getElementById("btn-open-relay-settings");if(s&&n){const r=t.hostOnline?`${e.mode==="relay"?"E2EE":"LAN"}${t.latencyMs!=null?` · ${t.latencyMs}ms`:""}`:t.error?"重连中":"连接中";s.textContent=r;const o=n.querySelector(".conn-dot");o&&(o.className=`conn-dot ${Q()}`)}else{const r=document.querySelector(".conn-dot");r&&(r.className=`conn-dot ${Q()}`)}}),v(!1),await u.connect(),e.mode==="relay"?window.setTimeout(()=>void q(!0),450):await q(!1),dt()}function ye(e){if(a=e,Qe(e),S=!1,M=!1,K=!1,$=null,m==="spaces"){v(!1),X!==!1?U(e,"openSpaces"):ce(e,!1);return}if(m==="account_settings"){v(!1),ie(e,"settings",!1,{targetBucket:"settings"});return}m="account_chat",T="",v(!0),C(e,!1)}async function U(e,t,s,n=!1){if(!u||n&&(ne||se))return;ee&&(window.clearTimeout(ee),ee=null);const r=++J,o=c=>{ne=c;const h=document.getElementById("mobile-mirror-busy");h&&(h.style.display=c?"flex":"none")};se=!0,n||o(!0);try{const c=ue.get(e),h=t==="openSpaces"||t==="reload"?18e3:11e3,i=await u.rpc("relay.mobileMirror",{accountId:e,action:t,rx:s?.rx,ry:s?.ry,deltaY:s?.deltaY,lastHash:t==="refresh"?c?.frameHash:void 0},h);if(X=!0,n&&r<J)return;if(i.unchanged&&c){ue.set(e,{...c,title:i.title||c.title,url:i.url||c.url});return}const d=!!c?.snapshotDataUrl,p=i.snapshotDataUrl?i:{...i,snapshotDataUrl:c?.snapshotDataUrl,frameHash:i.frameHash||c?.frameHash};if(ue.set(e,p),!n&&r===J&&o(!1),m==="spaces"&&a===e){const b=document.getElementById("mobile-mirror-img");b&&d&&p.snapshotDataUrl?b.src=p.snapshotDataUrl:v(!1)}(t==="tap"||t==="openSpaces"||t==="back")&&(ee=window.setTimeout(()=>{ee=null,m==="spaces"&&a===e&&!ne&&!se&&U(e,"refresh",void 0,!0)},950))}catch(c){const h=c instanceof Error?c.message:String(c);/未知 Relay 指令|unknown/i.test(h)?(X=!1,m==="spaces"&&a===e&&(r===J&&o(!1),v(!1),ce(e,!1))):!n&&r===J&&f(h||"空间同步超时，请重试")}finally{r===J&&(se=!1,n||o(!1))}}async function Te(e,t=!0){if(u){$e=!0,M&&v(!1);try{const s=await u.rpc("relay.listThreads",{accountId:e},18e3);de.set(e,s),Array.isArray(s.spaces)&&s.spaces.length>0&&me.set(e,{accountId:e,title:"空间",url:s.url,spaces:s.spaces,navTabs:s.navTabs,newSpaceLabel:s.newSpaceLabel})}catch(s){t||f(s instanceof Error?s.message:"同步旁聊列表失败")}finally{$e=!1,(M||m==="account_chat")&&v(!1)}}}async function ce(e,t=!0){if(u){H=!0,m==="spaces"&&v(!1);try{const s=await u.rpc("relay.listSpaces",{accountId:e},2e4);me.set(e,s)}catch(s){t||f(s instanceof Error?s.message:"同步空间列表失败")}finally{H=!1,m==="spaces"&&v(!1)}}}async function te(e,t){if(!u||!a)return;const s=a;H=!0,ae="native",f(t?`正在打开「${t}」…`:"正在同步当前空间…",1600),$&&v(!1);try{const n=await u.rpc("relay.openSpace",{accountId:s,href:e||void 0,label:t||void 0,wantSnapshot:!1},3e4);$=n,n.messages&&n.messages.length>0&&_.set(s,{accountId:s,title:n.title,url:n.url,isGenerating:!!n.isGenerating,hasPendingApproval:!1,messages:n.messages})}catch(n){f(n instanceof Error?n.message:"打开空间失败")}finally{H=!1,v(!1)}}async function G(e,t){if(!u||!a||!$||F)return;const s=a,n=$.title,r=$.cropRect||void 0;F=!0,v(!1);try{const o=await u.rpc("relay.interactSpace",{accountId:s,action:e,title:n,cropRect:r,rx:t?.rx,ry:t?.ry,deltaY:t?.deltaY,actId:t?.actId,label:t?.label,wantSnapshot:t?.wantSnapshot??(ae==="snapshot"||e==="snapshot")},26e3);$=o,o.messages&&o.messages.length>0&&_.set(s,{accountId:s,title:o.title,url:o.url,isGenerating:!!o.isGenerating,hasPendingApproval:!1,messages:o.messages})}catch(o){f(o instanceof Error?o.message:"同步网页操作失败")}finally{F=!1,v(!1)}}async function ke(e,t){if(!u||!a)return;const s=a;M=!1,m="account_chat",f(`正在切换到「${t||"会话"}」…`,1400),v(!1);try{const n=await u.rpc("relay.selectThread",{accountId:s,href:e||void 0,label:t||void 0},22e3);_.set(s,n),T="",a===s&&m==="account_chat"&&v(!0)}catch(n){f(n instanceof Error?n.message:"切换旁聊失败")}}async function ie(e,t,s=!0,n){if(u){H=!0,(m==="spaces"||m==="account_settings")&&v(!1);try{const r=await u.rpc("relay.navigateSection",{accountId:e,section:t,url:n?.url,clickLabel:n?.clickLabel},22e3),o=n?.targetBucket??(t==="settings"||m==="account_settings"?"settings":"spaces");Be.set(`${e}:${o}`,r)}catch(r){s||f(r instanceof Error?r.message:"读取页面失败")}finally{H=!1,v(!1)}}}function A(e){if(S=!1,M=!1,K=!1,e==="groups"){m="groups",I=null,v(!1),q(!0);return}if(e==="spaces"){V(),$=null,m="spaces",v(!1),a&&(X!==!1?U(a,"openSpaces"):ce(a,!1));return}if(e==="account_settings"){V(),m="account_settings",v(!1),a&&ie(a,"settings",!1,{targetBucket:"settings"});return}if(e==="relay_settings"){m="relay_settings",v(!1);return}if(V(),m="account_chat",T="",v(!0),a){const t=a;u?.rpc("relay.navigateSection",{accountId:t,section:"chat"}).catch(()=>{}),C(t,!0)}}async function Ne(){if(!(!a||!u))try{await u.rpc("relay.approvePending",{accountId:a}),f("已发送允许指令"),window.setTimeout(()=>a&&void C(a,!0),900)}catch(e){f(e instanceof Error?e.message:"授权操作失败")}}async function ut(){if(!a||!u)return;const e=a,t=document.getElementById("btn-load-earlier");t&&(t.disabled=!0,t.textContent="正在加载更早历史…");try{const s=await u.rpc("relay.loadEarlierChat",{accountId:e},2e4);_.set(e,s),m==="account_chat"&&a===e&&(T="",ge(e))}catch(s){f(s instanceof Error?s.message:"加载更早历史失败"),t&&(t.disabled=!1,t.textContent="↑ 加载更早历史")}}function We(){document.getElementById("btn-load-earlier")?.addEventListener("click",()=>void ut()),document.getElementById("btn-sync-history-empty")?.addEventListener("click",()=>{a&&(f("正在同步当前账号历史记录…",1600),T="",C(a,!1))})}function pt(){We(),document.getElementById("btn-pair-submit")?.addEventListener("click",()=>{const i=document.getElementById("pair-url-input")?.value||"",d=_e(i,window.location.origin);if(!d){/^wss?:\/\//i.test(i.trim())||i.includes(".workers.dev")?f("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴",4e3):f("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接",3200);return}He(d),Ee(d),f("配对成功，正在连接电脑端…")}),document.querySelectorAll("[data-open-switcher]").forEach(i=>{i.addEventListener("click",()=>{M=!1,S=!S,v(!1)})}),document.getElementById("btn-open-threads")?.addEventListener("click",()=>{S=!1,M=!M,v(!1),M&&a&&Te(a,!1)}),document.getElementById("threads-backdrop")?.addEventListener("click",()=>{M=!1,v(!1)}),document.getElementById("btn-close-threads")?.addEventListener("click",()=>{M=!1,v(!1)}),document.getElementById("btn-drawer-refresh-threads")?.addEventListener("click",()=>{a&&Te(a,!1)}),document.getElementById("btn-open-relay-settings")?.addEventListener("click",()=>{A("relay_settings")}),document.getElementById("btn-back-from-relay")?.addEventListener("click",()=>{A("account_chat")}),document.getElementById("btn-drawer-new-chat")?.addEventListener("click",async i=>{if(!a||!u)return;const d=i.currentTarget?.dataset.newSideLabel||"";M=!1;try{d?(await ke("",d),f("已发起新旁聊")):(await u.rpc("relay.newChat",{accountId:a}),_.delete(a),pe.delete(a),T="",f("已开启新对话"),v(!0),window.setTimeout(()=>a&&void C(a,!0),1200))}catch(p){f(p instanceof Error?p.message:"开启新对话失败")}}),document.querySelectorAll("[data-select-thread-idx]").forEach(i=>{i.addEventListener("click",()=>{ke(i.dataset.threadHref||"",i.dataset.threadLabel||"")})}),document.querySelectorAll("[data-open-muse-nav-label]").forEach(i=>{i.addEventListener("click",async()=>{if(!a)return;const d=i.dataset.openMuseNavHref||"",p=i.dataset.openMuseNavLabel||"";M=!1,/spaces|空间/i.test(d+" "+p)?A("spaces"):/settings|设置/i.test(d+" "+p)?A("account_settings"):(m="spaces",v(!1),await ie(a,"openItem",!1,{url:d,clickLabel:p,targetBucket:"spaces"}))})}),document.getElementById("btn-drawer-go-main")?.addEventListener("click",()=>{ke("https://muse.ai/","主对话")}),document.getElementById("btn-drawer-go-spaces")?.addEventListener("click",()=>A("spaces")),document.getElementById("btn-drawer-go-acc-settings")?.addEventListener("click",()=>A("account_settings")),document.querySelectorAll("[data-nav-tab]").forEach(i=>{i.addEventListener("click",()=>{const d=i.dataset.navTab;d&&A(d)})}),document.getElementById("btn-refresh-spaces")?.addEventListener("click",()=>{a&&ce(a,!1)}),document.getElementById("btn-spaces-reload")?.addEventListener("click",()=>{a&&ce(a,!1)}),document.getElementById("btn-spaces-live-current")?.addEventListener("click",()=>{te("","")}),document.getElementById("btn-new-space")?.addEventListener("click",i=>{const d=i.currentTarget?.dataset.newSpaceLabel||"新建空间";te("",d)}),document.getElementById("btn-back-spaces-list")?.addEventListener("click",()=>{$=null,v(!1)}),document.getElementById("btn-refresh-space-detail")?.addEventListener("click",()=>{$&&G("refresh")}),document.getElementById("btn-refresh-space-empty")?.addEventListener("click",()=>{$&&te($.url||"",$.title||"")}),document.getElementById("btn-toggle-space-view")?.addEventListener("click",()=>{$&&(ae==="snapshot"?(ae="native",v(!1)):(ae="snapshot",$.snapshotDataUrl?v(!1):G("snapshot",{wantSnapshot:!0})))}),document.getElementById("btn-mirror-back")?.addEventListener("click",()=>{a&&U(a,"back")}),document.getElementById("btn-mirror-refresh")?.addEventListener("click",()=>{a&&U(a,"reload")});const e=document.getElementById("mobile-mirror-stage");if(e){let i=0,d=0,p=!1,b=0;const g=(k,y)=>{const B=(document.getElementById("mobile-mirror-img")||e).getBoundingClientRect();return B.width<20||B.height<20?null:{rx:Math.max(0,Math.min(1,(k-B.left)/B.width)),ry:Math.max(0,Math.min(1,(y-B.top)/B.height)),rect:B}},w=(k,y)=>{const O=e.getBoundingClientRect(),B=document.createElement("span");B.className="space-tap-dot",B.style.left=`${k-O.left}px`,B.style.top=`${y-O.top}px`,e.appendChild(B),window.setTimeout(()=>B.remove(),420)};e.addEventListener("touchstart",k=>{k.touches.length===1&&(p=!0,i=k.touches[0].clientX,d=k.touches[0].clientY)},{passive:!0}),e.addEventListener("touchmove",k=>{p&&k.preventDefault()},{passive:!1}),e.addEventListener("touchend",k=>{if(!p||!a)return;p=!1,b=Date.now();const y=k.changedTouches[0];if(!y)return;const O=y.clientX-i,B=y.clientY-d,Z=g(y.clientX,y.clientY);if(Z)if(Math.abs(B)>=22&&Math.abs(B)>=Math.abs(O)){const Ge=Math.round(-B*1.7);U(a,"scroll",{rx:Z.rx,ry:Z.ry,deltaY:Ge})}else Math.hypot(O,B)<16&&(w(y.clientX,y.clientY),U(a,"tap",{rx:Z.rx,ry:Z.ry}))}),e.addEventListener("click",k=>{if(Date.now()-b<500||!a)return;const y=g(k.clientX,k.clientY);y&&(w(k.clientX,k.clientY),U(a,"tap",{rx:y.rx,ry:y.ry}))});let x=null,W=0;e.addEventListener("wheel",k=>{if(k.preventDefault(),!a)return;W+=k.deltaY;const y=g(k.clientX,k.clientY)||{rx:.5,ry:.5};x&&window.clearTimeout(x),x=window.setTimeout(()=>{const O=Math.round(W);W=0,a&&Math.abs(O)>=10&&U(a,"scroll",{rx:y.rx,ry:y.ry,deltaY:O})},120)},{passive:!1})}const t=document.getElementById("space-live-iframe");t&&$&&$.spaceHtml&&(t.srcdoc=nt($)),document.getElementById("btn-space-snap-refresh")?.addEventListener("click",()=>{G("snapshot",{wantSnapshot:!0})}),document.getElementById("btn-space-scroll-up")?.addEventListener("click",()=>{G("scroll",{deltaY:-440,wantSnapshot:!0})}),document.getElementById("btn-space-scroll-down")?.addEventListener("click",()=>{G("scroll",{deltaY:440,wantSnapshot:!0})}),document.getElementById("space-mirror-stage")?.addEventListener("click",i=>{if(F)return;const d=i.currentTarget,p=document.getElementById("space-mirror-img");if(!d||!p)return;const b=p.getBoundingClientRect();if(b.width<20||b.height<20)return;const g=Math.max(0,Math.min(1,(i.clientX-b.left)/b.width)),w=Math.max(0,Math.min(1,(i.clientY-b.top)/b.height)),x=document.createElement("span");x.className="space-tap-dot",x.style.left=`${g*100}%`,x.style.top=`${w*100}%`,d.appendChild(x),window.setTimeout(()=>x.remove(),480),G("tap",{rx:g,ry:w,wantSnapshot:!0})}),document.getElementById("btn-space-open-chat")?.addEventListener("click",()=>{m="account_chat",T="",v(!0),a&&C(a,!0)}),document.getElementById("btn-spaces-focus-desktop")?.addEventListener("click",async()=>{!a||!u||(await u.rpc("relay.navigateSection",{accountId:a,section:"focusDesktop"}),f("已在电脑端切到该账号前台"))}),document.querySelectorAll("[data-open-space-label]").forEach(i=>{i.addEventListener("click",()=>{te(i.dataset.openSpaceHref||"",i.dataset.openSpaceLabel||"")})}),document.querySelectorAll("[data-space-action]").forEach(i=>{i.addEventListener("click",()=>{te("",i.dataset.spaceAction||"")})}),document.getElementById("btn-set-refresh-quota")?.addEventListener("click",async()=>{f("正在同步全部账号额度…",1400);try{await u?.rpc("relay.refreshQuota",{})}catch{}Y="",await q(!1),v(!1)}),document.getElementById("btn-set-reload-web")?.addEventListener("click",async()=>{!a||!u||(f("正在刷新该账号的 Muse 网页…",1500),await u.rpc("relay.navigateSection",{accountId:a,section:"reload"}),f("网页已刷新"))}),document.getElementById("btn-set-open-muse-settings")?.addEventListener("click",()=>{a&&(f("正在同步该账号的 Muse 网页设置…",1500),ie(a,"settings",!1,{targetBucket:"settings"}))}),document.getElementById("btn-set-focus-desktop")?.addEventListener("click",async()=>{!a||!u||(await u.rpc("relay.navigateSection",{accountId:a,section:"focusDesktop"}),f("已在电脑端切到该账号前台"))}),document.getElementById("btn-set-go-chat")?.addEventListener("click",()=>A("account_chat")),document.querySelectorAll("[data-open-settings-label]").forEach(i=>{i.addEventListener("click",async()=>{if(!a)return;const d=i.dataset.openSettingsHref||"",p=i.dataset.openSettingsLabel||"";f(`正在同步「${p}」…`,1400),await ie(a,"openItem",!1,{url:d,clickLabel:p,targetBucket:"settings"})})}),document.getElementById("switcher-backdrop")?.addEventListener("click",()=>{S=!1,v(!1)}),document.getElementById("btn-close-sheet")?.addEventListener("click",()=>{S=!1,v(!1)}),document.querySelectorAll("[data-switch-account]").forEach(i=>{i.addEventListener("click",()=>{const d=i.dataset.switchAccount;d&&ye(d)})}),document.getElementById("btn-sw-refresh")?.addEventListener("click",async()=>{f("正在同步全部账号状态…",1200);try{await u?.rpc("relay.refreshQuota",{})}catch{}Y="",await q(!1),v(!1)}),document.getElementById("btn-sw-best")?.addEventListener("click",async()=>{if(u){S=!1;try{const i=await u.rpc("relay.switchBest",{handoff:!1});i?.accountId&&(f(`已切至最充裕号：${i.alias||""}`),ye(i.accountId))}catch(i){f(i instanceof Error?i.message:"切换失败")}}}),document.getElementById("btn-sw-acc-settings")?.addEventListener("click",()=>A("account_settings")),document.getElementById("btn-sw-relay-conn")?.addEventListener("click",()=>A("relay_settings")),document.getElementById("btn-refresh-snapshot")?.addEventListener("click",async()=>{f("正在同步电脑端状态…",1200),Y="",await q(!1),v(!1)}),document.querySelectorAll("[data-open-group]").forEach(i=>{i.addEventListener("click",()=>{const d=i.dataset.openGroup;d&&(I=d,m="group_chat",oe="",v(!0),he(d,!1))})}),document.getElementById("btn-back-groups")?.addEventListener("click",()=>{I=null,m="groups",v(!1),q(!0)}),document.getElementById("btn-refresh-chat")?.addEventListener("click",()=>{a&&(T="",C(a,!1))}),document.getElementById("btn-refresh-group")?.addEventListener("click",()=>{I&&(oe="",he(I,!1))}),document.getElementById("btn-new-chat")?.addEventListener("click",async()=>{if(!(!a||!u))try{await u.rpc("relay.newChat",{accountId:a}),_.delete(a),pe.delete(a),T="",f("已开启新对话"),v(!0),window.setTimeout(()=>a&&void C(a,!0),1200)}catch(i){f(i instanceof Error?i.message:"开启新对话失败")}}),document.getElementById("btn-handoff-chat")?.addEventListener("click",async()=>{if(!(!a||!u)){f("正在提取上下文并切换最充裕号…");try{const i=await u.rpc("relay.switchBest",{currentAccountId:a,handoff:!0});i?.accountId&&(f(`已续聊切换至 ${i.alias||"最充裕号"}`),ye(i.accountId))}catch(i){f(i instanceof Error?i.message:"跨号续聊失败")}}}),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Ne()),document.getElementById("btn-toggle-prompts")?.addEventListener("click",()=>{K=!K,v(!1)}),document.querySelectorAll("[data-quick-prompt]").forEach(i=>{i.addEventListener("click",()=>{const d=document.getElementById("chat-input");if(!d)return;d.value=i.dataset.quickPrompt||"",P(d),K=!1,v(!1);const p=document.getElementById("chat-input");p&&(p.value=i.dataset.quickPrompt||"",P(p),p.focus())})}),document.querySelectorAll("[data-mention]").forEach(i=>{i.addEventListener("click",()=>{const d=document.getElementById("group-input");if(!d)return;const p=i.dataset.mention||"";d.value=d.value?`${d.value.trimEnd()} ${p}`:p,P(d),d.focus()})});const s=document.getElementById("chat-input");s?.addEventListener("input",()=>P(s));const n=document.getElementById("group-input");n?.addEventListener("input",()=>P(n));const r=document.getElementById("app"),o=i=>{r?.classList.toggle("kb-open",i)};s?.addEventListener("focus",()=>o(!0)),s?.addEventListener("blur",()=>window.setTimeout(()=>o(!1),120)),n?.addEventListener("focus",()=>o(!0)),n?.addEventListener("blur",()=>window.setTimeout(()=>o(!1),120));const c=async()=>{const i=document.getElementById("chat-input");if(!i||!a||!u||N)return;const d=i.value.trim();if(!d)return;const p=a;N=!0,i.value="",P(i),pe.set(p,{text:d,atMs:Date.now()}),ge(p);const b=document.getElementById("btn-send-chat");b&&(b.disabled=!0);try{await u.rpc("relay.sendChat",{accountId:p,text:d},35e3),window.setTimeout(()=>a===p&&void C(p,!0),900)}catch(g){f(g instanceof Error?g.message:"发送失败")}finally{N=!1;const g=document.getElementById("btn-send-chat");g&&(g.disabled=!1)}};document.getElementById("btn-send-chat")?.addEventListener("click",()=>void c()),s?.addEventListener("keydown",i=>{i.key==="Enter"&&!i.shiftKey&&!i.isComposing&&(i.preventDefault(),c())});const h=async()=>{const i=document.getElementById("group-input");if(!i||!I||!u||N)return;const d=i.value.trim();if(!d)return;const p=I;N=!0,i.value="",P(i);const b=document.getElementById("btn-send-group");b&&(b.disabled=!0);try{await u.rpc("relay.sendGroup",{groupId:p,text:d},35e3),await he(p,!0)}catch(g){f(g instanceof Error?g.message:"群聊发送失败")}finally{N=!1;const g=document.getElementById("btn-send-group");g&&(g.disabled=!1)}};document.getElementById("btn-send-group")?.addEventListener("click",()=>void h()),n?.addEventListener("keydown",i=>{i.key==="Enter"&&!i.shiftKey&&!i.isComposing&&(i.preventDefault(),h())}),document.getElementById("btn-copy-pair-url")?.addEventListener("click",async()=>{if(!u)return;const i=Fe(u.config);try{await navigator.clipboard.writeText(i),f("已复制完整配对链接，可在 Safari 直接打开")}catch{f("请直接复制浏览器地址栏链接即可",2800)}}),document.getElementById("btn-reconnect")?.addEventListener("click",()=>{u&&(Ee(u.config),f("正在重新连接…"))}),document.getElementById("btn-unpair")?.addEventListener("click",()=>{u?.destroy(),u=null,E=null,_.clear(),de.clear(),me.clear(),$=null,Be.clear(),re.clear(),a=null,I=null,S=!1,M=!1,Ve(),f("已解除配对"),v(!1)})}window.addEventListener("message",e=>{const t=e.data;!t||t.type!=="__muse_phone_space_act__"||m!=="spaces"||!$||F||G("clickAct",{actId:typeof t.actId=="string"?t.actId:"",label:typeof t.label=="string"?t.label:"",wantSnapshot:!1})});"serviceWorker"in navigator&&window.location.protocol!=="file:"&&window.addEventListener("load",()=>{navigator.serviceWorker.register("./sw.js").catch(()=>{})});const ht=ze(),Ce=ht||Ke();Ce?Ee(Ce):v(!1);
