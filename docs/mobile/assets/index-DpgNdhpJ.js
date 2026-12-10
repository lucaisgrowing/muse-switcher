(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))n(i);new MutationObserver(i=>{for(const o of i)if(o.type==="childList")for(const c of o.addedNodes)c.tagName==="LINK"&&c.rel==="modulepreload"&&n(c)}).observe(document,{childList:!0,subtree:!0});function s(i){const o={};return i.integrity&&(o.integrity=i.integrity),i.referrerPolicy&&(o.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?o.credentials="include":i.crossOrigin==="anonymous"?o.credentials="omit":o.credentials="same-origin",o}function n(i){if(i.ep)return;i.ep=!0;const o=s(i);fetch(i.href,o)}})();const ve="muse_mobile_relay_conn_v1";function He(t){const e=t.length%4===0?"":"=".repeat(4-t.length%4),s=(t+e).replace(/-/g,"+").replace(/_/g,"/"),n=atob(s),i=new Uint8Array(n.length);for(let o=0;o<n.length;o++)i[o]=n.charCodeAt(o);return i}function fe(t){let e="";for(let s=0;s<t.length;s++)e+=String.fromCharCode(t[s]);return btoa(e)}function be(t){const e=atob(t),s=new Uint8Array(e.length);for(let n=0;n<e.length;n++)s[n]=e.charCodeAt(n);return s}function $e(t,e){const s=(t||"").trim();if(!s)return null;let n="",i=e||"";if(s.includes("#")){const f=s.indexOf("#"),w=s.slice(0,f);if(n=s.slice(f+1),/^https?:\/\//i.test(w))try{i=new URL(w).origin}catch{}}else if(s.includes("?")){const f=s.indexOf("?"),w=s.slice(0,f);if(n=s.slice(f+1),/^https?:\/\//i.test(w))try{i=new URL(w).origin}catch{}}else if(s.includes("="))n=s;else return null;const o=new URLSearchParams(n),c=(o.get("relay")||"").trim(),a=(o.get("room")||"").trim(),d=(o.get("key")||"").trim();if(c&&a&&d)return{mode:"relay",relayUrl:c.replace(/\/+$/,""),roomId:a,e2eeKey:d};const p=(o.get("pair")||o.get("token")||"").trim(),g=(o.get("host")||i||"").trim().replace(/\/+$/,"");return p&&g&&/^https?:\/\//i.test(g)?{mode:"lan",hostUrl:g,token:p}:null}function Ue(){try{const t=localStorage.getItem(ve);if(!t)return null;const e=JSON.parse(t);if(e&&e.mode==="lan"&&e.hostUrl&&e.token||e&&e.mode==="relay"&&e.relayUrl&&e.roomId&&e.e2eeKey)return e}catch{}return null}function Ee(t){return t.mode==="relay"?`#relay=${encodeURIComponent(t.relayUrl)}&room=${encodeURIComponent(t.roomId)}&key=${encodeURIComponent(t.e2eeKey)}`:typeof window<"u"&&window.location.origin===t.hostUrl?`#pair=${encodeURIComponent(t.token)}`:`#host=${encodeURIComponent(t.hostUrl)}&pair=${encodeURIComponent(t.token)}`}function je(t){return`${typeof window<"u"?`${window.location.origin}${window.location.pathname}`:"https://lucaisgrowing.github.io/muse-switcher/mobile/"}${Ee(t)}`}function xe(t){try{const e=Ee(t);window.location.hash!==e&&window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}${e}`)}catch{}}function Se(t){try{localStorage.setItem(ve,JSON.stringify(t))}catch{}xe(t)}function Oe(){try{localStorage.removeItem(ve)}catch{}try{window.history.replaceState(null,"",window.location.pathname+window.location.search)}catch{}}function qe(){const t=window.location.hash||"";if(!t||t.length<4)return null;const e=$e(window.location.href,window.location.origin);return e&&Se(e),e}class Pe{constructor(e,s){this.ws=null,this.cryptoKey=null,this.pending=new Map,this.reconnectTimer=null,this.pingTimer=null,this.lastRxAt=0,this.onWakeBound=null,this.destroyed=!1,this.status={connected:!1,hostOnline:!1,latencyMs:null,error:null},this.cfg=e,this.onStatusChange=s}get config(){return this.cfg}emitStatus(e){this.status={...this.status,...e},this.onStatusChange(this.status)}async connect(){if(this.cfg.mode==="lan"){this.emitStatus({connected:!0,hostOnline:!0,error:null});return}if(!this.cryptoKey){const e=He(this.cfg.e2eeKey);if(e.length!==32){this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效（需 32 字节）"});return}const s=e.buffer.slice(e.byteOffset,e.byteOffset+e.byteLength);this.cryptoKey=await crypto.subtle.importKey("raw",s,"AES-GCM",!1,["encrypt","decrypt"])}this.attachWakeListeners(),this.openWebSocket()}attachWakeListeners(){this.onWakeBound||typeof window>"u"||(this.onWakeBound=()=>{if(this.destroyed||this.cfg.mode!=="relay"||typeof document<"u"&&document.visibilityState==="hidden")return;const e=this.lastRxAt>0&&Date.now()-this.lastRxAt>2e4;if(!this.ws||this.ws.readyState!==WebSocket.OPEN||e)this.forceReconnect();else try{this.ws.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}},window.addEventListener("online",this.onWakeBound),window.addEventListener("focus",this.onWakeBound),typeof document<"u"&&document.addEventListener("visibilitychange",this.onWakeBound))}forceReconnect(){if(this.destroyed||this.cfg.mode!=="relay")return;this.reconnectTimer&&(window.clearTimeout(this.reconnectTimer),this.reconnectTimer=null),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null);const e=this.ws;if(this.ws=null,e){e.onclose=null,e.onerror=null,e.onmessage=null;try{e.close()}catch{}}this.openWebSocket()}openWebSocket(){if(this.destroyed||this.cfg.mode!=="relay"||this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const s=`${this.cfg.relayUrl.replace(/^http:\/\//i,"ws://").replace(/^https:\/\//i,"wss://")}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;try{const n=new WebSocket(s);this.ws=n,this.lastRxAt=Date.now(),n.onopen=()=>{this.ws===n&&(this.lastRxAt=Date.now(),this.emitStatus({connected:!0,error:null}),this.pingTimer&&window.clearInterval(this.pingTimer),this.pingTimer=window.setInterval(()=>{if(!(this.ws!==n||n.readyState!==WebSocket.OPEN)){if(Date.now()-this.lastRxAt>34e3){this.forceReconnect();return}try{n.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}}},15e3))},n.onmessage=i=>{this.ws===n&&(this.lastRxAt=Date.now(),this.handleWsMessage(String(i.data||"")))},n.onerror=()=>{this.ws===n&&this.emitStatus({error:"中继连接异常，正在重试…"})},n.onclose=()=>{this.ws===n&&(this.ws=null,this.emitStatus({connected:!1,hostOnline:!1}),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null),this.destroyed||(this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.reconnectTimer=window.setTimeout(()=>this.openWebSocket(),2200)))}}catch(n){this.emitStatus({connected:!1,hostOnline:!1,error:n instanceof Error?n.message:"无法建立 WebSocket 连接"})}}async handleWsMessage(e){let s;try{s=JSON.parse(e)}catch{return}if(s.type==="presence"||s.type==="pong"){this.emitStatus({connected:!0,hostOnline:!!s.hostOnline,error:s.hostOnline?null:"电脑端 Muse Switcher 暂未在线"});return}if(s.type==="error"){const n=typeof s.id=="string"?s.id:"",i=s.message==="host_offline"?"电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联":String(s.message||"中继返回错误");if(n&&this.pending.has(n)){const o=this.pending.get(n);window.clearTimeout(o.timer),this.pending.delete(n),o.reject(new Error(i))}else this.emitStatus({hostOnline:s.message!=="host_offline",error:i});return}if(s.type==="e2ee"&&typeof s.iv=="string"&&typeof s.ct=="string"&&this.cryptoKey)try{const n=be(s.iv),i=be(s.ct),o=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),c=i.buffer.slice(i.byteOffset,i.byteOffset+i.byteLength),a=await crypto.subtle.decrypt({name:"AES-GCM",iv:o},this.cryptoKey,c),d=new TextDecoder().decode(a),p=JSON.parse(d);if(p.id&&this.pending.has(p.id)){const g=this.pending.get(p.id);window.clearTimeout(g.timer),this.pending.delete(p.id),p.ok?g.resolve(p.data):g.reject(new Error(p.error||"桌面端执行失败"))}}catch{}}async rpc(e,s={},n=25e3){const i=performance.now();if(this.cfg.mode==="lan"){const g=new AbortController,f=window.setTimeout(()=>g.abort(),n);try{const w=await fetch(`${this.cfg.hostUrl}/api/rpc`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${this.cfg.token}`},body:JSON.stringify({method:e,params:s}),signal:g.signal});if(window.clearTimeout(f),w.status===401)throw new Error("配对令牌已失效，请在电脑端重新扫码配对");const b=await w.json(),H=Math.round(performance.now()-i);if(!b.ok)throw new Error(b.error||`请求失败 (${w.status})`);return this.emitStatus({connected:!0,hostOnline:!0,latencyMs:H,error:null}),b.data}catch(w){window.clearTimeout(f);const b=w instanceof Error&&w.name==="AbortError"?"请求超时，请检查手机与电脑是否在同一网络":w instanceof Error?w.message:"连接电脑失败";throw this.emitStatus({connected:!1,hostOnline:!1,error:b}),new Error(b)}}if(this.cryptoKey||await this.connect(),!this.ws||this.ws.readyState!==WebSocket.OPEN)throw this.openWebSocket(),new Error("正在连接公网加密中继，请稍候重试…");const o=`m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`,c=new TextEncoder().encode(JSON.stringify({id:o,method:e,params:s})),a=crypto.getRandomValues(new Uint8Array(12)),d=await crypto.subtle.encrypt({name:"AES-GCM",iv:a},this.cryptoKey,c),p={v:1,type:"e2ee",id:o,iv:fe(a),ct:fe(new Uint8Array(d))};return new Promise((g,f)=>{const w=window.setTimeout(()=>{this.pending.delete(o),f(new Error("远程响应超时，请确认电脑端在线"))},n);this.pending.set(o,{resolve:b=>{this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Math.round(performance.now()-i),error:null}),g(b)},reject:f,timer:w}),this.ws.send(JSON.stringify(p))})}destroy(){this.destroyed=!0,this.onWakeBound&&typeof window<"u"&&(window.removeEventListener("online",this.onWakeBound),window.removeEventListener("focus",this.onWakeBound),typeof document<"u"&&document.removeEventListener("visibilitychange",this.onWakeBound),this.onWakeBound=null),this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.pingTimer&&window.clearInterval(this.pingTimer);for(const e of this.pending.values())window.clearTimeout(e.timer),e.reject(new Error("连接已关闭"));this.pending.clear();try{this.ws?.close()}catch{}this.ws=null}}const Be="muse_mobile_last_account_v1",Le="https://github.com/lucaisgrowing/muse-switcher",Re='<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.94c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>';let u=null,$={connected:!1,hostOnline:!1,latencyMs:null,error:null},k=null,v="account_chat",r=null,S=null,E=!1,x=!1,pe=!1,C=!1,N=!1,T=new Map,Q=new Map,ne=new Map,y=null,V="native",D=!1,me=new Map,X=new Map,J=new Map,j=!1,te=null,le=null,ce=null,L="",Y="",R="";function l(t){return String(t??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function Ie(t){const e=String(t||"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"").trim();let s=l(e);return s=s.replace(/```([\s\S]*?)```/g,(n,i)=>`<pre><code>${i.trim()}</code></pre>`),s=s.replace(/`([^`\n]+)`/g,"<code>$1</code>"),s=s.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>"),s=s.replace(/(https?:\/\/[^\s<>"')]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'),s}function m(t,e=2200){te=t,we(),le&&window.clearTimeout(le),le=window.setTimeout(()=>{te=null,we()},e)}function we(){let t=document.getElementById("muse-mobile-toast");if(!te){t?.remove();return}t||(t=document.createElement("div"),t.id="muse-mobile-toast",t.className="toast",document.body.appendChild(t)),t.textContent=te}function K(t){return(t||"M").trim().slice(0,1).toUpperCase()}function Ne(t){try{localStorage.setItem(Be,t)}catch{}}function De(){try{return localStorage.getItem(Be)}catch{return null}}function ge(){return[...k?.accounts??[]].sort((e,s)=>+!!s.pinned-+!!e.pinned)}function W(){const t=ge();if(t.length===0){r=null;return}if(r&&t.some(s=>s.id===r))return;const e=De();if(e&&t.some(s=>s.id===e)){r=e;return}if(k?.activeAccountId&&t.some(s=>s.id===k.activeAccountId)){r=k.activeAccountId;return}r=t[0].id}function G(){return u?$.connected&&$.hostOnline?"ok":$.connected?"warn":"err":""}function ae(t){return t.botState==="needs_auth"?"warn":t.botState==="working"?"working":t.authState==="authenticated"?"ok":t.authState==="logged_out"?"err":""}function ie(t){const e=t.quotaDetail;if(e){const n=e.planUsedPercent??t.quotaPercent??0;return n>=99&&e.extraLabel?{pct:e.extraUsedPercent??0,label:`基础满 · 额外 ${e.extraUsedPercent??0}%`,isExtra:!0}:{pct:n,label:`${e.planLabel||"基础"} ${n}%`,isExtra:!1}}const s=t.quotaPercent??0;return{pct:s,label:t.quotaText||(t.quotaPercent!=null?`已用 ${s}%`:"在线"),isExtra:!1}}function U(t){t.style.height="auto",t.style.height=`${Math.min(118,Math.max(32,t.scrollHeight))}px`}function Te(t){const e=T.get(t.id),s=X.get(t.id),n=[...e?.messages??[]];s&&Date.now()-s.atMs<45e3&&(n.some(g=>g.role==="user"&&g.content.trim()===s.text.trim())||n.push({role:"user",content:s.text}));const i=!!(e?.isGenerating||t.botState==="working"),o=!!(e?.hasPendingApproval||t.botState==="needs_auth"),c=`${t.id}|${i?1:0}|${o?1:0}|${n.length}|${n[n.length-1]?.content.slice(-80)||""}|${e?1:0}`;if(!e&&n.length===0)return{fp:c,isWorking:i,needsApproval:o,html:`
        <div class="skeleton-wrap">
          <div class="skel-bubble" style="width:68%;align-self:flex-start"></div>
          <div class="skel-bubble" style="width:52%;align-self:flex-end"></div>
          <div class="skel-bubble" style="width:76%;align-self:flex-start;height:66px"></div>
        </div>
      `};const a=n.length===0?`<div class="empty-state">
          <div>当前会话暂无消息，直接发一条消息开始吧</div>
          <button class="btn sm" id="btn-sync-history-empty" style="margin-top:12px">↻ 重新同步历史记录</button>
        </div>`:`<div class="history-top-bar">
            <button class="history-pill-btn" id="btn-load-earlier">↑ 加载更早历史</button>
          </div>`+n.map((p,g)=>{const w=(g>0?n[g-1].role:null)!==p.role,b=Array.isArray(p.images)&&p.images.length>0?`<div class="msg-imgs">${p.images.map(Z=>`<img class="msg-img" src="${l(Z)}" alt="" loading="lazy" />`).join("")}</div>`:"",H=p.content?Ie(p.content):"",oe=w?p.role==="assistant"?`<div class="msg-sender">
                    <span class="msg-mini-av">${t.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(K(t.alias))}</span>
                    <span>${l(t.alias)}</span>
                  </div>`:'<div class="msg-sender user-side"><span>我</span></div>':"";return`
            <div class="msg-row ${p.role}">
              ${oe}
              <div class="bubble">${H}${b}</div>
            </div>
          `}).join("");return{fp:c,isWorking:i,needsApproval:o,html:a+(i?`<div class="msg-row assistant">
        <div class="bubble" style="display:inline-flex;align-items:center;gap:9px;color:var(--text-muted)">
          <span class="typing-dots"><i></i><i></i><i></i></span>
          <span style="font-size:13.5px">Muse 正在思考回复…</span>
        </div>
      </div>`:"")}}function Me(t){const e=t?.messages??[],s=e[e.length-1],n=`${t?.id||""}|${e.length}|${s?.status||""}|${s?.content.slice(-80)||""}`;if(e.length===0)return{fp:n,html:'<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>'};const i=e.map(o=>{const c=o.role==="user",a=o.status==="streaming"||o.status==="pending"?'<span class="badge working"><span class="pulse-dot"></span>回复中</span>':o.status==="error"||o.status==="needs_auth"?`<span class="badge err">${o.status==="needs_auth"?"待授权":"失败"}</span>`:"";return`
        <div class="msg-row ${c?"user":"assistant"}">
          ${c?"":`<div class="msg-sender">${l(o.senderName)} ${a}</div>`}
          <div class="bubble">${Ie(o.content||o.error||(o.status==="pending"?"等待响应…":""))}</div>
        </div>
      `}).join("");return{fp:n,html:i}}function A(){const t=u?$.hostOnline?`${u.config.mode==="relay"?"E2EE":"LAN"}${$.latencyMs!=null?` · ${$.latencyMs}ms`:""}`:$.error?"重连中":"连接中":"手机互联";return`
    <div class="brand-bar">
      <div class="brand-bar-left">
        <img class="brand-mini-ico" src="./icon-192.png" alt="" />
        <span class="brand-title">Muse Switcher</span>
      </div>
      <div class="brand-bar-right">
        ${u?`<button class="brand-status-pill ${v==="relay_settings"?"active":""}" id="btn-open-relay-settings" title="Relay 手机互联连接设置" aria-label="Relay 连接设置">
                <span class="conn-dot ${G()}"></span>
                <span id="brand-status-text">${l(t)}</span>
              </button>`:`<span class="brand-status-pill">
                <span class="conn-dot ${G()}"></span>
                <span>${l(t)}</span>
              </span>`}
        <a class="brand-gh-link" href="${Le}" target="_blank" rel="noopener noreferrer" title="Muse Switcher GitHub" aria-label="GitHub 开源仓库">
          ${Re}
        </a>
      </div>
    </div>
  `}function O(){if(!u)return"";const t=k?.groups.length??0,e=v==="account_chat",s=v==="spaces",n=v==="groups"||v==="group_chat",i=v==="account_settings";return`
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
  `}function We(){if(!x)return"";const t=r?k?.accounts.find(i=>i.id===r):null,e=r?Q.get(r):null,s=e?.threads??[],n=e?.newSideChatLabel?`+ ${e.newSideChatLabel.replace(/^\+\s*/,"")}`:"+ 新对话";return`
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
        ${pe&&s.length===0?'<div class="empty-state" style="padding:24px 12px">正在从电脑端同步旁聊列表…</div>':s.length===0?`<div class="empty-state" style="padding:20px 12px">
                  <div>当前账号暂无旁聊，点右上角可新建或刷新</div>
                </div>`:s.map((i,o)=>`
                  <button class="thread-item ${i.active?"active":""}" data-select-thread-idx="${o}" data-thread-href="${l(i.href||"")}" data-thread-label="${l(i.title)}">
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
  `}function Ge(){return`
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
  `}function q(){if(!E)return"";const t=ge();return`
    <div class="switcher-backdrop" id="switcher-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="切换 Muse 账号">
      <div class="sheet-grabber-wrap" id="btn-close-sheet">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span class="conn-dot ${G()}"></span>
          <span>切换 Muse 账号 (${t.length})</span>
        </div>
        <button class="icon-btn" id="btn-sw-refresh" style="width:30px;height:30px" title="同步状态与额度" aria-label="同步状态">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
      ${t.length>0?`<div class="avatar-rail">
              ${t.map(e=>`
                    <button class="avatar-rail-btn ${v==="account_chat"&&r===e.id?"active":""}" data-switch-account="${l(e.id)}">
                      <div class="sw-av-wrap">
                        <div class="avatar lg">${e.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(K(e.alias))}</div>
                        <span class="sw-status-dot ${ae(e)}"></span>
                      </div>
                      <span class="avatar-rail-name">${l(e.alias)}</span>
                    </button>
                  `).join("")}
            </div>`:""}
      <div class="switcher-list">
        ${t.length===0?'<div class="empty-state" style="padding:20px 10px">暂无账号，请先在电脑端添加</div>':t.map(e=>{const s=v==="account_chat"&&r===e.id,n=ie(e),i=e.botState==="needs_auth"?'<span class="badge warn">待授权</span>':e.botState==="working"?'<span class="badge working"><span class="pulse-dot"></span>工作中</span>':"";return`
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
        <button class="sw-foot-btn ${v==="account_settings"?"active":""}" id="btn-sw-acc-settings">⚙️ 账号设置</button>
        <button class="sw-foot-btn ${v==="relay_settings"?"active":""}" id="btn-sw-relay-conn">🔗 Relay 连接</button>
      </div>
    </div>
  `}function Ce(){const t=ge(),e=t.find(i=>i.id===r)||t[0]||null,s=t.some(i=>i.botState==="needs_auth"),n=t.length;return`
    <button class="composer-av-btn" data-open-switcher="1" aria-expanded="${E?"true":"false"}" aria-label="切换 Muse 账号">
      <div class="composer-av-circle">
        ${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(K(e?.alias||"M"))}
      </div>
      ${s?'<span class="composer-av-badge warn">!</span>':n>1?`<span class="composer-av-badge">${n}</span>`:""}
    </button>
  `}function Ke(t){const e=t?k?.accounts.find(d=>d.id===t):null;if(!e)return`
      <header class="app-header">
        ${A()}
        <div class="header-main-row">
          <div class="header-left">
            <span class="conn-dot ${G()}"></span>
            <div>
              <div class="header-title">正在同步账号</div>
              <div class="header-sub">${l($.error||"正在连接电脑端…")}</div>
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
        <div class="empty-state">${k?"电脑端还没有添加 Muse 账号":"正在连接电脑端 Muse Switcher…"}</div>
      </main>
      ${O()}
      ${q()}
    `;const s=Te(e);L=s.fp;const n=k?.quickPrompts??[],i=ie(e),c=!!Q.get(e.id)?.threads?.some(d=>d.unread),a=s.isWorking?"Muse 正在回复…":$.error?$.error:i.label;return`
    <header class="app-header">
      ${A()}
      <div class="header-main-row">
        <button class="icon-btn hamburger-btn" id="btn-open-threads" title="旁聊与会话列表" aria-label="旁聊列表">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="16" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          ${c?'<span class="unread-dot"></span>':""}
        </button>
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(K(e.alias))}</div>
            <span class="sw-status-dot ${ae(e)}"></span>
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${l(e.alias)}</span>
              <svg class="header-chevron ${E?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub" id="chat-header-sub">${l(a)}</div>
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
    ${N&&n.length?`<div class="quick-chips">
            ${n.map(d=>`<button class="chip" data-quick-prompt="${l(d.content)}">${l(d.label)}</button>`).join("")}
          </div>`:""}
    <div class="composer-bar">
      ${Ce()}
      <div class="composer-pill">
        ${n.length?`<button class="composer-inline-btn ${N?"active":""}" id="btn-toggle-prompts" title="快捷指令" aria-label="快捷指令">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>
              </button>`:""}
        <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${l(e.alias)} 发消息…"></textarea>
        <button id="btn-send-chat" class="send-btn" ${j?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${O()}
    ${We()}
    ${q()}
  `}function Fe(t){const e=`<script>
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
</style>`;if(t.spaceIsFullDoc&&t.spaceHtml){let b=t.spaceHtml.replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"");const H='<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />';return/<head[^>]*>/i.test(b)?b=b.replace(/<head([^>]*)>/i,`<head$1>${H}${s}`):b=`${H}${s}${b}`,/<\/body>/i.test(b)?b=b.replace(/<\/body>/i,`${e}</body>`):b+=e,b}const n=(t.spaceCss||"").replace(/<\/style/gi,"<\\/style"),i=(t.spaceHtml||"").replace(/<script\b[\s\S]*?<\/script>/gi,"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,""),o=(t.spaceLinks??[]).filter(b=>/^https?:\/\//i.test(b)).slice(0,16).map(b=>`<link rel="stylesheet" href="${l(b)}" />`).join(`
`),c=/^https?:\/\//i.test(t.spaceBaseUrl||"")?t.spaceBaseUrl:/^https?:\/\//i.test(t.url||"")?t.url:"https://muse.ai/",a=t.spaceHtmlClass?` class="${l(t.spaceHtmlClass)}"`:"",d=t.spaceHtmlTheme?` data-theme="${l(t.spaceHtmlTheme)}"`:"",p=t.spaceHtmlStyle?` style="${l(t.spaceHtmlStyle)}"`:"",f=!t.spaceBg||t.spaceBg==="rgba(0, 0, 0, 0)"||t.spaceBg==="transparent"?"":`background:${t.spaceBg};`,w=t.spaceColor?`color:${t.spaceColor};`:"";return`<!doctype html>
<html${a}${d}${p}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />
<base href="${l(c)}" target="_blank" />
${o}
<style>${n}</style>
${s}
<style>
  html, body { ${f} ${w} }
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
${i}
${e}
</body>
</html>`}function Ve(){const t=r?k?.accounts.find(c=>c.id===r):null;if(y&&y.accountId===r){const c=y,a=c.tabs??[],d=c.items??[],p=c.actions??[],g=c.messages??[],f=(c.spaceHtml||"").trim(),w=/<(?:img|svg|table|canvas|h1|h2|h3|article|section|button)/i.test(f),b=typeof c.visibleTextLen=="number"?c.visibleTextLen:f.replace(/<[^>]+>/g,"").trim().length,H=f.length>=40&&(b>=10||w||!!c.spaceIsFullDoc),oe=!!c.snapshotDataUrl,Z=c.diag?`来源: ${c.diag.source||"main"} · 子帧: ${c.diag.childFrames??0}/${c.diag.iframeCount??0}`:"";return`
      <header class="app-header">
        ${A()}
        <div class="header-main-row">
          <div class="header-left">
            <button class="icon-btn" id="btn-back-spaces-list" aria-label="返回空间列表">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <div style="min-width:0">
              <div class="header-title">${l(c.title)}</div>
              <div class="header-sub">${l(t?.alias||"Muse")} · 空间</div>
            </div>
          </div>
          <div class="header-actions">
            ${c.hasComposer||g.length>0?'<button class="btn sm primary" id="btn-space-open-chat">💬 对话</button>':""}
            <button class="icon-btn" id="btn-refresh-space-detail" title="刷新空间" aria-label="刷新空间">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
          </div>
        </div>
      </header>
      ${H?`<div class="space-full-wrap">
              <iframe id="space-live-iframe" class="space-full-iframe" sandbox="allow-scripts"></iframe>
              ${D||C?'<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>':""}
            </div>`:oe?`<div class="space-full-wrap" style="overflow-y:auto;-webkit-overflow-scrolling:touch">
                <div class="space-snap-stage" id="space-mirror-stage" style="width:100%">
                  <img class="space-mirror-img" id="space-mirror-img" src="${c.snapshotDataUrl}" alt="${l(c.title)}" draggable="false" />
                </div>
                ${D||C?'<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>':""}
              </div>`:`<main class="main-scroll">
                ${a.length>0?`<div class="sub-tabs">
                        ${a.map(B=>`<button class="sub-tab ${B.active?"active":""}" data-open-space-href="${l(B.href||"")}" data-open-space-label="${l(B.label)}">${l(B.label)}</button>`).join("")}
                      </div>`:""}
                ${p.length>0?`<div class="action-pills">
                        ${p.slice(0,6).map(B=>`<button class="chip" data-space-action="${l(B.label)}">${l(B.label)}</button>`).join("")}
                      </div>`:""}
                ${d.length>0?`<div class="spaces-list" style="margin-bottom:12px">
                        ${d.map(B=>`
                          <button class="space-card" data-open-space-href="${l(B.href||"")}" data-open-space-label="${l(B.title)}">
                            <div class="space-card-meta">
                              <div class="space-card-title">${l(B.title)}</div>
                              ${B.subtitle?`<div class="space-card-sub">${l(B.subtitle)}</div>`:""}
                            </div>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>
                          </button>
                        `).join("")}
                      </div>`:""}
                <div class="card">
                  <h2>${l(c.title)}</h2>
                  <p style="margin-bottom:10px">空间内容正在电脑端加载，点击下方重新同步，或先在电脑端打开该空间。</p>
                  ${Z?`<p style="font-size:11px;color:var(--text-muted);margin-bottom:10px">${l(Z)}</p>`:""}
                  <div style="display:flex;gap:8px">
                    <button class="btn primary sm" id="btn-refresh-space-empty" style="flex:1">↻ 重新同步</button>
                    <button class="btn sm" id="btn-spaces-focus-desktop" style="flex:1">🖥️ 电脑端显示</button>
                  </div>
                </div>
              </main>`}
      ${O()}
      ${q()}
    `}const e=r?ne.get(r):null,s=r?Q.get(r)?.spaces??[]:[],n=e?.items&&e.items.length>0?e.items.filter(c=>!c.isToggle&&c.title&&c.title.length>=2).slice(0,24).map((c,a)=>({id:c.href||`sp_item_${a}`,title:c.title,preview:c.subtitle||"",href:c.href||""})):[],i=(e?.spaces&&e.spaces.length>0?e.spaces:s.length>0?s:n)??[],o=e?.newSpaceLabel||"";return`
    <header class="app-header">
      ${A()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t?.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(K(t?.alias||"M"))}</div>
            ${t?`<span class="sw-status-dot ${ae(t)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">空间 · ${l(t?.alias||"Muse")}</span>
              <svg class="header-chevron ${E?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub">${i.length>0?`共 ${i.length} 个空间 · 点击同步网页`:"同步当前账号的 Muse 空间"}</div>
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
      ${C&&i.length===0?`<div class="skeleton-wrap">
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
            </div>`:i.length>0?`<div class="spaces-list">
                ${i.map(c=>`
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
                <h2>${l(t?.alias||"当前账号")} · 空间</h2>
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
    ${O()}
    ${q()}
  `}function ze(){const t=k?.groups??[];return`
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
    ${O()}
    ${q()}
  `}function Je(t){const e=J.get(t)||k?.groups.find(i=>i.id===t),s=Me(e);Y=s.fp;const n=e?.members??[];return`
    <header class="app-header">
      ${A()}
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
      ${Ce()}
      <div class="composer-pill">
        <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
        <button id="btn-send-group" class="send-btn" ${j?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${O()}
    ${q()}
  `}function Ye(){const t=r?k?.accounts.find(a=>a.id===r):null,e=t?.quotaDetail,s=t?ie(t):null,n=me.get(`${r||""}:settings`),i=n?.tabs??[],o=n?.items??[],c=n?.actions??[];return`
    <header class="app-header">
      ${A()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t?.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(K(t?.alias||"M"))}</div>
            ${t?`<span class="sw-status-dot ${ae(t)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${l(t?.alias||"Muse")} · 账号设置</span>
              <svg class="header-chevron ${E?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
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
                ${i.map(a=>`<button class="sub-tab ${a.active?"active":""}" data-open-settings-href="${l(a.href||"")}" data-open-settings-label="${l(a.label)}">${l(a.label)}</button>`).join("")}
              </div>`:""}
        ${c.length>0?`<div class="action-pills">
                ${c.slice(0,6).map(a=>`<button class="chip" data-open-settings-label="${l(a.label)}">${l(a.label)}</button>`).join("")}
              </div>`:""}
        ${C&&!n?`<div class="skeleton-wrap">
                <div class="skel-bubble" style="width:100%;height:54px"></div>
                <div class="skel-bubble" style="width:100%;height:54px"></div>
              </div>`:o.length>0?`<div class="spaces-list">
                  ${o.slice(0,20).map(a=>`
                    <button class="space-card" data-open-settings-href="${l(a.href||"")}" data-open-settings-label="${l(a.title)}">
                      <div class="space-card-meta">
                        <div class="space-card-title">${l(a.title)}</div>
                        ${a.subtitle?`<div class="space-card-sub">${l(a.subtitle)}</div>`:""}
                      </div>
                      ${a.isToggle?`<span class="badge ${a.checked?"ok":""}">${a.checked?"已开启":"已关闭"}</span>`:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>'}
                    </button>
                  `).join("")}
                </div>`:n?.summaryText?`<div class="summary-pre">${l(n.summaryText)}</div>`:'<p style="margin-bottom:0">暂未读取到该账号的网页设置项，请点右上角 ↻ 重试或点上方「电脑端显示」直接查看。</p>'}
      </div>
    </main>
    ${O()}
    ${q()}
  `}function Qe(){const t=u?.config;return`
    <header class="app-header">
      ${A()}
      <div class="header-main-row">
        <div class="header-left">
          <button class="icon-btn" id="btn-back-from-relay" aria-label="返回">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <div>
            <div class="header-title">Muse Relay 互联设置</div>
            <div class="header-sub">${$.hostOnline?"电脑端在线":$.error||"等待连接"}</div>
          </div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>手机互联连接状态</h2>
        <div class="kv-row"><span>连接方式</span><span>${t?.mode==="relay"?"公网端到端加密 Relay":"局域网 / Tailscale 直连"}</span></div>
        <div class="kv-row"><span>目标地址</span><span>${l(t?.mode==="relay"?t.relayUrl:t?.hostUrl||"-")}</span></div>
        <div class="kv-row"><span>电脑端主机</span><span>${l(k?.hostName||"-")} (${l(k?.platform||"-")})</span></div>
        <div class="kv-row"><span>桌面端版本</span><span>${k?.appVersion?`v${l(k.appVersion)}`:"-"}</span></div>
        <div class="kv-row"><span>往返延迟</span><span>${$.latencyMs!=null?`${$.latencyMs} ms`:"-"}</span></div>
        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button id="btn-copy-pair-url" class="btn" style="flex:1">复制配对链接</button>
          <button id="btn-reconnect" class="btn primary" style="flex:1">重新连接</button>
          <button id="btn-unpair" class="btn danger" style="flex:1">解除配对</button>
        </div>
      </div>
      <div class="card">
        <h2>关于 Muse Switcher</h2>
        <p style="margin-bottom:0">• <strong>iPhone Safari</strong>：点底部「分享」→「添加到主屏幕」，即可全屏秒开并记住配对。<br/>• <strong>开源项目</strong>：<a href="${Le}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600">github.com/lucaisgrowing/muse-switcher</a></p>
      </div>
    </main>
    ${O()}
    ${q()}
  `}function re(t){if(v!=="account_chat"||r!==t)return!1;const e=k?.accounts.find(a=>a.id===t),s=document.getElementById("chat-messages-scroll");if(!e||!s)return!1;const n=Te(e);if(n.fp===L)return!0;const i=s.scrollHeight-s.scrollTop-s.clientHeight<120;L=n.fp,s.innerHTML=n.html,Ae(),i&&(s.scrollTop=s.scrollHeight);const o=document.getElementById("chat-header-sub");if(o){const a=ie(e);o.textContent=n.isWorking?"Muse 正在回复…":`${a.label}${$.latencyMs!=null?` · ${$.latencyMs}ms`:""}`}const c=document.getElementById("approval-banner-slot");return c&&(c.innerHTML=n.needsApproval?`<div class="approval-banner">
          <span>⚠️ 该账号有待确认的工具授权</span>
          <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
        </div>`:"",document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void _e())),!0}function Ze(t){if(v!=="group_chat"||S!==t)return!1;const e=document.getElementById("chat-messages-scroll");if(!e)return!1;const s=J.get(t)||k?.groups.find(o=>o.id===t),n=Me(s);if(n.fp===Y)return!0;const i=e.scrollHeight-e.scrollTop-e.clientHeight<120;return Y=n.fp,e.innerHTML=n.html,i&&(e.scrollTop=e.scrollHeight),!0}function h(t=!1){const e=document.getElementById("app");if(!e)return;const s=document.activeElement,n=s?.id||"",i=s&&(n==="chat-input"||n==="group-input"||n==="pair-url-input")?s.value:null;if(u?v==="group_chat"&&S?e.innerHTML=Je(S):v==="groups"?e.innerHTML=ze():v==="spaces"?(W(),e.innerHTML=Ve()):v==="account_settings"?(W(),e.innerHTML=Ye()):v==="relay_settings"?e.innerHTML=Qe():(W(),e.innerHTML=Ke(r)):e.innerHTML=Ge(),i!==null&&n){const c=document.getElementById(n);c&&(c.value=i,c instanceof HTMLTextAreaElement&&U(c),c.focus())}const o=document.getElementById("chat-messages-scroll");o&&t&&(o.scrollTop=o.scrollHeight),tt()}async function _(t=!0){if(u)try{const e=r,s=await u.rpc("relay.snapshot"),n=JSON.stringify({a:s.accounts.map(o=>[o.id,o.alias,o.authState,o.botState,o.quotaPercent,o.quotaText]),g:s.groups.map(o=>[o.id,o.messageCount])});k=s,W();const i=!e&&!!r;i||!E&&n!==R&&v!=="account_chat"?(R=n,h(i)):n!==R&&(R=n,r&&!re(r)&&!E&&h(!1)),v==="account_chat"&&r&&(!T.has(r)||r!==e)&&I(r,!0)}catch(e){t||m(e instanceof Error?e.message:"刷新失败")}}async function I(t,e=!0){if(u)try{const s=T.has(t),n=await u.rpc("relay.getChat",{accountId:t});if(T.set(t,n),v==="account_chat"&&r===t){if(!re(t))h(!s);else if(!s){const i=document.getElementById("chat-messages-scroll");i&&(i.scrollTop=i.scrollHeight)}}}catch(s){e||m(s instanceof Error?s.message:"读取对话失败")}}async function ee(t,e=!0){if(u)try{const s=J.has(t),n=await u.rpc("relay.getGroup",{groupId:t});J.set(t,n),v==="group_chat"&&S===t&&(Ze(t)||h(!s))}catch(s){e||m(s instanceof Error?s.message:"读取群聊失败")}}function Xe(){ce&&window.clearInterval(ce);let t=0;ce=window.setInterval(()=>{!u||document.hidden||(t+=1,v==="account_chat"&&r?(I(r,!0),t%4===0&&_(!0)):v==="group_chat"&&S?ee(S,!0):_(!0))},2400)}async function he(t){xe(t),u?.destroy(),u=new Pe(t,e=>{$=e;const s=document.getElementById("brand-status-text"),n=document.getElementById("btn-open-relay-settings");if(s&&n){const i=e.hostOnline?`${t.mode==="relay"?"E2EE":"LAN"}${e.latencyMs!=null?` · ${e.latencyMs}ms`:""}`:e.error?"重连中":"连接中";s.textContent=i;const o=n.querySelector(".conn-dot");o&&(o.className=`conn-dot ${G()}`)}else{const i=document.querySelector(".conn-dot");i&&(i.className=`conn-dot ${G()}`)}}),h(!1),await u.connect(),t.mode==="relay"?window.setTimeout(()=>void _(!0),450):await _(!1),Xe()}function de(t){if(r=t,Ne(t),E=!1,x=!1,N=!1,y=null,v==="spaces"){h(!1),se(t,!1);return}if(v==="account_settings"){h(!1),z(t,"settings",!1,{targetBucket:"settings"});return}v="account_chat",L="",h(!0),I(t,!1)}async function ye(t,e=!0){if(u){pe=!0,x&&h(!1);try{const s=await u.rpc("relay.listThreads",{accountId:t},18e3);Q.set(t,s),Array.isArray(s.spaces)&&s.spaces.length>0&&ne.set(t,{accountId:t,title:"空间",url:s.url,spaces:s.spaces,navTabs:s.navTabs,newSpaceLabel:s.newSpaceLabel})}catch(s){e||m(s instanceof Error?s.message:"同步旁聊列表失败")}finally{pe=!1,(x||v==="account_chat")&&h(!1)}}}async function se(t,e=!0){if(u){C=!0,v==="spaces"&&h(!1);try{const s=await u.rpc("relay.listSpaces",{accountId:t},2e4);ne.set(t,s)}catch(s){e||m(s instanceof Error?s.message:"同步空间列表失败")}finally{C=!1,v==="spaces"&&h(!1)}}}async function F(t,e){if(!u||!r)return;const s=r;C=!0,V="native",m(e?`正在打开「${e}」…`:"正在同步当前空间…",1600),y&&h(!1);try{const n=await u.rpc("relay.openSpace",{accountId:s,href:t||void 0,label:e||void 0,wantSnapshot:!1},3e4);y=n,n.messages&&n.messages.length>0&&T.set(s,{accountId:s,title:n.title,url:n.url,isGenerating:!!n.isGenerating,hasPendingApproval:!1,messages:n.messages})}catch(n){m(n instanceof Error?n.message:"打开空间失败")}finally{C=!1,h(!1)}}async function P(t,e){if(!u||!r||!y||D)return;const s=r,n=y.title,i=y.cropRect||void 0;D=!0,h(!1);try{const o=await u.rpc("relay.interactSpace",{accountId:s,action:t,title:n,cropRect:i,rx:e?.rx,ry:e?.ry,deltaY:e?.deltaY,actId:e?.actId,label:e?.label,wantSnapshot:e?.wantSnapshot??(V==="snapshot"||t==="snapshot")},26e3);y=o,o.messages&&o.messages.length>0&&T.set(s,{accountId:s,title:o.title,url:o.url,isGenerating:!!o.isGenerating,hasPendingApproval:!1,messages:o.messages})}catch(o){m(o instanceof Error?o.message:"同步网页操作失败")}finally{D=!1,h(!1)}}async function ue(t,e){if(!u||!r)return;const s=r;x=!1,v="account_chat",m(`正在切换到「${e||"会话"}」…`,1400),h(!1);try{const n=await u.rpc("relay.selectThread",{accountId:s,href:t||void 0,label:e||void 0},22e3);T.set(s,n),L="",r===s&&v==="account_chat"&&h(!0)}catch(n){m(n instanceof Error?n.message:"切换旁聊失败")}}async function z(t,e,s=!0,n){if(u){C=!0,(v==="spaces"||v==="account_settings")&&h(!1);try{const i=await u.rpc("relay.navigateSection",{accountId:t,section:e,url:n?.url,clickLabel:n?.clickLabel},22e3),o=n?.targetBucket??(e==="settings"||v==="account_settings"?"settings":"spaces");me.set(`${t}:${o}`,i)}catch(i){s||m(i instanceof Error?i.message:"读取页面失败")}finally{C=!1,h(!1)}}}function M(t){if(E=!1,x=!1,N=!1,t==="groups"){v="groups",S=null,h(!1),_(!0);return}if(t==="spaces"){W(),y=null,v="spaces",h(!1),r&&se(r,!1);return}if(t==="account_settings"){W(),v="account_settings",h(!1),r&&z(r,"settings",!1,{targetBucket:"settings"});return}if(t==="relay_settings"){v="relay_settings",h(!1);return}if(W(),v="account_chat",L="",h(!0),r){const e=r;u?.rpc("relay.navigateSection",{accountId:e,section:"chat"}).catch(()=>{}),I(e,!0)}}async function _e(){if(!(!r||!u))try{await u.rpc("relay.approvePending",{accountId:r}),m("已发送允许指令"),window.setTimeout(()=>r&&void I(r,!0),900)}catch(t){m(t instanceof Error?t.message:"授权操作失败")}}async function et(){if(!r||!u)return;const t=r,e=document.getElementById("btn-load-earlier");e&&(e.disabled=!0,e.textContent="正在加载更早历史…");try{const s=await u.rpc("relay.loadEarlierChat",{accountId:t},2e4);T.set(t,s),v==="account_chat"&&r===t&&(L="",re(t))}catch(s){m(s instanceof Error?s.message:"加载更早历史失败"),e&&(e.disabled=!1,e.textContent="↑ 加载更早历史")}}function Ae(){document.getElementById("btn-load-earlier")?.addEventListener("click",()=>void et()),document.getElementById("btn-sync-history-empty")?.addEventListener("click",()=>{r&&(m("正在同步当前账号历史记录…",1600),L="",I(r,!1))})}function tt(){Ae(),document.getElementById("btn-pair-submit")?.addEventListener("click",()=>{const a=document.getElementById("pair-url-input")?.value||"",d=$e(a,window.location.origin);if(!d){/^wss?:\/\//i.test(a.trim())||a.includes(".workers.dev")?m("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴",4e3):m("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接",3200);return}Se(d),he(d),m("配对成功，正在连接电脑端…")}),document.querySelectorAll("[data-open-switcher]").forEach(a=>{a.addEventListener("click",()=>{x=!1,E=!E,h(!1)})}),document.getElementById("btn-open-threads")?.addEventListener("click",()=>{E=!1,x=!x,h(!1),x&&r&&ye(r,!1)}),document.getElementById("threads-backdrop")?.addEventListener("click",()=>{x=!1,h(!1)}),document.getElementById("btn-close-threads")?.addEventListener("click",()=>{x=!1,h(!1)}),document.getElementById("btn-drawer-refresh-threads")?.addEventListener("click",()=>{r&&ye(r,!1)}),document.getElementById("btn-open-relay-settings")?.addEventListener("click",()=>{M("relay_settings")}),document.getElementById("btn-back-from-relay")?.addEventListener("click",()=>{M("account_chat")}),document.getElementById("btn-drawer-new-chat")?.addEventListener("click",async a=>{if(!r||!u)return;const d=a.currentTarget?.dataset.newSideLabel||"";x=!1;try{d?(await ue("",d),m("已发起新旁聊")):(await u.rpc("relay.newChat",{accountId:r}),T.delete(r),X.delete(r),L="",m("已开启新对话"),h(!0),window.setTimeout(()=>r&&void I(r,!0),1200))}catch(p){m(p instanceof Error?p.message:"开启新对话失败")}}),document.querySelectorAll("[data-select-thread-idx]").forEach(a=>{a.addEventListener("click",()=>{ue(a.dataset.threadHref||"",a.dataset.threadLabel||"")})}),document.querySelectorAll("[data-open-muse-nav-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!r)return;const d=a.dataset.openMuseNavHref||"",p=a.dataset.openMuseNavLabel||"";x=!1,/spaces|空间/i.test(d+" "+p)?M("spaces"):/settings|设置/i.test(d+" "+p)?M("account_settings"):(v="spaces",h(!1),await z(r,"openItem",!1,{url:d,clickLabel:p,targetBucket:"spaces"}))})}),document.getElementById("btn-drawer-go-main")?.addEventListener("click",()=>{ue("https://muse.ai/","主对话")}),document.getElementById("btn-drawer-go-spaces")?.addEventListener("click",()=>M("spaces")),document.getElementById("btn-drawer-go-acc-settings")?.addEventListener("click",()=>M("account_settings")),document.querySelectorAll("[data-nav-tab]").forEach(a=>{a.addEventListener("click",()=>{const d=a.dataset.navTab;d&&M(d)})}),document.getElementById("btn-refresh-spaces")?.addEventListener("click",()=>{r&&se(r,!1)}),document.getElementById("btn-spaces-reload")?.addEventListener("click",()=>{r&&se(r,!1)}),document.getElementById("btn-spaces-live-current")?.addEventListener("click",()=>{F("","")}),document.getElementById("btn-new-space")?.addEventListener("click",a=>{const d=a.currentTarget?.dataset.newSpaceLabel||"新建空间";F("",d)}),document.getElementById("btn-back-spaces-list")?.addEventListener("click",()=>{y=null,h(!1)}),document.getElementById("btn-refresh-space-detail")?.addEventListener("click",()=>{y&&P("refresh")}),document.getElementById("btn-refresh-space-empty")?.addEventListener("click",()=>{y&&F(y.url||"",y.title||"")}),document.getElementById("btn-toggle-space-view")?.addEventListener("click",()=>{y&&(V==="snapshot"?(V="native",h(!1)):(V="snapshot",y.snapshotDataUrl?h(!1):P("snapshot",{wantSnapshot:!0})))});const t=document.getElementById("space-live-iframe");t&&y&&y.spaceHtml&&(t.srcdoc=Fe(y)),document.getElementById("btn-space-snap-refresh")?.addEventListener("click",()=>{P("snapshot",{wantSnapshot:!0})}),document.getElementById("btn-space-scroll-up")?.addEventListener("click",()=>{P("scroll",{deltaY:-440,wantSnapshot:!0})}),document.getElementById("btn-space-scroll-down")?.addEventListener("click",()=>{P("scroll",{deltaY:440,wantSnapshot:!0})}),document.getElementById("space-mirror-stage")?.addEventListener("click",a=>{if(D)return;const d=a.currentTarget,p=document.getElementById("space-mirror-img");if(!d||!p)return;const g=p.getBoundingClientRect();if(g.width<20||g.height<20)return;const f=Math.max(0,Math.min(1,(a.clientX-g.left)/g.width)),w=Math.max(0,Math.min(1,(a.clientY-g.top)/g.height)),b=document.createElement("span");b.className="space-tap-dot",b.style.left=`${f*100}%`,b.style.top=`${w*100}%`,d.appendChild(b),window.setTimeout(()=>b.remove(),480),P("tap",{rx:f,ry:w,wantSnapshot:!0})}),document.getElementById("btn-space-open-chat")?.addEventListener("click",()=>{v="account_chat",L="",h(!0),r&&I(r,!0)}),document.getElementById("btn-spaces-focus-desktop")?.addEventListener("click",async()=>{!r||!u||(await u.rpc("relay.navigateSection",{accountId:r,section:"focusDesktop"}),m("已在电脑端切到该账号前台"))}),document.querySelectorAll("[data-open-space-label]").forEach(a=>{a.addEventListener("click",()=>{F(a.dataset.openSpaceHref||"",a.dataset.openSpaceLabel||"")})}),document.querySelectorAll("[data-space-action]").forEach(a=>{a.addEventListener("click",()=>{F("",a.dataset.spaceAction||"")})}),document.getElementById("btn-set-refresh-quota")?.addEventListener("click",async()=>{m("正在同步全部账号额度…",1400);try{await u?.rpc("relay.refreshQuota",{})}catch{}R="",await _(!1),h(!1)}),document.getElementById("btn-set-reload-web")?.addEventListener("click",async()=>{!r||!u||(m("正在刷新该账号的 Muse 网页…",1500),await u.rpc("relay.navigateSection",{accountId:r,section:"reload"}),m("网页已刷新"))}),document.getElementById("btn-set-open-muse-settings")?.addEventListener("click",()=>{r&&(m("正在同步该账号的 Muse 网页设置…",1500),z(r,"settings",!1,{targetBucket:"settings"}))}),document.getElementById("btn-set-focus-desktop")?.addEventListener("click",async()=>{!r||!u||(await u.rpc("relay.navigateSection",{accountId:r,section:"focusDesktop"}),m("已在电脑端切到该账号前台"))}),document.getElementById("btn-set-go-chat")?.addEventListener("click",()=>M("account_chat")),document.querySelectorAll("[data-open-settings-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!r)return;const d=a.dataset.openSettingsHref||"",p=a.dataset.openSettingsLabel||"";m(`正在同步「${p}」…`,1400),await z(r,"openItem",!1,{url:d,clickLabel:p,targetBucket:"settings"})})}),document.getElementById("switcher-backdrop")?.addEventListener("click",()=>{E=!1,h(!1)}),document.getElementById("btn-close-sheet")?.addEventListener("click",()=>{E=!1,h(!1)}),document.querySelectorAll("[data-switch-account]").forEach(a=>{a.addEventListener("click",()=>{const d=a.dataset.switchAccount;d&&de(d)})}),document.getElementById("btn-sw-refresh")?.addEventListener("click",async()=>{m("正在同步全部账号状态…",1200);try{await u?.rpc("relay.refreshQuota",{})}catch{}R="",await _(!1),h(!1)}),document.getElementById("btn-sw-best")?.addEventListener("click",async()=>{if(u){E=!1;try{const a=await u.rpc("relay.switchBest",{handoff:!1});a?.accountId&&(m(`已切至最充裕号：${a.alias||""}`),de(a.accountId))}catch(a){m(a instanceof Error?a.message:"切换失败")}}}),document.getElementById("btn-sw-acc-settings")?.addEventListener("click",()=>M("account_settings")),document.getElementById("btn-sw-relay-conn")?.addEventListener("click",()=>M("relay_settings")),document.getElementById("btn-refresh-snapshot")?.addEventListener("click",async()=>{m("正在同步电脑端状态…",1200),R="",await _(!1),h(!1)}),document.querySelectorAll("[data-open-group]").forEach(a=>{a.addEventListener("click",()=>{const d=a.dataset.openGroup;d&&(S=d,v="group_chat",Y="",h(!0),ee(d,!1))})}),document.getElementById("btn-back-groups")?.addEventListener("click",()=>{S=null,v="groups",h(!1),_(!0)}),document.getElementById("btn-refresh-chat")?.addEventListener("click",()=>{r&&(L="",I(r,!1))}),document.getElementById("btn-refresh-group")?.addEventListener("click",()=>{S&&(Y="",ee(S,!1))}),document.getElementById("btn-new-chat")?.addEventListener("click",async()=>{if(!(!r||!u))try{await u.rpc("relay.newChat",{accountId:r}),T.delete(r),X.delete(r),L="",m("已开启新对话"),h(!0),window.setTimeout(()=>r&&void I(r,!0),1200)}catch(a){m(a instanceof Error?a.message:"开启新对话失败")}}),document.getElementById("btn-handoff-chat")?.addEventListener("click",async()=>{if(!(!r||!u)){m("正在提取上下文并切换最充裕号…");try{const a=await u.rpc("relay.switchBest",{currentAccountId:r,handoff:!0});a?.accountId&&(m(`已续聊切换至 ${a.alias||"最充裕号"}`),de(a.accountId))}catch(a){m(a instanceof Error?a.message:"跨号续聊失败")}}}),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void _e()),document.getElementById("btn-toggle-prompts")?.addEventListener("click",()=>{N=!N,h(!1)}),document.querySelectorAll("[data-quick-prompt]").forEach(a=>{a.addEventListener("click",()=>{const d=document.getElementById("chat-input");if(!d)return;d.value=a.dataset.quickPrompt||"",U(d),N=!1,h(!1);const p=document.getElementById("chat-input");p&&(p.value=a.dataset.quickPrompt||"",U(p),p.focus())})}),document.querySelectorAll("[data-mention]").forEach(a=>{a.addEventListener("click",()=>{const d=document.getElementById("group-input");if(!d)return;const p=a.dataset.mention||"";d.value=d.value?`${d.value.trimEnd()} ${p}`:p,U(d),d.focus()})});const e=document.getElementById("chat-input");e?.addEventListener("input",()=>U(e));const s=document.getElementById("group-input");s?.addEventListener("input",()=>U(s));const n=document.getElementById("app"),i=a=>{n?.classList.toggle("kb-open",a)};e?.addEventListener("focus",()=>i(!0)),e?.addEventListener("blur",()=>window.setTimeout(()=>i(!1),120)),s?.addEventListener("focus",()=>i(!0)),s?.addEventListener("blur",()=>window.setTimeout(()=>i(!1),120));const o=async()=>{const a=document.getElementById("chat-input");if(!a||!r||!u||j)return;const d=a.value.trim();if(!d)return;const p=r;j=!0,a.value="",U(a),X.set(p,{text:d,atMs:Date.now()}),re(p);const g=document.getElementById("btn-send-chat");g&&(g.disabled=!0);try{await u.rpc("relay.sendChat",{accountId:p,text:d},35e3),window.setTimeout(()=>r===p&&void I(p,!0),900)}catch(f){m(f instanceof Error?f.message:"发送失败")}finally{j=!1;const f=document.getElementById("btn-send-chat");f&&(f.disabled=!1)}};document.getElementById("btn-send-chat")?.addEventListener("click",()=>void o()),e?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),o())});const c=async()=>{const a=document.getElementById("group-input");if(!a||!S||!u||j)return;const d=a.value.trim();if(!d)return;const p=S;j=!0,a.value="",U(a);const g=document.getElementById("btn-send-group");g&&(g.disabled=!0);try{await u.rpc("relay.sendGroup",{groupId:p,text:d},35e3),await ee(p,!0)}catch(f){m(f instanceof Error?f.message:"群聊发送失败")}finally{j=!1;const f=document.getElementById("btn-send-group");f&&(f.disabled=!1)}};document.getElementById("btn-send-group")?.addEventListener("click",()=>void c()),s?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),c())}),document.getElementById("btn-copy-pair-url")?.addEventListener("click",async()=>{if(!u)return;const a=je(u.config);try{await navigator.clipboard.writeText(a),m("已复制完整配对链接，可在 Safari 直接打开")}catch{m("请直接复制浏览器地址栏链接即可",2800)}}),document.getElementById("btn-reconnect")?.addEventListener("click",()=>{u&&(he(u.config),m("正在重新连接…"))}),document.getElementById("btn-unpair")?.addEventListener("click",()=>{u?.destroy(),u=null,k=null,T.clear(),Q.clear(),ne.clear(),y=null,me.clear(),J.clear(),r=null,S=null,E=!1,x=!1,Oe(),m("已解除配对"),h(!1)})}window.addEventListener("message",t=>{const e=t.data;!e||e.type!=="__muse_phone_space_act__"||v!=="spaces"||!y||D||P("clickAct",{actId:typeof e.actId=="string"?e.actId:"",label:typeof e.label=="string"?e.label:"",wantSnapshot:!1})});"serviceWorker"in navigator&&window.location.protocol!=="file:"&&window.addEventListener("load",()=>{navigator.serviceWorker.register("./sw.js").catch(()=>{})});const st=qe(),ke=st||Ue();ke?he(ke):h(!1);
