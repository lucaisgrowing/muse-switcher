(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))a(i);new MutationObserver(i=>{for(const o of i)if(o.type==="childList")for(const n of o.addedNodes)n.tagName==="LINK"&&n.rel==="modulepreload"&&a(n)}).observe(document,{childList:!0,subtree:!0});function s(i){const o={};return i.integrity&&(o.integrity=i.integrity),i.referrerPolicy&&(o.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?o.credentials="include":i.crossOrigin==="anonymous"?o.credentials="omit":o.credentials="same-origin",o}function a(i){if(i.ep)return;i.ep=!0;const o=s(i);fetch(i.href,o)}})();const de="muse_mobile_relay_conn_v1";function _e(t){const e=t.length%4===0?"":"=".repeat(4-t.length%4),s=(t+e).replace(/-/g,"+").replace(/_/g,"/"),a=atob(s),i=new Uint8Array(a.length);for(let o=0;o<a.length;o++)i[o]=a.charCodeAt(o);return i}function fe(t){let e="";for(let s=0;s<t.length;s++)e+=String.fromCharCode(t[s]);return btoa(e)}function ge(t){const e=atob(t),s=new Uint8Array(e.length);for(let a=0;a<e.length;a++)s[a]=e.charCodeAt(a);return s}function ye(t,e){const s=(t||"").trim();if(!s)return null;let a="",i=e||"";if(s.includes("#")){const y=s.indexOf("#"),m=s.slice(0,y);if(a=s.slice(y+1),/^https?:\/\//i.test(m))try{i=new URL(m).origin}catch{}}else if(s.includes("?")){const y=s.indexOf("?"),m=s.slice(0,y);if(a=s.slice(y+1),/^https?:\/\//i.test(m))try{i=new URL(m).origin}catch{}}else if(s.includes("="))a=s;else return null;const o=new URLSearchParams(a),n=(o.get("relay")||"").trim(),l=(o.get("room")||"").trim(),u=(o.get("key")||"").trim();if(n&&l&&u)return{mode:"relay",relayUrl:n.replace(/\/+$/,""),roomId:l,e2eeKey:u};const f=(o.get("pair")||o.get("token")||"").trim(),g=(o.get("host")||i||"").trim().replace(/\/+$/,"");return f&&g&&/^https?:\/\//i.test(g)?{mode:"lan",hostUrl:g,token:f}:null}function Ue(){try{const t=localStorage.getItem(de);if(!t)return null;const e=JSON.parse(t);if(e&&e.mode==="lan"&&e.hostUrl&&e.token||e&&e.mode==="relay"&&e.relayUrl&&e.roomId&&e.e2eeKey)return e}catch{}return null}function ke(t){return t.mode==="relay"?`#relay=${encodeURIComponent(t.relayUrl)}&room=${encodeURIComponent(t.roomId)}&key=${encodeURIComponent(t.e2eeKey)}`:typeof window<"u"&&window.location.origin===t.hostUrl?`#pair=${encodeURIComponent(t.token)}`:`#host=${encodeURIComponent(t.hostUrl)}&pair=${encodeURIComponent(t.token)}`}function Oe(t){return`${typeof window<"u"?`${window.location.origin}${window.location.pathname}`:"https://lucaisgrowing.github.io/muse-switcher/mobile/"}${ke(t)}`}function $e(t){try{const e=ke(t);window.location.hash!==e&&window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}${e}`)}catch{}}function Ee(t){try{localStorage.setItem(de,JSON.stringify(t))}catch{}$e(t)}function je(){try{localStorage.removeItem(de)}catch{}try{window.history.replaceState(null,"",window.location.pathname+window.location.search)}catch{}}function qe(){const t=window.location.hash||"";if(!t||t.length<4)return null;const e=ye(window.location.href,window.location.origin);return e&&Ee(e),e}class He{constructor(e,s){this.ws=null,this.cryptoKey=null,this.pending=new Map,this.reconnectTimer=null,this.pingTimer=null,this.lastRxAt=0,this.onWakeBound=null,this.destroyed=!1,this.status={connected:!1,hostOnline:!1,latencyMs:null,error:null},this.cfg=e,this.onStatusChange=s}get config(){return this.cfg}emitStatus(e){this.status={...this.status,...e},this.onStatusChange(this.status)}async connect(){if(this.cfg.mode==="lan"){this.emitStatus({connected:!0,hostOnline:!0,error:null});return}if(!this.cryptoKey){const e=_e(this.cfg.e2eeKey);if(e.length!==32){this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效（需 32 字节）"});return}const s=e.buffer.slice(e.byteOffset,e.byteOffset+e.byteLength);this.cryptoKey=await crypto.subtle.importKey("raw",s,"AES-GCM",!1,["encrypt","decrypt"])}this.attachWakeListeners(),this.openWebSocket()}attachWakeListeners(){this.onWakeBound||typeof window>"u"||(this.onWakeBound=()=>{if(this.destroyed||this.cfg.mode!=="relay"||typeof document<"u"&&document.visibilityState==="hidden")return;const e=this.lastRxAt>0&&Date.now()-this.lastRxAt>2e4;if(!this.ws||this.ws.readyState!==WebSocket.OPEN||e)this.forceReconnect();else try{this.ws.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}},window.addEventListener("online",this.onWakeBound),window.addEventListener("focus",this.onWakeBound),typeof document<"u"&&document.addEventListener("visibilitychange",this.onWakeBound))}forceReconnect(){if(this.destroyed||this.cfg.mode!=="relay")return;this.reconnectTimer&&(window.clearTimeout(this.reconnectTimer),this.reconnectTimer=null),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null);const e=this.ws;if(this.ws=null,e){e.onclose=null,e.onerror=null,e.onmessage=null;try{e.close()}catch{}}this.openWebSocket()}openWebSocket(){if(this.destroyed||this.cfg.mode!=="relay"||this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const s=`${this.cfg.relayUrl.replace(/^http:\/\//i,"ws://").replace(/^https:\/\//i,"wss://")}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;try{const a=new WebSocket(s);this.ws=a,this.lastRxAt=Date.now(),a.onopen=()=>{this.ws===a&&(this.lastRxAt=Date.now(),this.emitStatus({connected:!0,error:null}),this.pingTimer&&window.clearInterval(this.pingTimer),this.pingTimer=window.setInterval(()=>{if(!(this.ws!==a||a.readyState!==WebSocket.OPEN)){if(Date.now()-this.lastRxAt>34e3){this.forceReconnect();return}try{a.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}}},15e3))},a.onmessage=i=>{this.ws===a&&(this.lastRxAt=Date.now(),this.handleWsMessage(String(i.data||"")))},a.onerror=()=>{this.ws===a&&this.emitStatus({error:"中继连接异常，正在重试…"})},a.onclose=()=>{this.ws===a&&(this.ws=null,this.emitStatus({connected:!1,hostOnline:!1}),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null),this.destroyed||(this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.reconnectTimer=window.setTimeout(()=>this.openWebSocket(),2200)))}}catch(a){this.emitStatus({connected:!1,hostOnline:!1,error:a instanceof Error?a.message:"无法建立 WebSocket 连接"})}}async handleWsMessage(e){let s;try{s=JSON.parse(e)}catch{return}if(s.type==="presence"||s.type==="pong"){this.emitStatus({connected:!0,hostOnline:!!s.hostOnline,error:s.hostOnline?null:"电脑端 Muse Switcher 暂未在线"});return}if(s.type==="error"){const a=typeof s.id=="string"?s.id:"",i=s.message==="host_offline"?"电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联":String(s.message||"中继返回错误");if(a&&this.pending.has(a)){const o=this.pending.get(a);window.clearTimeout(o.timer),this.pending.delete(a),o.reject(new Error(i))}else this.emitStatus({hostOnline:s.message!=="host_offline",error:i});return}if(s.type==="e2ee"&&typeof s.iv=="string"&&typeof s.ct=="string"&&this.cryptoKey)try{const a=ge(s.iv),i=ge(s.ct),o=a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength),n=i.buffer.slice(i.byteOffset,i.byteOffset+i.byteLength),l=await crypto.subtle.decrypt({name:"AES-GCM",iv:o},this.cryptoKey,n),u=new TextDecoder().decode(l),f=JSON.parse(u);if(f.id&&this.pending.has(f.id)){const g=this.pending.get(f.id);window.clearTimeout(g.timer),this.pending.delete(f.id),f.ok?g.resolve(f.data):g.reject(new Error(f.error||"桌面端执行失败"))}}catch{}}async rpc(e,s={},a=25e3){const i=performance.now();if(this.cfg.mode==="lan"){const g=new AbortController,y=window.setTimeout(()=>g.abort(),a);try{const m=await fetch(`${this.cfg.hostUrl}/api/rpc`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${this.cfg.token}`},body:JSON.stringify({method:e,params:s}),signal:g.signal});if(window.clearTimeout(y),m.status===401)throw new Error("配对令牌已失效，请在电脑端重新扫码配对");const $=await m.json(),b=Math.round(performance.now()-i);if(!$.ok)throw new Error($.error||`请求失败 (${m.status})`);return this.emitStatus({connected:!0,hostOnline:!0,latencyMs:b,error:null}),$.data}catch(m){window.clearTimeout(y);const $=m instanceof Error&&m.name==="AbortError"?"请求超时，请检查手机与电脑是否在同一网络":m instanceof Error?m.message:"连接电脑失败";throw this.emitStatus({connected:!1,hostOnline:!1,error:$}),new Error($)}}if(this.cryptoKey||await this.connect(),!this.ws||this.ws.readyState!==WebSocket.OPEN)throw this.openWebSocket(),new Error("正在连接公网加密中继，请稍候重试…");const o=`m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`,n=new TextEncoder().encode(JSON.stringify({id:o,method:e,params:s})),l=crypto.getRandomValues(new Uint8Array(12)),u=await crypto.subtle.encrypt({name:"AES-GCM",iv:l},this.cryptoKey,n),f={v:1,type:"e2ee",id:o,iv:fe(l),ct:fe(new Uint8Array(u))};return new Promise((g,y)=>{const m=window.setTimeout(()=>{this.pending.delete(o),y(new Error("远程响应超时，请确认电脑端在线"))},a);this.pending.set(o,{resolve:$=>{this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Math.round(performance.now()-i),error:null}),g($)},reject:y,timer:m}),this.ws.send(JSON.stringify(f))})}destroy(){this.destroyed=!0,this.onWakeBound&&typeof window<"u"&&(window.removeEventListener("online",this.onWakeBound),window.removeEventListener("focus",this.onWakeBound),typeof document<"u"&&document.removeEventListener("visibilitychange",this.onWakeBound),this.onWakeBound=null),this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.pingTimer&&window.clearInterval(this.pingTimer);for(const e of this.pending.values())window.clearTimeout(e.timer),e.reject(new Error("连接已关闭"));this.pending.clear();try{this.ws?.close()}catch{}this.ws=null}}const xe="muse_mobile_last_account_v1",Be="https://github.com/lucaisgrowing/muse-switcher",Re='<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.94c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>';let d=null,k={connected:!1,hostOnline:!1,latencyMs:null,error:null},w=null,h="account_chat",r=null,B=null,E=!1,x=!1,le=!1,A=!1,P=!1,M=new Map,z=new Map,ee=new Map,S=null,ue="mirror",j=!1,pe=new Map,Y=new Map,V=new Map,O=!1,Z=null,ae=null,ie=null,L="",J="",R="";function c(t){return String(t??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function he(t){let e=c(t);return e=e.replace(/```([\s\S]*?)```/g,(s,a)=>`<pre><code>${a.trim()}</code></pre>`),e=e.replace(/`([^`\n]+)`/g,"<code>$1</code>"),e=e.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>"),e=e.replace(/(https?:\/\/[^\s<>"')]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'),e}function v(t,e=2200){Z=t,me(),ae&&window.clearTimeout(ae),ae=window.setTimeout(()=>{Z=null,me()},e)}function me(){let t=document.getElementById("muse-mobile-toast");if(!Z){t?.remove();return}t||(t=document.createElement("div"),t.id="muse-mobile-toast",t.className="toast",document.body.appendChild(t)),t.textContent=Z}function D(t){return(t||"M").trim().slice(0,1).toUpperCase()}function Pe(t){try{localStorage.setItem(xe,t)}catch{}}function Ne(){try{return localStorage.getItem(xe)}catch{return null}}function ve(){return[...w?.accounts??[]].sort((e,s)=>+!!s.pinned-+!!e.pinned)}function N(){const t=ve();if(t.length===0){r=null;return}if(r&&t.some(s=>s.id===r))return;const e=Ne();if(e&&t.some(s=>s.id===e)){r=e;return}if(w?.activeAccountId&&t.some(s=>s.id===w.activeAccountId)){r=w.activeAccountId;return}r=t[0].id}function W(){return d?k.connected&&k.hostOnline?"ok":k.connected?"warn":"err":""}function te(t){return t.botState==="needs_auth"?"warn":t.botState==="working"?"working":t.authState==="authenticated"?"ok":t.authState==="logged_out"?"err":""}function se(t){const e=t.quotaDetail;if(e){const a=e.planUsedPercent??t.quotaPercent??0;return a>=99&&e.extraLabel?{pct:e.extraUsedPercent??0,label:`基础满 · 额外 ${e.extraUsedPercent??0}%`,isExtra:!0}:{pct:a,label:`${e.planLabel||"基础"} ${a}%`,isExtra:!1}}const s=t.quotaPercent??0;return{pct:s,label:t.quotaText||(t.quotaPercent!=null?`已用 ${s}%`:"在线"),isExtra:!1}}function U(t){t.style.height="auto",t.style.height=`${Math.min(118,Math.max(32,t.scrollHeight))}px`}function Se(t){const e=M.get(t.id),s=Y.get(t.id),a=[...e?.messages??[]];s&&Date.now()-s.atMs<45e3&&(a.some(g=>g.role==="user"&&g.content.trim()===s.text.trim())||a.push({role:"user",content:s.text}));const i=!!(e?.isGenerating||t.botState==="working"),o=!!(e?.hasPendingApproval||t.botState==="needs_auth"),n=`${t.id}|${i?1:0}|${o?1:0}|${a.length}|${a[a.length-1]?.content.slice(-80)||""}|${e?1:0}`;if(!e&&a.length===0)return{fp:n,isWorking:i,needsApproval:o,html:`
        <div class="skeleton-wrap">
          <div class="skel-bubble" style="width:68%;align-self:flex-start"></div>
          <div class="skel-bubble" style="width:52%;align-self:flex-end"></div>
          <div class="skel-bubble" style="width:76%;align-self:flex-start;height:66px"></div>
        </div>
      `};const l=a.length===0?`<div class="empty-state">
          <div>当前会话暂无消息，直接发一条消息开始吧</div>
          <button class="btn sm" id="btn-sync-history-empty" style="margin-top:12px">↻ 重新同步历史记录</button>
        </div>`:`<div class="history-top-bar">
            <button class="history-pill-btn" id="btn-load-earlier">↑ 加载更早历史</button>
          </div>`+a.map((f,g)=>{const m=(g>0?a[g-1].role:null)!==f.role,$=Array.isArray(f.images)&&f.images.length>0?`<div class="msg-imgs">${f.images.map(Ae=>`<img class="msg-img" src="${c(Ae)}" alt="" loading="lazy" />`).join("")}</div>`:"",b=f.content?he(f.content):"",Ce=m?f.role==="assistant"?`<div class="msg-sender">
                    <span class="msg-mini-av">${t.avatarUrl?`<img src="${c(t.avatarUrl)}" alt="" />`:c(D(t.alias))}</span>
                    <span>${c(t.alias)}</span>
                  </div>`:'<div class="msg-sender user-side"><span>我</span></div>':"";return`
            <div class="msg-row ${f.role}">
              ${Ce}
              <div class="bubble">${b}${$}</div>
            </div>
          `}).join("");return{fp:n,isWorking:i,needsApproval:o,html:l+(i?`<div class="msg-row assistant">
        <div class="bubble" style="display:inline-flex;align-items:center;gap:9px;color:var(--text-muted)">
          <span class="typing-dots"><i></i><i></i><i></i></span>
          <span style="font-size:13.5px">Muse 正在思考回复…</span>
        </div>
      </div>`:"")}}function Le(t){const e=t?.messages??[],s=e[e.length-1],a=`${t?.id||""}|${e.length}|${s?.status||""}|${s?.content.slice(-80)||""}`;if(e.length===0)return{fp:a,html:'<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>'};const i=e.map(o=>{const n=o.role==="user",l=o.status==="streaming"||o.status==="pending"?'<span class="badge working"><span class="pulse-dot"></span>回复中</span>':o.status==="error"||o.status==="needs_auth"?`<span class="badge err">${o.status==="needs_auth"?"待授权":"失败"}</span>`:"";return`
        <div class="msg-row ${n?"user":"assistant"}">
          ${n?"":`<div class="msg-sender">${c(o.senderName)} ${l}</div>`}
          <div class="bubble">${he(o.content||o.error||(o.status==="pending"?"等待响应…":""))}</div>
        </div>
      `}).join("");return{fp:a,html:i}}function _(){const t=d?k.hostOnline?`${d.config.mode==="relay"?"E2EE":"LAN"}${k.latencyMs!=null?` · ${k.latencyMs}ms`:""}`:k.error?"重连中":"连接中":"手机互联";return`
    <div class="brand-bar">
      <div class="brand-bar-left">
        <img class="brand-mini-ico" src="./icon-192.png" alt="" />
        <span class="brand-title">Muse Switcher</span>
      </div>
      <div class="brand-bar-right">
        ${d?`<button class="brand-status-pill ${h==="relay_settings"?"active":""}" id="btn-open-relay-settings" title="Relay 手机互联连接设置" aria-label="Relay 连接设置">
                <span class="conn-dot ${W()}"></span>
                <span id="brand-status-text">${c(t)}</span>
              </button>`:`<span class="brand-status-pill">
                <span class="conn-dot ${W()}"></span>
                <span>${c(t)}</span>
              </span>`}
        <a class="brand-gh-link" href="${Be}" target="_blank" rel="noopener noreferrer" title="Muse Switcher GitHub" aria-label="GitHub 开源仓库">
          ${Re}
        </a>
      </div>
    </div>
  `}function q(){if(!d)return"";const t=w?.groups.length??0,e=h==="account_chat",s=h==="spaces",a=h==="groups"||h==="group_chat",i=h==="account_settings";return`
    <nav class="bottom-tabbar" aria-label="Muse 导航">
      <button class="tabbar-btn ${e?"active":""}" data-nav-tab="account_chat">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        <span>对话</span>
      </button>
      <button class="tabbar-btn ${s?"active":""}" data-nav-tab="spaces">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/></svg>
        <span>空间</span>
      </button>
      <button class="tabbar-btn ${a?"active":""}" data-nav-tab="groups">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        ${t>0?`<span class="tabbar-badge">${t}</span>`:""}
        <span>群聊</span>
      </button>
      <button class="tabbar-btn ${i?"active":""}" data-nav-tab="account_settings">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        <span>账号设置</span>
      </button>
    </nav>
  `}function We(){if(!x)return"";const t=r?w?.accounts.find(i=>i.id===r):null,e=r?z.get(r):null,s=e?.threads??[],a=e?.newSideChatLabel?`+ ${e.newSideChatLabel.replace(/^\+\s*/,"")}`:"+ 新对话";return`
    <div class="switcher-backdrop" id="threads-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="旁聊列表">
      <div class="sheet-grabber-wrap" id="btn-close-threads">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span>旁聊 · ${c(t?.alias||"Muse")}</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center">
          <button class="btn sm" id="btn-drawer-new-chat" data-new-side-label="${c(e?.newSideChatLabel||"")}">${c(a)}</button>
          <button class="icon-btn" id="btn-drawer-refresh-threads" style="width:30px;height:30px" title="刷新旁聊列表" aria-label="刷新旁聊">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
      <div class="switcher-list">
        ${le&&s.length===0?'<div class="empty-state" style="padding:24px 12px">正在从电脑端同步旁聊列表…</div>':s.length===0?`<div class="empty-state" style="padding:20px 12px">
                  <div>当前账号暂无旁聊，点右上角可新建或刷新</div>
                </div>`:s.map((i,o)=>`
                  <button class="thread-item ${i.active?"active":""}" data-select-thread-idx="${o}" data-thread-href="${c(i.href||"")}" data-thread-label="${c(i.title)}">
                    <div class="thread-ico">
                      ${i.isSideChat?'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>':'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'}
                      ${i.unread?'<span class="unread-dot" style="top:-2px;right:-2px"></span>':""}
                    </div>
                    <div class="thread-meta">
                      <div class="thread-title">${c(i.title)}</div>
                      ${i.preview?`<div class="thread-sub">${c(i.preview)}</div>`:""}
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
  `}function De(){return`
    <header class="app-header">
      ${_()}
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
  `}function H(){if(!E)return"";const t=ve();return`
    <div class="switcher-backdrop" id="switcher-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="切换 Muse 账号">
      <div class="sheet-grabber-wrap" id="btn-close-sheet">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span class="conn-dot ${W()}"></span>
          <span>切换 Muse 账号 (${t.length})</span>
        </div>
        <button class="icon-btn" id="btn-sw-refresh" style="width:30px;height:30px" title="同步状态与额度" aria-label="同步状态">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
      ${t.length>0?`<div class="avatar-rail">
              ${t.map(e=>`
                    <button class="avatar-rail-btn ${h==="account_chat"&&r===e.id?"active":""}" data-switch-account="${c(e.id)}">
                      <div class="sw-av-wrap">
                        <div class="avatar lg">${e.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(D(e.alias))}</div>
                        <span class="sw-status-dot ${te(e)}"></span>
                      </div>
                      <span class="avatar-rail-name">${c(e.alias)}</span>
                    </button>
                  `).join("")}
            </div>`:""}
      <div class="switcher-list">
        ${t.length===0?'<div class="empty-state" style="padding:20px 10px">暂无账号，请先在电脑端添加</div>':t.map(e=>{const s=h==="account_chat"&&r===e.id,a=se(e),i=e.botState==="needs_auth"?'<span class="badge warn">待授权</span>':e.botState==="working"?'<span class="badge working"><span class="pulse-dot"></span>工作中</span>':"";return`
                    <button class="switcher-item ${s?"active":""}" data-switch-account="${c(e.id)}">
                      <div class="sw-meta">
                        <div class="sw-name-row">
                          <span class="sw-name">${e.pinned?"📌 ":""}${c(e.alias)}</span>
                          ${i}
                        </div>
                        <div class="sw-quota-mini">
                          <div class="quota-bar"><div class="quota-fill ${a.isExtra?"extra":a.pct>=98?"full":""}" style="width:${Math.min(100,Math.max(0,a.pct))}%"></div></div>
                          <span>${c(a.label)}</span>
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
  `}function Ie(){const t=ve(),e=t.find(i=>i.id===r)||t[0]||null,s=t.some(i=>i.botState==="needs_auth"),a=t.length;return`
    <button class="composer-av-btn" data-open-switcher="1" aria-expanded="${E?"true":"false"}" aria-label="切换 Muse 账号">
      <div class="composer-av-circle">
        ${e?.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(D(e?.alias||"M"))}
      </div>
      ${s?'<span class="composer-av-badge warn">!</span>':a>1?`<span class="composer-av-badge">${a}</span>`:""}
    </button>
  `}function Ge(t){const e=t?w?.accounts.find(u=>u.id===t):null;if(!e)return`
      <header class="app-header">
        ${_()}
        <div class="header-main-row">
          <div class="header-left">
            <span class="conn-dot ${W()}"></span>
            <div>
              <div class="header-title">正在同步账号</div>
              <div class="header-sub">${c(k.error||"正在连接电脑端…")}</div>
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
        <div class="empty-state">${w?"电脑端还没有添加 Muse 账号":"正在连接电脑端 Muse Switcher…"}</div>
      </main>
      ${q()}
      ${H()}
    `;const s=Se(e);L=s.fp;const a=w?.quickPrompts??[],i=se(e),n=!!z.get(e.id)?.threads?.some(u=>u.unread),l=s.isWorking?"Muse 正在回复…":k.error?k.error:i.label;return`
    <header class="app-header">
      ${_()}
      <div class="header-main-row">
        <button class="icon-btn hamburger-btn" id="btn-open-threads" title="旁聊与会话列表" aria-label="旁聊列表">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="16" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          ${n?'<span class="unread-dot"></span>':""}
        </button>
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(D(e.alias))}</div>
            <span class="sw-status-dot ${te(e)}"></span>
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${c(e.alias)}</span>
              <svg class="header-chevron ${E?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub" id="chat-header-sub">${c(l)}</div>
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
    ${P&&a.length?`<div class="quick-chips">
            ${a.map(u=>`<button class="chip" data-quick-prompt="${c(u.content)}">${c(u.label)}</button>`).join("")}
          </div>`:""}
    <div class="composer-bar">
      ${Ie()}
      <div class="composer-pill">
        ${a.length?`<button class="composer-inline-btn ${P?"active":""}" id="btn-toggle-prompts" title="快捷指令" aria-label="快捷指令">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>
              </button>`:""}
        <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${c(e.alias)} 发消息…"></textarea>
        <button id="btn-send-chat" class="send-btn" ${O?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${q()}
    ${We()}
    ${H()}
  `}function Ke(){const t=r?w?.accounts.find(n=>n.id===r):null;if(S&&S.accountId===r){const n=S,l=n.tabs??[],u=n.items??[],f=n.actions??[],g=n.messages??[],y=!!n.snapshotDataUrl,m=l.length>0||u.length>0||f.length>0||g.length>0||!!n.summaryText,$=y&&(ue==="mirror"||!m);return`
      <header class="app-header">
        ${_()}
        <div class="header-main-row">
          <div class="header-left">
            <button class="icon-btn" id="btn-back-spaces-list" aria-label="返回空间列表">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <div style="min-width:0">
              <div class="header-title">${c(n.title)}</div>
              <div class="header-sub">${c(t?.alias||"Muse")} · ${$?"网页实景同步":"空间内容"}</div>
            </div>
          </div>
          <div class="header-actions">
            ${n.hasComposer||g.length>0?'<button class="btn sm primary" id="btn-space-open-chat">💬 去对话</button>':""}
            <button class="icon-btn" id="btn-refresh-space-detail" title="刷新空间内容" aria-label="刷新空间内容">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
          </div>
        </div>
      </header>
      <main class="main-scroll">
        ${y&&m?`<div class="space-mode-pills">
                <button class="space-mode-pill ${$?"active":""}" data-space-mode="mirror">🖥️ 网页实景</button>
                <button class="space-mode-pill ${$?"":"active"}" data-space-mode="cards">📄 文本卡片</button>
              </div>`:""}
        ${$?`<div class="space-mirror-card">
                <div class="space-mirror-stage" id="space-mirror-stage">
                  <img class="space-mirror-img" id="space-mirror-img" src="${n.snapshotDataUrl}" alt="${c(n.title)}" draggable="false" />
                  ${j||A?'<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步网页画面…</span></div>':""}
                </div>
                <div class="space-mirror-bar">
                  <span class="space-mirror-hint">直接点画面可同步操作网页</span>
                  <div class="space-mirror-controls">
                    <button class="btn sm" id="btn-space-scroll-up" ${j?"disabled":""}>↑ 上翻</button>
                    <button class="btn sm" id="btn-space-scroll-down" ${j?"disabled":""}>↓ 下翻</button>
                    <button class="btn sm" id="btn-space-snap-refresh" ${j?"disabled":""}>↻ 刷新</button>
                  </div>
                </div>
              </div>`:""}
        ${$?"":`${l.length>0?`<div class="sub-tabs">
                      ${l.map(b=>`<button class="sub-tab ${b.active?"active":""}" data-open-space-href="${c(b.href||"")}" data-open-space-label="${c(b.label)}">${c(b.label)}</button>`).join("")}
                    </div>`:""}
              ${f.length>0?`<div class="action-pills">
                      ${f.slice(0,6).map(b=>`<button class="chip" data-space-action="${c(b.label)}">${c(b.label)}</button>`).join("")}
                    </div>`:""}
              ${u.length>0?`<div class="spaces-list" style="margin-bottom:12px">
                      ${u.map(b=>`
                        <button class="space-card" data-open-space-href="${c(b.href||"")}" data-open-space-label="${c(b.title)}">
                          <div class="space-card-meta">
                            <div class="space-card-title">${c(b.title)}</div>
                            ${b.subtitle?`<div class="space-card-sub">${c(b.subtitle)}</div>`:""}
                          </div>
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>
                        </button>
                      `).join("")}
                    </div>`:""}
              ${g.length>0?`<div class="card">
                      <h2>空间内最近记录</h2>
                      <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
                        ${g.slice(-8).map(b=>`
                          <div class="msg-row ${b.role}" style="max-width:100%">
                            <div class="msg-sender ${b.role==="user"?"user-side":""}"><span>${b.role==="user"?"我":c(t?.alias||"Muse")}</span></div>
                            <div class="bubble">${he(b.content)}</div>
                          </div>
                        `).join("")}
                      </div>
                    </div>`:n.summaryText?`<div class="card">
                        <h2>${c(n.title)}</h2>
                        <div class="summary-pre">${c(n.summaryText)}</div>
                      </div>`:`<div class="card">
                        <h2>${c(n.title)}</h2>
                        <p style="margin-bottom:10px">${n.hasCrossOriginIframe?"该空间是 Muse 动态生成的交互式小网页（内嵌隔离画布），请在 macOS 桌面端升级至最新版以启用「网页实景同步」，或在电脑端直接查看。":"该空间暂无可读文本内容，可点右上角 ↻ 刷新或切换到电脑端查看。"}</p>
                        <button class="btn sm" id="btn-spaces-focus-desktop">🖥️ 在电脑端显示</button>
                      </div>`}`}
      </main>
      ${q()}
      ${H()}
    `}const e=r?ee.get(r):null,s=r?z.get(r)?.spaces??[]:[],a=e?.items&&e.items.length>0?e.items.filter(n=>!n.isToggle&&n.title&&n.title.length>=2).slice(0,24).map((n,l)=>({id:n.href||`sp_item_${l}`,title:n.title,preview:n.subtitle||"",href:n.href||""})):[],i=(e?.spaces&&e.spaces.length>0?e.spaces:s.length>0?s:a)??[],o=e?.newSpaceLabel||"";return`
    <header class="app-header">
      ${_()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t?.avatarUrl?`<img src="${c(t.avatarUrl)}" alt="" />`:c(D(t?.alias||"M"))}</div>
            ${t?`<span class="sw-status-dot ${te(t)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">空间 · ${c(t?.alias||"Muse")}</span>
              <svg class="header-chevron ${E?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub">${i.length>0?`共 ${i.length} 个空间 · 点击同步网页`:"同步当前账号的 Muse 空间"}</div>
          </div>
        </button>
        <div class="header-actions">
          ${o?`<button class="btn sm" id="btn-new-space" data-new-space-label="${c(o)}">+ 新建</button>`:""}
          <button class="icon-btn" id="btn-refresh-spaces" title="刷新空间列表" aria-label="刷新空间">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      ${A&&i.length===0?`<div class="skeleton-wrap">
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
            </div>`:i.length>0?`<div class="spaces-list">
                ${i.map(n=>`
                  <button class="space-card" data-open-space-href="${c(n.href||"")}" data-open-space-label="${c(n.title)}">
                    <div class="thread-ico">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/></svg>
                      ${n.unread?'<span class="unread-dot" style="top:-2px;right:-2px"></span>':""}
                    </div>
                    <div class="space-card-meta">
                      <div class="space-card-title">${c(n.title)}</div>
                      ${n.preview?`<div class="space-card-sub">${c(n.preview)}</div>`:""}
                    </div>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                  </button>
                `).join("")}
              </div>`:`<div class="card">
                <h2>${c(t?.alias||"当前账号")} · 空间</h2>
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
    ${q()}
    ${H()}
  `}function Ve(){const t=w?.groups??[];return`
    <header class="app-header">
      ${_()}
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
  `}function Je(t){const e=V.get(t)||w?.groups.find(i=>i.id===t),s=Le(e);J=s.fp;const a=e?.members??[];return`
    <header class="app-header">
      ${_()}
      <div class="header-main-row">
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
      </div>
    </header>
    <div class="chat-messages" id="chat-messages-scroll">${s.html}</div>
    <div class="quick-chips">
      <button class="chip" data-mention="@Muse ">@Muse 自动选号</button>
      ${a.map(i=>`<button class="chip" data-mention="@${c(i.name)} ">@${c(i.name)}</button>`).join("")}
    </div>
    <div class="composer-bar">
      ${Ie()}
      <div class="composer-pill">
        <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
        <button id="btn-send-group" class="send-btn" ${O?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${q()}
    ${H()}
  `}function ze(){const t=r?w?.accounts.find(l=>l.id===r):null,e=t?.quotaDetail,s=t?se(t):null,a=pe.get(`${r||""}:settings`),i=a?.tabs??[],o=a?.items??[],n=a?.actions??[];return`
    <header class="app-header">
      ${_()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t?.avatarUrl?`<img src="${c(t.avatarUrl)}" alt="" />`:c(D(t?.alias||"M"))}</div>
            ${t?`<span class="sw-status-dot ${te(t)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${c(t?.alias||"Muse")} · 账号设置</span>
              <svg class="header-chevron ${E?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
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
        <p>${c(a?.url?a.url.replace(/^https?:\/\//,""):"正在从电脑端同步该账号的 Muse 网页设置…")}</p>
        ${i.length>0?`<div class="sub-tabs">
                ${i.map(l=>`<button class="sub-tab ${l.active?"active":""}" data-open-settings-href="${c(l.href||"")}" data-open-settings-label="${c(l.label)}">${c(l.label)}</button>`).join("")}
              </div>`:""}
        ${n.length>0?`<div class="action-pills">
                ${n.slice(0,6).map(l=>`<button class="chip" data-open-settings-label="${c(l.label)}">${c(l.label)}</button>`).join("")}
              </div>`:""}
        ${A&&!a?`<div class="skeleton-wrap">
                <div class="skel-bubble" style="width:100%;height:54px"></div>
                <div class="skel-bubble" style="width:100%;height:54px"></div>
              </div>`:o.length>0?`<div class="spaces-list">
                  ${o.slice(0,20).map(l=>`
                    <button class="space-card" data-open-settings-href="${c(l.href||"")}" data-open-settings-label="${c(l.title)}">
                      <div class="space-card-meta">
                        <div class="space-card-title">${c(l.title)}</div>
                        ${l.subtitle?`<div class="space-card-sub">${c(l.subtitle)}</div>`:""}
                      </div>
                      ${l.isToggle?`<span class="badge ${l.checked?"ok":""}">${l.checked?"已开启":"已关闭"}</span>`:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>'}
                    </button>
                  `).join("")}
                </div>`:a?.summaryText?`<div class="summary-pre">${c(a.summaryText)}</div>`:'<p style="margin-bottom:0">暂未读取到该账号的网页设置项，请点右上角 ↻ 重试或点上方「电脑端显示」直接查看。</p>'}
      </div>
    </main>
    ${q()}
    ${H()}
  `}function Fe(){const t=d?.config;return`
    <header class="app-header">
      ${_()}
      <div class="header-main-row">
        <div class="header-left">
          <button class="icon-btn" id="btn-back-from-relay" aria-label="返回">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <div>
            <div class="header-title">Muse Relay 互联设置</div>
            <div class="header-sub">${k.hostOnline?"电脑端在线":k.error||"等待连接"}</div>
          </div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>手机互联连接状态</h2>
        <div class="kv-row"><span>连接方式</span><span>${t?.mode==="relay"?"公网端到端加密 Relay":"局域网 / Tailscale 直连"}</span></div>
        <div class="kv-row"><span>目标地址</span><span>${c(t?.mode==="relay"?t.relayUrl:t?.hostUrl||"-")}</span></div>
        <div class="kv-row"><span>电脑端主机</span><span>${c(w?.hostName||"-")} (${c(w?.platform||"-")})</span></div>
        <div class="kv-row"><span>桌面端版本</span><span>${w?.appVersion?`v${c(w.appVersion)}`:"-"}</span></div>
        <div class="kv-row"><span>往返延迟</span><span>${k.latencyMs!=null?`${k.latencyMs} ms`:"-"}</span></div>
        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button id="btn-copy-pair-url" class="btn" style="flex:1">复制配对链接</button>
          <button id="btn-reconnect" class="btn primary" style="flex:1">重新连接</button>
          <button id="btn-unpair" class="btn danger" style="flex:1">解除配对</button>
        </div>
      </div>
      <div class="card">
        <h2>关于 Muse Switcher</h2>
        <p style="margin-bottom:0">• <strong>iPhone Safari</strong>：点底部「分享」→「添加到主屏幕」，即可全屏秒开并记住配对。<br/>• <strong>开源项目</strong>：<a href="${Be}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600">github.com/lucaisgrowing/muse-switcher</a></p>
      </div>
    </main>
    ${q()}
    ${H()}
  `}function ne(t){if(h!=="account_chat"||r!==t)return!1;const e=w?.accounts.find(l=>l.id===t),s=document.getElementById("chat-messages-scroll");if(!e||!s)return!1;const a=Se(e);if(a.fp===L)return!0;const i=s.scrollHeight-s.scrollTop-s.clientHeight<120;L=a.fp,s.innerHTML=a.html,Te(),i&&(s.scrollTop=s.scrollHeight);const o=document.getElementById("chat-header-sub");if(o){const l=se(e);o.textContent=a.isWorking?"Muse 正在回复…":`${l.label}${k.latencyMs!=null?` · ${k.latencyMs}ms`:""}`}const n=document.getElementById("approval-banner-slot");return n&&(n.innerHTML=a.needsApproval?`<div class="approval-banner">
          <span>⚠️ 该账号有待确认的工具授权</span>
          <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
        </div>`:"",document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Me())),!0}function Ye(t){if(h!=="group_chat"||B!==t)return!1;const e=document.getElementById("chat-messages-scroll");if(!e)return!1;const s=V.get(t)||w?.groups.find(o=>o.id===t),a=Le(s);if(a.fp===J)return!0;const i=e.scrollHeight-e.scrollTop-e.clientHeight<120;return J=a.fp,e.innerHTML=a.html,i&&(e.scrollTop=e.scrollHeight),!0}function p(t=!1){const e=document.getElementById("app");if(!e)return;const s=document.activeElement,a=s?.id||"",i=s&&(a==="chat-input"||a==="group-input"||a==="pair-url-input")?s.value:null;if(d?h==="group_chat"&&B?e.innerHTML=Je(B):h==="groups"?e.innerHTML=Ve():h==="spaces"?(N(),e.innerHTML=Ke()):h==="account_settings"?(N(),e.innerHTML=ze()):h==="relay_settings"?e.innerHTML=Fe():(N(),e.innerHTML=Ge(r)):e.innerHTML=De(),i!==null&&a){const n=document.getElementById(a);n&&(n.value=i,n instanceof HTMLTextAreaElement&&U(n),n.focus())}const o=document.getElementById("chat-messages-scroll");o&&t&&(o.scrollTop=o.scrollHeight),Xe()}async function C(t=!0){if(d)try{const e=r,s=await d.rpc("relay.snapshot"),a=JSON.stringify({a:s.accounts.map(o=>[o.id,o.alias,o.authState,o.botState,o.quotaPercent,o.quotaText]),g:s.groups.map(o=>[o.id,o.messageCount])});w=s,N();const i=!e&&!!r;i||!E&&a!==R&&h!=="account_chat"?(R=a,p(i)):a!==R&&(R=a,r&&!ne(r)&&!E&&p(!1)),h==="account_chat"&&r&&(!M.has(r)||r!==e)&&I(r,!0)}catch(e){t||v(e instanceof Error?e.message:"刷新失败")}}async function I(t,e=!0){if(d)try{const s=M.has(t),a=await d.rpc("relay.getChat",{accountId:t});if(M.set(t,a),h==="account_chat"&&r===t){if(!ne(t))p(!s);else if(!s){const i=document.getElementById("chat-messages-scroll");i&&(i.scrollTop=i.scrollHeight)}}}catch(s){e||v(s instanceof Error?s.message:"读取对话失败")}}async function Q(t,e=!0){if(d)try{const s=V.has(t),a=await d.rpc("relay.getGroup",{groupId:t});V.set(t,a),h==="group_chat"&&B===t&&(Ye(t)||p(!s))}catch(s){e||v(s instanceof Error?s.message:"读取群聊失败")}}function Qe(){ie&&window.clearInterval(ie);let t=0;ie=window.setInterval(()=>{!d||document.hidden||(t+=1,h==="account_chat"&&r?(I(r,!0),t%4===0&&C(!0)):h==="group_chat"&&B?Q(B,!0):C(!0))},2400)}async function ce(t){$e(t),d?.destroy(),d=new He(t,e=>{k=e;const s=document.getElementById("brand-status-text"),a=document.getElementById("btn-open-relay-settings");if(s&&a){const i=e.hostOnline?`${t.mode==="relay"?"E2EE":"LAN"}${e.latencyMs!=null?` · ${e.latencyMs}ms`:""}`:e.error?"重连中":"连接中";s.textContent=i;const o=a.querySelector(".conn-dot");o&&(o.className=`conn-dot ${W()}`)}else{const i=document.querySelector(".conn-dot");i&&(i.className=`conn-dot ${W()}`)}}),p(!1),await d.connect(),t.mode==="relay"?window.setTimeout(()=>void C(!0),450):await C(!1),Qe()}function re(t){if(r=t,Pe(t),E=!1,x=!1,P=!1,S=null,h==="spaces"){p(!1),X(t,!1);return}if(h==="account_settings"){p(!1),K(t,"settings",!1,{targetBucket:"settings"});return}h="account_chat",L="",p(!0),I(t,!1)}async function be(t,e=!0){if(d){le=!0,x&&p(!1);try{const s=await d.rpc("relay.listThreads",{accountId:t},18e3);z.set(t,s),Array.isArray(s.spaces)&&s.spaces.length>0&&ee.set(t,{accountId:t,title:"空间",url:s.url,spaces:s.spaces,navTabs:s.navTabs,newSpaceLabel:s.newSpaceLabel})}catch(s){e||v(s instanceof Error?s.message:"同步旁聊列表失败")}finally{le=!1,(x||h==="account_chat")&&p(!1)}}}async function X(t,e=!0){if(d){A=!0,h==="spaces"&&p(!1);try{const s=await d.rpc("relay.listSpaces",{accountId:t},2e4);ee.set(t,s)}catch(s){e||v(s instanceof Error?s.message:"同步空间列表失败")}finally{A=!1,h==="spaces"&&p(!1)}}}async function F(t,e){if(!d||!r)return;const s=r;A=!0,v(e?`正在打开「${e}」…`:"正在同步当前空间网页…",1600),S&&p(!1);try{const a=await d.rpc("relay.openSpace",{accountId:s,href:t||void 0,label:e||void 0},28e3);S=a,a.snapshotDataUrl&&(ue="mirror"),a.messages&&a.messages.length>0&&M.set(s,{accountId:s,title:a.title,url:a.url,isGenerating:!!a.isGenerating,hasPendingApproval:!1,messages:a.messages})}catch(a){v(a instanceof Error?a.message:"打开空间失败")}finally{A=!1,p(!1)}}async function G(t,e){if(!d||!r||!S||j)return;const s=r,a=S.title,i=S.cropRect||void 0;j=!0,p(!1);try{const o=await d.rpc("relay.interactSpace",{accountId:s,action:t,title:a,cropRect:i,rx:e?.rx,ry:e?.ry,deltaY:e?.deltaY},24e3);S=o,o.messages&&o.messages.length>0&&M.set(s,{accountId:s,title:o.title,url:o.url,isGenerating:!!o.isGenerating,hasPendingApproval:!1,messages:o.messages})}catch(o){v(o instanceof Error?o.message:"同步网页操作失败")}finally{j=!1,p(!1)}}async function oe(t,e){if(!d||!r)return;const s=r;x=!1,h="account_chat",v(`正在切换到「${e||"会话"}」…`,1400),p(!1);try{const a=await d.rpc("relay.selectThread",{accountId:s,href:t||void 0,label:e||void 0},22e3);M.set(s,a),L="",r===s&&h==="account_chat"&&p(!0)}catch(a){v(a instanceof Error?a.message:"切换旁聊失败")}}async function K(t,e,s=!0,a){if(d){A=!0,(h==="spaces"||h==="account_settings")&&p(!1);try{const i=await d.rpc("relay.navigateSection",{accountId:t,section:e,url:a?.url,clickLabel:a?.clickLabel},22e3),o=a?.targetBucket??(e==="settings"||h==="account_settings"?"settings":"spaces");pe.set(`${t}:${o}`,i)}catch(i){s||v(i instanceof Error?i.message:"读取页面失败")}finally{A=!1,p(!1)}}}function T(t){if(E=!1,x=!1,P=!1,t==="groups"){h="groups",B=null,p(!1),C(!0);return}if(t==="spaces"){N(),S=null,h="spaces",p(!1),r&&X(r,!1);return}if(t==="account_settings"){N(),h="account_settings",p(!1),r&&K(r,"settings",!1,{targetBucket:"settings"});return}if(t==="relay_settings"){h="relay_settings",p(!1);return}if(N(),h="account_chat",L="",p(!0),r){const e=r;d?.rpc("relay.navigateSection",{accountId:e,section:"chat"}).catch(()=>{}),I(e,!0)}}async function Me(){if(!(!r||!d))try{await d.rpc("relay.approvePending",{accountId:r}),v("已发送允许指令"),window.setTimeout(()=>r&&void I(r,!0),900)}catch(t){v(t instanceof Error?t.message:"授权操作失败")}}async function Ze(){if(!r||!d)return;const t=r,e=document.getElementById("btn-load-earlier");e&&(e.disabled=!0,e.textContent="正在加载更早历史…");try{const s=await d.rpc("relay.loadEarlierChat",{accountId:t},2e4);M.set(t,s),h==="account_chat"&&r===t&&(L="",ne(t))}catch(s){v(s instanceof Error?s.message:"加载更早历史失败"),e&&(e.disabled=!1,e.textContent="↑ 加载更早历史")}}function Te(){document.getElementById("btn-load-earlier")?.addEventListener("click",()=>void Ze()),document.getElementById("btn-sync-history-empty")?.addEventListener("click",()=>{r&&(v("正在同步当前账号历史记录…",1600),L="",I(r,!1))})}function Xe(){Te(),document.getElementById("btn-pair-submit")?.addEventListener("click",()=>{const n=document.getElementById("pair-url-input")?.value||"",l=ye(n,window.location.origin);if(!l){/^wss?:\/\//i.test(n.trim())||n.includes(".workers.dev")?v("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴",4e3):v("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接",3200);return}Ee(l),ce(l),v("配对成功，正在连接电脑端…")}),document.querySelectorAll("[data-open-switcher]").forEach(n=>{n.addEventListener("click",()=>{x=!1,E=!E,p(!1)})}),document.getElementById("btn-open-threads")?.addEventListener("click",()=>{E=!1,x=!x,p(!1),x&&r&&be(r,!1)}),document.getElementById("threads-backdrop")?.addEventListener("click",()=>{x=!1,p(!1)}),document.getElementById("btn-close-threads")?.addEventListener("click",()=>{x=!1,p(!1)}),document.getElementById("btn-drawer-refresh-threads")?.addEventListener("click",()=>{r&&be(r,!1)}),document.getElementById("btn-open-relay-settings")?.addEventListener("click",()=>{T("relay_settings")}),document.getElementById("btn-back-from-relay")?.addEventListener("click",()=>{T("account_chat")}),document.getElementById("btn-drawer-new-chat")?.addEventListener("click",async n=>{if(!r||!d)return;const l=n.currentTarget?.dataset.newSideLabel||"";x=!1;try{l?(await oe("",l),v("已发起新旁聊")):(await d.rpc("relay.newChat",{accountId:r}),M.delete(r),Y.delete(r),L="",v("已开启新对话"),p(!0),window.setTimeout(()=>r&&void I(r,!0),1200))}catch(u){v(u instanceof Error?u.message:"开启新对话失败")}}),document.querySelectorAll("[data-select-thread-idx]").forEach(n=>{n.addEventListener("click",()=>{oe(n.dataset.threadHref||"",n.dataset.threadLabel||"")})}),document.querySelectorAll("[data-open-muse-nav-label]").forEach(n=>{n.addEventListener("click",async()=>{if(!r)return;const l=n.dataset.openMuseNavHref||"",u=n.dataset.openMuseNavLabel||"";x=!1,/spaces|空间/i.test(l+" "+u)?T("spaces"):/settings|设置/i.test(l+" "+u)?T("account_settings"):(h="spaces",p(!1),await K(r,"openItem",!1,{url:l,clickLabel:u,targetBucket:"spaces"}))})}),document.getElementById("btn-drawer-go-main")?.addEventListener("click",()=>{oe("https://muse.ai/","主对话")}),document.getElementById("btn-drawer-go-spaces")?.addEventListener("click",()=>T("spaces")),document.getElementById("btn-drawer-go-acc-settings")?.addEventListener("click",()=>T("account_settings")),document.querySelectorAll("[data-nav-tab]").forEach(n=>{n.addEventListener("click",()=>{const l=n.dataset.navTab;l&&T(l)})}),document.getElementById("btn-refresh-spaces")?.addEventListener("click",()=>{r&&X(r,!1)}),document.getElementById("btn-spaces-reload")?.addEventListener("click",()=>{r&&X(r,!1)}),document.getElementById("btn-spaces-live-current")?.addEventListener("click",()=>{F("","")}),document.getElementById("btn-new-space")?.addEventListener("click",n=>{const l=n.currentTarget?.dataset.newSpaceLabel||"新建空间";F("",l)}),document.getElementById("btn-back-spaces-list")?.addEventListener("click",()=>{S=null,p(!1)}),document.getElementById("btn-refresh-space-detail")?.addEventListener("click",()=>{S&&G("refresh")}),document.getElementById("btn-space-snap-refresh")?.addEventListener("click",()=>{G("refresh")}),document.getElementById("btn-space-scroll-up")?.addEventListener("click",()=>{G("scroll",{deltaY:-440})}),document.getElementById("btn-space-scroll-down")?.addEventListener("click",()=>{G("scroll",{deltaY:440})}),document.querySelectorAll("[data-space-mode]").forEach(n=>{n.addEventListener("click",()=>{const l=n.dataset.spaceMode;(l==="mirror"||l==="cards")&&(ue=l,p(!1))})}),document.getElementById("space-mirror-stage")?.addEventListener("click",n=>{if(j)return;const l=n.currentTarget,u=document.getElementById("space-mirror-img");if(!l||!u)return;const f=u.getBoundingClientRect();if(f.width<20||f.height<20)return;const g=Math.max(0,Math.min(1,(n.clientX-f.left)/f.width)),y=Math.max(0,Math.min(1,(n.clientY-f.top)/f.height)),m=document.createElement("span");m.className="space-tap-dot",m.style.left=`${g*100}%`,m.style.top=`${y*100}%`,l.appendChild(m),window.setTimeout(()=>m.remove(),480),G("tap",{rx:g,ry:y})}),document.getElementById("btn-space-open-chat")?.addEventListener("click",()=>{h="account_chat",L="",p(!0),r&&I(r,!0)}),document.getElementById("btn-spaces-focus-desktop")?.addEventListener("click",async()=>{!r||!d||(await d.rpc("relay.navigateSection",{accountId:r,section:"focusDesktop"}),v("已在电脑端切到该账号前台"))}),document.querySelectorAll("[data-open-space-label]").forEach(n=>{n.addEventListener("click",()=>{F(n.dataset.openSpaceHref||"",n.dataset.openSpaceLabel||"")})}),document.querySelectorAll("[data-space-action]").forEach(n=>{n.addEventListener("click",()=>{F("",n.dataset.spaceAction||"")})}),document.getElementById("btn-set-refresh-quota")?.addEventListener("click",async()=>{v("正在同步全部账号额度…",1400);try{await d?.rpc("relay.refreshQuota",{})}catch{}R="",await C(!1),p(!1)}),document.getElementById("btn-set-reload-web")?.addEventListener("click",async()=>{!r||!d||(v("正在刷新该账号的 Muse 网页…",1500),await d.rpc("relay.navigateSection",{accountId:r,section:"reload"}),v("网页已刷新"))}),document.getElementById("btn-set-open-muse-settings")?.addEventListener("click",()=>{r&&(v("正在同步该账号的 Muse 网页设置…",1500),K(r,"settings",!1,{targetBucket:"settings"}))}),document.getElementById("btn-set-focus-desktop")?.addEventListener("click",async()=>{!r||!d||(await d.rpc("relay.navigateSection",{accountId:r,section:"focusDesktop"}),v("已在电脑端切到该账号前台"))}),document.getElementById("btn-set-go-chat")?.addEventListener("click",()=>T("account_chat")),document.querySelectorAll("[data-open-settings-label]").forEach(n=>{n.addEventListener("click",async()=>{if(!r)return;const l=n.dataset.openSettingsHref||"",u=n.dataset.openSettingsLabel||"";v(`正在同步「${u}」…`,1400),await K(r,"openItem",!1,{url:l,clickLabel:u,targetBucket:"settings"})})}),document.getElementById("switcher-backdrop")?.addEventListener("click",()=>{E=!1,p(!1)}),document.getElementById("btn-close-sheet")?.addEventListener("click",()=>{E=!1,p(!1)}),document.querySelectorAll("[data-switch-account]").forEach(n=>{n.addEventListener("click",()=>{const l=n.dataset.switchAccount;l&&re(l)})}),document.getElementById("btn-sw-refresh")?.addEventListener("click",async()=>{v("正在同步全部账号状态…",1200);try{await d?.rpc("relay.refreshQuota",{})}catch{}R="",await C(!1),p(!1)}),document.getElementById("btn-sw-best")?.addEventListener("click",async()=>{if(d){E=!1;try{const n=await d.rpc("relay.switchBest",{handoff:!1});n?.accountId&&(v(`已切至最充裕号：${n.alias||""}`),re(n.accountId))}catch(n){v(n instanceof Error?n.message:"切换失败")}}}),document.getElementById("btn-sw-acc-settings")?.addEventListener("click",()=>T("account_settings")),document.getElementById("btn-sw-relay-conn")?.addEventListener("click",()=>T("relay_settings")),document.getElementById("btn-refresh-snapshot")?.addEventListener("click",async()=>{v("正在同步电脑端状态…",1200),R="",await C(!1),p(!1)}),document.querySelectorAll("[data-open-group]").forEach(n=>{n.addEventListener("click",()=>{const l=n.dataset.openGroup;l&&(B=l,h="group_chat",J="",p(!0),Q(l,!1))})}),document.getElementById("btn-back-groups")?.addEventListener("click",()=>{B=null,h="groups",p(!1),C(!0)}),document.getElementById("btn-refresh-chat")?.addEventListener("click",()=>{r&&(L="",I(r,!1))}),document.getElementById("btn-refresh-group")?.addEventListener("click",()=>{B&&(J="",Q(B,!1))}),document.getElementById("btn-new-chat")?.addEventListener("click",async()=>{if(!(!r||!d))try{await d.rpc("relay.newChat",{accountId:r}),M.delete(r),Y.delete(r),L="",v("已开启新对话"),p(!0),window.setTimeout(()=>r&&void I(r,!0),1200)}catch(n){v(n instanceof Error?n.message:"开启新对话失败")}}),document.getElementById("btn-handoff-chat")?.addEventListener("click",async()=>{if(!(!r||!d)){v("正在提取上下文并切换最充裕号…");try{const n=await d.rpc("relay.switchBest",{currentAccountId:r,handoff:!0});n?.accountId&&(v(`已续聊切换至 ${n.alias||"最充裕号"}`),re(n.accountId))}catch(n){v(n instanceof Error?n.message:"跨号续聊失败")}}}),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Me()),document.getElementById("btn-toggle-prompts")?.addEventListener("click",()=>{P=!P,p(!1)}),document.querySelectorAll("[data-quick-prompt]").forEach(n=>{n.addEventListener("click",()=>{const l=document.getElementById("chat-input");if(!l)return;l.value=n.dataset.quickPrompt||"",U(l),P=!1,p(!1);const u=document.getElementById("chat-input");u&&(u.value=n.dataset.quickPrompt||"",U(u),u.focus())})}),document.querySelectorAll("[data-mention]").forEach(n=>{n.addEventListener("click",()=>{const l=document.getElementById("group-input");if(!l)return;const u=n.dataset.mention||"";l.value=l.value?`${l.value.trimEnd()} ${u}`:u,U(l),l.focus()})});const t=document.getElementById("chat-input");t?.addEventListener("input",()=>U(t));const e=document.getElementById("group-input");e?.addEventListener("input",()=>U(e));const s=document.getElementById("app"),a=n=>{s?.classList.toggle("kb-open",n)};t?.addEventListener("focus",()=>a(!0)),t?.addEventListener("blur",()=>window.setTimeout(()=>a(!1),120)),e?.addEventListener("focus",()=>a(!0)),e?.addEventListener("blur",()=>window.setTimeout(()=>a(!1),120));const i=async()=>{const n=document.getElementById("chat-input");if(!n||!r||!d||O)return;const l=n.value.trim();if(!l)return;const u=r;O=!0,n.value="",U(n),Y.set(u,{text:l,atMs:Date.now()}),ne(u);const f=document.getElementById("btn-send-chat");f&&(f.disabled=!0);try{await d.rpc("relay.sendChat",{accountId:u,text:l},35e3),window.setTimeout(()=>r===u&&void I(u,!0),900)}catch(g){v(g instanceof Error?g.message:"发送失败")}finally{O=!1;const g=document.getElementById("btn-send-chat");g&&(g.disabled=!1)}};document.getElementById("btn-send-chat")?.addEventListener("click",()=>void i()),t?.addEventListener("keydown",n=>{n.key==="Enter"&&!n.shiftKey&&!n.isComposing&&(n.preventDefault(),i())});const o=async()=>{const n=document.getElementById("group-input");if(!n||!B||!d||O)return;const l=n.value.trim();if(!l)return;const u=B;O=!0,n.value="",U(n);const f=document.getElementById("btn-send-group");f&&(f.disabled=!0);try{await d.rpc("relay.sendGroup",{groupId:u,text:l},35e3),await Q(u,!0)}catch(g){v(g instanceof Error?g.message:"群聊发送失败")}finally{O=!1;const g=document.getElementById("btn-send-group");g&&(g.disabled=!1)}};document.getElementById("btn-send-group")?.addEventListener("click",()=>void o()),e?.addEventListener("keydown",n=>{n.key==="Enter"&&!n.shiftKey&&!n.isComposing&&(n.preventDefault(),o())}),document.getElementById("btn-copy-pair-url")?.addEventListener("click",async()=>{if(!d)return;const n=Oe(d.config);try{await navigator.clipboard.writeText(n),v("已复制完整配对链接，可在 Safari 直接打开")}catch{v("请直接复制浏览器地址栏链接即可",2800)}}),document.getElementById("btn-reconnect")?.addEventListener("click",()=>{d&&(ce(d.config),v("正在重新连接…"))}),document.getElementById("btn-unpair")?.addEventListener("click",()=>{d?.destroy(),d=null,w=null,M.clear(),z.clear(),ee.clear(),S=null,pe.clear(),V.clear(),r=null,B=null,E=!1,x=!1,je(),v("已解除配对"),p(!1)})}"serviceWorker"in navigator&&window.location.protocol!=="file:"&&window.addEventListener("load",()=>{navigator.serviceWorker.register("./sw.js").catch(()=>{})});const et=qe(),we=et||Ue();we?ce(we):p(!1);
