(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))n(i);new MutationObserver(i=>{for(const o of i)if(o.type==="childList")for(const l of o.addedNodes)l.tagName==="LINK"&&l.rel==="modulepreload"&&n(l)}).observe(document,{childList:!0,subtree:!0});function s(i){const o={};return i.integrity&&(o.integrity=i.integrity),i.referrerPolicy&&(o.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?o.credentials="include":i.crossOrigin==="anonymous"?o.credentials="omit":o.credentials="same-origin",o}function n(i){if(i.ep)return;i.ep=!0;const o=s(i);fetch(i.href,o)}})();const Te="muse_mobile_relay_conn_v1";function Ze(e){const t=e.length%4===0?"":"=".repeat(4-e.length%4),s=(e+t).replace(/-/g,"+").replace(/_/g,"/"),n=atob(s),i=new Uint8Array(n.length);for(let o=0;o<n.length;o++)i[o]=n.charCodeAt(o);return i}function Ae(e){let t="";for(let s=0;s<e.length;s++)t+=String.fromCharCode(e[s]);return btoa(t)}function Ue(e){const t=atob(e),s=new Uint8Array(t.length);for(let n=0;n<t.length;n++)s[n]=t.charCodeAt(n);return s}function Pe(e,t){const s=(e||"").trim();if(!s)return null;let n="",i=t||"";if(s.includes("#")){const w=s.indexOf("#"),g=s.slice(0,w);if(n=s.slice(w+1),/^https?:\/\//i.test(g))try{i=new URL(g).origin}catch{}}else if(s.includes("?")){const w=s.indexOf("?"),g=s.slice(0,w);if(n=s.slice(w+1),/^https?:\/\//i.test(g))try{i=new URL(g).origin}catch{}}else if(s.includes("="))n=s;else return null;const o=new URLSearchParams(n),l=(o.get("relay")||"").trim(),u=(o.get("room")||"").trim(),a=(o.get("key")||"").trim();if(l&&u&&a&&/^(?:https?|wss?):\/\//i.test(l))return{mode:"relay",relayUrl:l.replace(/\/+$/,""),roomId:u,e2eeKey:a};const d=(o.get("pair")||o.get("token")||"").trim(),h=(o.get("host")||i||"").trim().replace(/\/+$/,"");return d&&h&&/^https?:\/\//i.test(h)?{mode:"lan",hostUrl:h,token:d}:null}function et(){try{const e=localStorage.getItem(Te);if(!e)return null;const t=JSON.parse(e);if(t&&t.mode==="lan"&&t.hostUrl&&t.token||t&&t.mode==="relay"&&t.relayUrl&&t.roomId&&t.e2eeKey)return t}catch{}return null}function tt(e){return e.mode==="relay"?`#relay=${encodeURIComponent(e.relayUrl)}&room=${encodeURIComponent(e.roomId)}&key=${encodeURIComponent(e.e2eeKey)}`:typeof window<"u"&&window.location.origin===e.hostUrl?`#pair=${encodeURIComponent(e.token)}`:`#host=${encodeURIComponent(e.hostUrl)}&pair=${encodeURIComponent(e.token)}`}function st(e){return`${typeof window<"u"?`${window.location.origin}${window.location.pathname}`:"https://museswitcher.org/mobile/"}${tt(e)}`}function Ne(e){try{window.location.hash&&window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}`)}catch{}}function We(e){try{localStorage.setItem(Te,JSON.stringify(e))}catch{}Ne()}function nt(){try{localStorage.removeItem(Te)}catch{}try{window.history.replaceState(null,"",window.location.pathname+window.location.search)}catch{}}function at(){const e=window.location.hash||"";if(!e||e.length<4)return null;const t=Pe(window.location.href,window.location.origin);return t&&We(t),t}class it{constructor(t,s){this.ws=null,this.cryptoKey=null,this.pending=new Map,this.reconnectTimer=null,this.pingTimer=null,this.lastRxAt=0,this.onWakeBound=null,this.destroyed=!1,this.status={connected:!1,hostOnline:!1,latencyMs:null,error:null},this.cfg=t,this.onStatusChange=s}get config(){return this.cfg}emitStatus(t){this.status={...this.status,...t},this.onStatusChange(this.status)}async connect(){if(this.cfg.mode==="lan"){this.emitStatus({connected:!0,hostOnline:!0,error:null});return}if(!this.cryptoKey){let t;try{t=Ze(this.cfg.e2eeKey)}catch{this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效，请重新扫码配对"});return}if(t.length!==32){this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效（需 32 字节）"});return}const s=t.buffer.slice(t.byteOffset,t.byteOffset+t.byteLength);this.cryptoKey=await crypto.subtle.importKey("raw",s,"AES-GCM",!1,["encrypt","decrypt"])}this.attachWakeListeners(),this.openWebSocket()}attachWakeListeners(){this.onWakeBound||typeof window>"u"||(this.onWakeBound=()=>{if(this.destroyed||this.cfg.mode!=="relay"||typeof document<"u"&&document.visibilityState==="hidden")return;const t=this.lastRxAt>0&&Date.now()-this.lastRxAt>2e4;if(!this.ws||this.ws.readyState!==WebSocket.OPEN||t)this.forceReconnect();else try{this.ws.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}},window.addEventListener("online",this.onWakeBound),window.addEventListener("focus",this.onWakeBound),typeof document<"u"&&document.addEventListener("visibilitychange",this.onWakeBound))}forceReconnect(){if(this.destroyed||this.cfg.mode!=="relay")return;this.reconnectTimer&&(window.clearTimeout(this.reconnectTimer),this.reconnectTimer=null),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null);const t=this.ws;if(this.ws=null,t){t.onclose=null,t.onerror=null,t.onmessage=null;try{t.close()}catch{}}this.openWebSocket()}openWebSocket(){if(this.destroyed||this.cfg.mode!=="relay"||this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const s=`${this.cfg.relayUrl.replace(/^http:\/\//i,"ws://").replace(/^https:\/\//i,"wss://")}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;try{const n=new WebSocket(s);this.ws=n,this.lastRxAt=Date.now(),n.onopen=()=>{this.ws===n&&(this.lastRxAt=Date.now(),this.emitStatus({connected:!0,error:null}),this.pingTimer&&window.clearInterval(this.pingTimer),this.pingTimer=window.setInterval(()=>{if(!(this.ws!==n||n.readyState!==WebSocket.OPEN)){if(Date.now()-this.lastRxAt>34e3){this.forceReconnect();return}try{n.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}}},15e3))},n.onmessage=i=>{this.ws===n&&(this.lastRxAt=Date.now(),this.handleWsMessage(String(i.data||"")))},n.onerror=()=>{this.ws===n&&this.emitStatus({error:"中继连接异常，正在重试…"})},n.onclose=()=>{this.ws===n&&(this.ws=null,this.emitStatus({connected:!1,hostOnline:!1}),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null),this.destroyed||(this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.reconnectTimer=window.setTimeout(()=>this.openWebSocket(),2200)))}}catch(n){this.emitStatus({connected:!1,hostOnline:!1,error:n instanceof Error?n.message:"无法建立 WebSocket 连接"})}}async handleWsMessage(t){let s;try{s=JSON.parse(t)}catch{return}if(s.type==="presence"||s.type==="pong"){this.emitStatus({connected:!0,hostOnline:!!s.hostOnline,error:s.hostOnline?null:"电脑端 Muse Switcher 暂未在线"});return}if(s.type==="error"){const n=typeof s.id=="string"?s.id:"",i=s.message==="host_offline"?"电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联":String(s.message||"中继返回错误");if(n&&this.pending.has(n)){const o=this.pending.get(n);window.clearTimeout(o.timer),this.pending.delete(n),o.reject(new Error(i))}else this.emitStatus({hostOnline:s.message!=="host_offline",error:i});return}if(s.type==="e2ee"&&typeof s.iv=="string"&&typeof s.ct=="string"&&this.cryptoKey)try{const n=Ue(s.iv),i=Ue(s.ct),o=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),l=i.buffer.slice(i.byteOffset,i.byteOffset+i.byteLength),u=await crypto.subtle.decrypt({name:"AES-GCM",iv:o},this.cryptoKey,l),a=new TextDecoder().decode(u),d=JSON.parse(a);if(d.dir&&d.dir!=="h2c"||d.roomId&&this.cfg.mode==="relay"&&d.roomId!==this.cfg.roomId)return;if(d.id&&this.pending.has(d.id)){const h=this.pending.get(d.id);window.clearTimeout(h.timer),this.pending.delete(d.id),d.ok?h.resolve(d.data):h.reject(new Error(d.error||"桌面端执行失败"))}}catch{}}async rpc(t,s={},n=25e3){const i=performance.now();if(this.cfg.mode==="lan"){const h=new AbortController,w=window.setTimeout(()=>h.abort(),n);try{const g=await fetch(`${this.cfg.hostUrl}/api/rpc`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${this.cfg.token}`},body:JSON.stringify({method:t,params:s}),signal:h.signal});if(window.clearTimeout(w),g.status===401)throw new Error("配对令牌已失效，请在电脑端重新扫码配对");const x=await g.json(),B=Math.round(performance.now()-i);if(!x.ok)throw new Error(x.error||`请求失败 (${g.status})`);return this.emitStatus({connected:!0,hostOnline:!0,latencyMs:B,error:null}),x.data}catch(g){window.clearTimeout(w);const x=g instanceof Error&&g.name==="AbortError"?"请求超时，请检查手机与电脑是否在同一网络":g instanceof Error?g.message:"连接电脑失败";throw this.emitStatus({connected:!1,hostOnline:!1,error:x}),new Error(x)}}if(this.cryptoKey||await this.connect(),!this.ws||this.ws.readyState!==WebSocket.OPEN)throw this.openWebSocket(),new Error("正在连接公网加密中继，请稍候重试…");const o=`m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`,l=new TextEncoder().encode(JSON.stringify({id:o,method:t,params:s,ts:Date.now(),dir:"c2h",roomId:this.cfg.roomId})),u=crypto.getRandomValues(new Uint8Array(12)),a=await crypto.subtle.encrypt({name:"AES-GCM",iv:u},this.cryptoKey,l),d={v:1,type:"e2ee",id:o,iv:Ae(u),ct:Ae(new Uint8Array(a))};return new Promise((h,w)=>{const g=window.setTimeout(()=>{this.pending.delete(o),w(new Error("远程响应超时，请确认电脑端在线"))},n);this.pending.set(o,{resolve:x=>{this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Math.round(performance.now()-i),error:null}),h(x)},reject:w,timer:g}),this.ws.send(JSON.stringify(d))})}destroy(){this.destroyed=!0,this.onWakeBound&&typeof window<"u"&&(window.removeEventListener("online",this.onWakeBound),window.removeEventListener("focus",this.onWakeBound),typeof document<"u"&&document.removeEventListener("visibilitychange",this.onWakeBound),this.onWakeBound=null),this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.pingTimer&&window.clearInterval(this.pingTimer);for(const t of this.pending.values())window.clearTimeout(t.timer),t.reject(new Error("连接已关闭"));this.pending.clear();try{this.ws?.close()}catch{}this.ws=null}}const Ge="muse_mobile_last_account_v1",Ye="https://github.com/lucaisgrowing/muse-switcher",rt='<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.94c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>';let p=null,I={connected:!1,hostOnline:!1,latencyMs:null,error:null},$=null,f="account_chat",r=null,T=null,L=!1,M=!1,Ie=!1,U=!1,K=!1,H=new Map,he=new Map,ke=new Map,me=new Map,Z=null,re=!1,ae=!1,X=0,se=null,E=null,oe="native",D=!1,ie=0,Q=0,ge="";function be(){ie+=1,Q+=1,E=null,U=!1,D=!1}let Ce=new Map,fe=new Map,ce=new Map,G=!1,we=null,xe=null,Se=null,C="",de="",F="";function c(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function ye(e){const t=String(e||"").trim();return/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(t)?t:""}function ot(e){const t=String(e||"").trim();return/^https?:\/\/[^\s"'<>]+$/i.test(t)?t:ye(t)}function He(e){const t=String(e||"").trim();return!t||/[<>;{}()\\]|url\s*\(|expression\s*\(/i.test(t)?"":t.slice(0,64)}function je(e,t){const s=String(e||"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"");try{const i=new DOMParser().parseFromString(s,"text/html");return i.querySelectorAll("script, iframe, object, embed, applet, frame, frameset, meta[http-equiv], base").forEach(o=>o.remove()),i.querySelectorAll("*").forEach(o=>{for(const l of Array.from(o.attributes)){const u=l.name.toLowerCase(),a=l.value.trim();(u.startsWith("on")||u==="srcdoc"||(u==="href"||u==="src"||u==="action"||u==="formaction"||u==="xlink:href")&&/^(?:javascript|vbscript|data:text\/html):/i.test(a.replace(/[\s\u0000-\u001f]+/g,"")))&&o.removeAttribute(l.name)}}),t?`<!doctype html>
${i.documentElement.outerHTML}`:i.body.innerHTML}catch{return c(s)}}function lt(){const e=new Uint8Array(12);return typeof crypto<"u"&&crypto.getRandomValues&&crypto.getRandomValues(e),Array.from(e,t=>t.toString(16).padStart(2,"0")).join("")||String(Date.now())}function Fe(e){const t=String(e||"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"").trim();let s=c(t);return s=s.replace(/```([\s\S]*?)```/g,(n,i)=>`<pre><code>${i.trim()}</code></pre>`),s=s.replace(/`([^`\n]+)`/g,"<code>$1</code>"),s=s.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>"),s=s.replace(/(https?:\/\/[^\s<>"')]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'),s}function v(e,t=2200){we=e,Oe(),xe&&window.clearTimeout(xe),xe=window.setTimeout(()=>{we=null,Oe()},t)}function Oe(){let e=document.getElementById("muse-mobile-toast");if(!we){e?.remove();return}e||(e=document.createElement("div"),e.id="muse-mobile-toast",e.className="toast",document.body.appendChild(e)),e.textContent=we}function z(e){return(e||"M").trim().slice(0,1).toUpperCase()}function ct(e){try{localStorage.setItem(Ge,e)}catch{}}function dt(){try{return localStorage.getItem(Ge)}catch{return null}}function _e(){return[...$?.accounts??[]].sort((t,s)=>+!!s.pinned-+!!t.pinned)}function V(){const e=_e();if(e.length===0){r=null;return}if(r&&e.some(s=>s.id===r))return;const t=dt();if(t&&e.some(s=>s.id===t)){r=t;return}if($?.activeAccountId&&e.some(s=>s.id===$.activeAccountId)){r=$.activeAccountId;return}r=e[0].id}function ee(){return p?I.connected&&I.hostOnline?"ok":I.connected?"warn":"err":""}function ue(e){return e.botState==="needs_auth"?"warn":e.botState==="working"?"working":e.authState==="authenticated"?"ok":e.authState==="logged_out"?"err":""}function $e(e){const t=e.quotaDetail;if(t){const n=t.planUsedPercent??e.quotaPercent??0;return n>=99&&t.extraLabel?{pct:t.extraUsedPercent??0,label:`基础满 · 额外 ${t.extraUsedPercent??0}%`,isExtra:!0}:{pct:n,label:`${t.planLabel||"基础"} ${n}%`,isExtra:!1}}const s=e.quotaPercent??0;return{pct:s,label:e.quotaText||(e.quotaPercent!=null?`已用 ${s}%`:"在线"),isExtra:!1}}function W(e){e.style.height="auto",e.style.height=`${Math.min(118,Math.max(32,e.scrollHeight))}px`}function Ke(e){const t=H.get(e.id),s=fe.get(e.id),n=[...t?.messages??[]];s&&Date.now()-s.atMs<45e3&&(n.some(h=>h.role==="user"&&h.content.trim()===s.text.trim())||n.push({role:"user",content:s.text}));const i=!!(t?.isGenerating||e.botState==="working"),o=!!(t?.hasPendingApproval||e.botState==="needs_auth"),l=`${e.id}|${i?1:0}|${o?1:0}|${n.length}|${n[n.length-1]?.content.slice(-80)||""}|${t?1:0}`;if(!t&&n.length===0)return{fp:l,isWorking:i,needsApproval:o,html:`
        <div class="skeleton-wrap">
          <div class="skel-bubble" style="width:68%;align-self:flex-start"></div>
          <div class="skel-bubble" style="width:52%;align-self:flex-end"></div>
          <div class="skel-bubble" style="width:76%;align-self:flex-start;height:66px"></div>
        </div>
      `};const u=n.length===0?`<div class="empty-state">
          <div>当前会话暂无消息，直接发一条消息开始吧</div>
          <button class="btn sm" id="btn-sync-history-empty" style="margin-top:12px">↻ 重新同步历史记录</button>
        </div>`:`<div class="history-top-bar">
            <button class="history-pill-btn" id="btn-load-earlier">↑ 加载更早历史</button>
          </div>`+n.map((d,h)=>{const g=(h>0?n[h-1].role:null)!==d.role,x=Array.isArray(d.images)&&d.images.length>0?`<div class="msg-imgs">${d.images.map(y=>ot(y)).filter(Boolean).map(y=>`<img class="msg-img" src="${c(y)}" alt="" loading="lazy" />`).join("")}</div>`:"",B=d.content?Fe(d.content):"",_=d.role==="user"?"user":"assistant",b=g?_==="assistant"?`<div class="msg-sender">
                    <span class="msg-mini-av">${e.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(z(e.alias))}</span>
                    <span>${c(e.alias)}</span>
                  </div>`:'<div class="msg-sender user-side"><span>我</span></div>':"";return`
            <div class="msg-row ${_}">
              ${b}
              <div class="bubble">${B}${x}</div>
            </div>
          `}).join("");return{fp:l,isWorking:i,needsApproval:o,html:u+(i?`<div class="msg-row assistant">
        <div class="bubble" style="display:inline-flex;align-items:center;gap:9px;color:var(--text-muted)">
          <span class="typing-dots"><i></i><i></i><i></i></span>
          <span style="font-size:13.5px">Muse 正在思考回复…</span>
        </div>
      </div>`:"")}}function Ve(e){const t=e?.messages??[],s=t[t.length-1],n=`${e?.id||""}|${t.length}|${s?.status||""}|${s?.content.slice(-80)||""}`;if(t.length===0)return{fp:n,html:'<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>'};const i=t.map(o=>{const l=o.role==="user",u=o.status==="streaming"||o.status==="pending"?'<span class="badge working"><span class="pulse-dot"></span>回复中</span>':o.status==="error"||o.status==="needs_auth"?`<span class="badge err">${o.status==="needs_auth"?"待授权":"失败"}</span>`:"";return`
        <div class="msg-row ${l?"user":"assistant"}">
          ${l?"":`<div class="msg-sender">${c(o.senderName)} ${u}</div>`}
          <div class="bubble">${Fe(o.content||o.error||(o.status==="pending"?"等待响应…":""))}</div>
        </div>
      `}).join("");return{fp:n,html:i}}function q(){const e=p?I.hostOnline?`${p.config.mode==="relay"?"E2EE":"LAN"}${I.latencyMs!=null?` · ${I.latencyMs}ms`:""}`:I.error?"重连中":"连接中":"手机互联";return`
    <div class="brand-bar">
      <div class="brand-bar-left">
        <img class="brand-mini-ico" src="./icon-192.png" alt="" />
        <span class="brand-title">Muse Switcher</span>
      </div>
      <div class="brand-bar-right">
        ${p?`<button class="brand-status-pill ${f==="relay_settings"?"active":""}" id="btn-open-relay-settings" title="Relay 手机互联连接设置" aria-label="Relay 连接设置">
                <span class="conn-dot ${ee()}"></span>
                <span id="brand-status-text">${c(e)}</span>
              </button>`:`<span class="brand-status-pill">
                <span class="conn-dot ${ee()}"></span>
                <span>${c(e)}</span>
              </span>`}
        <a class="brand-gh-link" href="${Ye}" target="_blank" rel="noopener noreferrer" title="Muse Switcher GitHub" aria-label="GitHub 开源仓库">
          ${rt}
        </a>
      </div>
    </div>
  `}function P(){if(!p)return"";const e=$?.groups.length??0,t=f==="account_chat",s=f==="spaces",n=f==="groups"||f==="group_chat",i=f==="account_settings";return`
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
      <button class="tabbar-btn ${i?"active":""}" data-nav-tab="account_settings">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        <span>账号设置</span>
      </button>
    </nav>
  `}function ut(){if(!M)return"";const e=r?$?.accounts.find(i=>i.id===r):null,t=r?he.get(r):null,s=t?.threads??[],n=t?.newSideChatLabel?`+ ${t.newSideChatLabel.replace(/^\+\s*/,"")}`:"+ 新对话";return`
    <div class="switcher-backdrop" id="threads-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="旁聊列表">
      <div class="sheet-grabber-wrap" id="btn-close-threads">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span>旁聊 · ${c(e?.alias||"Muse")}</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center">
          <button class="btn sm" id="btn-drawer-new-chat" data-new-side-label="${c(t?.newSideChatLabel||"")}">${c(n)}</button>
          <button class="icon-btn" id="btn-drawer-refresh-threads" style="width:30px;height:30px" title="刷新旁聊列表" aria-label="刷新旁聊">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
      <div class="switcher-list">
        ${Ie&&s.length===0?'<div class="empty-state" style="padding:24px 12px">正在从电脑端同步旁聊列表…</div>':s.length===0?`<div class="empty-state" style="padding:20px 12px">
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
  `}function pt(){return`
    <header class="app-header">
      ${q()}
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
        <p>• <strong>出门 4G/5G 远程连接</strong>：可在电脑端配置免费的 Cloudflare Worker 中继地址，所有对话经 AES-256-GCM 端到端加密传输。</p>
        <p style="margin-bottom:0">• <strong>凭证安全提示</strong>：为兼容主屏幕 PWA，配对密钥保存在当前浏览器本地存储（<code>localStorage</code>）中；共享设备或录屏后，请在电脑端点击「重置配对密钥」立即作废旧令牌。</p>
      </div>
    </main>
  `}function N(){if(!L)return"";const e=_e();return`
    <div class="switcher-backdrop" id="switcher-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="切换 Muse 账号">
      <div class="sheet-grabber-wrap" id="btn-close-sheet">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span class="conn-dot ${ee()}"></span>
          <span>切换 Muse 账号 (${e.length})</span>
        </div>
        <button class="icon-btn" id="btn-sw-refresh" style="width:30px;height:30px" title="同步状态与额度" aria-label="同步状态">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
      ${e.length>0?`<div class="avatar-rail">
              ${e.map(t=>`
                    <button class="avatar-rail-btn ${f==="account_chat"&&r===t.id?"active":""}" data-switch-account="${c(t.id)}">
                      <div class="sw-av-wrap">
                        <div class="avatar lg">${t.avatarUrl?`<img src="${c(t.avatarUrl)}" alt="" />`:c(z(t.alias))}</div>
                        <span class="sw-status-dot ${ue(t)}"></span>
                      </div>
                      <span class="avatar-rail-name">${c(t.alias)}</span>
                    </button>
                  `).join("")}
            </div>`:""}
      <div class="switcher-list">
        ${e.length===0?'<div class="empty-state" style="padding:20px 10px">暂无账号，请先在电脑端添加</div>':e.map(t=>{const s=f==="account_chat"&&r===t.id,n=$e(t),i=t.botState==="needs_auth"?'<span class="badge warn">待授权</span>':t.botState==="working"?'<span class="badge working"><span class="pulse-dot"></span>工作中</span>':"";return`
                    <button class="switcher-item ${s?"active":""}" data-switch-account="${c(t.id)}">
                      <div class="sw-meta">
                        <div class="sw-name-row">
                          <span class="sw-name">${t.pinned?"📌 ":""}${c(t.alias)}</span>
                          ${i}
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
        <button class="sw-foot-btn ${f==="account_settings"?"active":""}" id="btn-sw-acc-settings">⚙️ 账号设置</button>
        <button class="sw-foot-btn ${f==="relay_settings"?"active":""}" id="btn-sw-relay-conn">🔗 Relay 连接</button>
      </div>
    </div>
  `}function ze(){const e=_e(),t=e.find(i=>i.id===r)||e[0]||null,s=e.some(i=>i.botState==="needs_auth"),n=e.length;return`
    <button class="composer-av-btn" data-open-switcher="1" aria-expanded="${L?"true":"false"}" aria-label="切换 Muse 账号">
      <div class="composer-av-circle">
        ${t?.avatarUrl?`<img src="${c(t.avatarUrl)}" alt="" />`:c(z(t?.alias||"M"))}
      </div>
      ${s?'<span class="composer-av-badge warn">!</span>':n>1?`<span class="composer-av-badge">${n}</span>`:""}
    </button>
  `}function ht(e){const t=e?$?.accounts.find(a=>a.id===e):null;if(!t)return`
      <header class="app-header">
        ${q()}
        <div class="header-main-row">
          <div class="header-left">
            <span class="conn-dot ${ee()}"></span>
            <div>
              <div class="header-title">正在同步账号</div>
              <div class="header-sub">${c(I.error||"正在连接电脑端…")}</div>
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
        <div class="empty-state">${$?"电脑端还没有添加 Muse 账号":"正在连接电脑端 Muse Switcher…"}</div>
      </main>
      ${P()}
      ${N()}
    `;const s=Ke(t);C=s.fp;const n=$?.quickPrompts??[],i=$e(t),l=!!he.get(t.id)?.threads?.some(a=>a.unread),u=s.isWorking?"Muse 正在回复…":I.error?I.error:i.label;return`
    <header class="app-header">
      ${q()}
      <div class="header-main-row">
        <button class="icon-btn hamburger-btn" id="btn-open-threads" title="旁聊与会话列表" aria-label="旁聊列表">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="16" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          ${l?'<span class="unread-dot"></span>':""}
        </button>
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t.avatarUrl?`<img src="${c(t.avatarUrl)}" alt="" />`:c(z(t.alias))}</div>
            <span class="sw-status-dot ${ue(t)}"></span>
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${c(t.alias)}</span>
              <svg class="header-chevron ${L?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub" id="chat-header-sub">${c(u)}</div>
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
            ${n.map(a=>`<button class="chip" data-quick-prompt="${c(a.content)}">${c(a.label)}</button>`).join("")}
          </div>`:""}
    <div class="composer-bar">
      ${ze()}
      <div class="composer-pill">
        ${n.length?`<button class="composer-inline-btn ${K?"active":""}" id="btn-toggle-prompts" title="快捷指令" aria-label="快捷指令">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>
              </button>`:""}
        <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${c(t.alias)} 发消息…"></textarea>
        <button id="btn-send-chat" class="send-btn" ${G?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${P()}
    ${ut()}
    ${N()}
  `}function mt(e){ge=lt();const s=`<script>
(function(){
var __nonce = ${JSON.stringify(ge)};
document.addEventListener("click", function(ev) {
  var t = ev.target && ev.target.closest ? ev.target.closest('[data-muse-act-id], a, button, [role="button"], [role="tab"], [role="switch"], input[type="checkbox"]') : null;
  if (!t) return;
  var actId = t.getAttribute("data-muse-act-id") || "";
  var label = ((t.innerText || t.getAttribute("aria-label") || t.getAttribute("title") || "") + "").replace(/\\s+/g, " ").trim().slice(0, 80);
  if (actId || label) {
    ev.preventDefault();
    ev.stopPropagation();
    window.parent.postMessage({ type: "__muse_phone_space_act__", nonce: __nonce, actId: actId, label: label }, "*");
  }
}, true);
})();
<\/script>`,n=`<style>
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
</style>`;if(e.spaceIsFullDoc&&e.spaceHtml){let b=je(e.spaceHtml,!0);const y='<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />';return/<head[^>]*>/i.test(b)?b=b.replace(/<head([^>]*)>/i,`<head$1>${y}${n}`):b=`${y}${n}${b}`,/<\/body>/i.test(b)?b=b.replace(/<\/body>/i,`${s}</body>`):b+=s,b}const i=(e.spaceCss||"").replace(/<\/style/gi,"<\\/style"),o=je(e.spaceHtml||"",!1),l=(e.spaceLinks??[]).filter(b=>/^https?:\/\//i.test(b)).slice(0,16).map(b=>`<link rel="stylesheet" href="${c(b)}" />`).join(`
`),u=/^https?:\/\//i.test(e.spaceBaseUrl||"")?e.spaceBaseUrl:/^https?:\/\//i.test(e.url||"")?e.url:"https://muse.ai/",a=e.spaceHtmlClass?` class="${c(e.spaceHtmlClass)}"`:"",d=e.spaceHtmlTheme?` data-theme="${c(e.spaceHtmlTheme)}"`:"",h=e.spaceHtmlStyle?` style="${c(e.spaceHtmlStyle)}"`:"",w=He(e.spaceBg),g=He(e.spaceColor),B=!w||w==="rgba(0, 0, 0, 0)"||w==="transparent"?"":`background:${w};`,_=g?`color:${g};`:"";return`<!doctype html>
<html${a}${d}${h}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />
<base href="${c(u)}" target="_blank" />
${l}
<style>${i}</style>
${n}
<style>
  html, body { ${B} ${_} }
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
${o}
${s}
</body>
</html>`}function ft(){const e=r?$?.accounts.find(l=>l.id===r):null;if(Z!==!1&&r){const l=me.get(r),u=ye(l?.snapshotDataUrl),a=!!u;return`
      <header class="app-header">
        ${q()}
        <div class="header-main-row">
          <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
            <div class="sw-av-wrap">
              <div class="avatar sm">${e?.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(z(e?.alias||"M"))}</div>
              ${e?`<span class="sw-status-dot ${ue(e)}"></span>`:""}
            </div>
            <div style="min-width:0;text-align:left">
              <div class="header-title-row">
                <span class="header-title">空间 · ${c(e?.alias||"Muse")}</span>
                <svg class="header-chevron ${L?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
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
        ${a?`<div id="mobile-mirror-stage" style="position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none">
                <img id="mobile-mirror-img" src="${c(u)}" alt="Muse 空间" draggable="false" style="max-width:100%;max-height:100%;width:auto;height:auto;display:block;pointer-events:none;background:#fff" />
              </div>`:`<div class="empty-state" style="padding:36px 20px">
                <div style="font-size:14px;font-weight:600;margin-bottom:6px">正在加载 ${c(e?.alias||"Muse")} 手机空间…</div>
                <div style="font-size:12px;color:var(--text-muted)">首次打开会同步该账号的 Muse 手机网页，约需 2–3 秒</div>
              </div>`}
        <div id="mobile-mirror-busy" class="space-mirror-progress" style="display:${re?"block":"none"}">
          <div class="space-mirror-progress-bar"></div>
        </div>
      </div>
      ${P()}
      ${N()}
    `}if(E&&E.accountId===r){const l=E,u=l.tabs??[],a=l.items??[],d=l.actions??[],h=l.messages??[],w=(l.spaceHtml||"").trim(),g=/<(?:img|svg|table|canvas|h1|h2|h3|article|section|button)/i.test(w),x=typeof l.visibleTextLen=="number"?l.visibleTextLen:w.replace(/<[^>]+>/g,"").trim().length,B=w.length>=40&&(x>=10||g||!!l.spaceIsFullDoc),_=ye(l.snapshotDataUrl),b=!!_,y=l.diag?`来源: ${l.diag.source||"main"} · 子帧: ${l.diag.childFrames??0}/${l.diag.iframeCount??0}`:"";return`
      <header class="app-header">
        ${q()}
        <div class="header-main-row">
          <div class="header-left">
            <button class="icon-btn" id="btn-back-spaces-list" aria-label="返回空间列表">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <div style="min-width:0">
              <div class="header-title">${c(l.title)}</div>
              <div class="header-sub">${c(e?.alias||"Muse")} · 空间</div>
            </div>
          </div>
          <div class="header-actions">
            ${l.hasComposer||h.length>0?'<button class="btn sm primary" id="btn-space-open-chat">💬 对话</button>':""}
            <button class="icon-btn" id="btn-refresh-space-detail" title="刷新空间" aria-label="刷新空间">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
          </div>
        </div>
      </header>
      ${B?`<div class="space-full-wrap">
              <iframe id="space-live-iframe" class="space-full-iframe" sandbox="allow-scripts"></iframe>
              ${D||U?'<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>':""}
            </div>`:b?`<div class="space-full-wrap" style="overflow-y:auto;-webkit-overflow-scrolling:touch">
                <div class="space-snap-stage" id="space-mirror-stage" style="width:100%">
                  <img class="space-mirror-img" id="space-mirror-img" src="${c(_)}" alt="${c(l.title)}" draggable="false" />
                </div>
                ${D||U?'<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>':""}
              </div>`:`<main class="main-scroll">
                ${u.length>0?`<div class="sub-tabs">
                        ${u.map(k=>`<button class="sub-tab ${k.active?"active":""}" data-open-space-href="${c(k.href||"")}" data-open-space-label="${c(k.label)}">${c(k.label)}</button>`).join("")}
                      </div>`:""}
                ${d.length>0?`<div class="action-pills">
                        ${d.slice(0,6).map(k=>`<button class="chip" data-space-action="${c(k.label)}">${c(k.label)}</button>`).join("")}
                      </div>`:""}
                ${a.length>0?`<div class="spaces-list" style="margin-bottom:12px">
                        ${a.map(k=>`
                          <button class="space-card" data-open-space-href="${c(k.href||"")}" data-open-space-label="${c(k.title)}">
                            <div class="space-card-meta">
                              <div class="space-card-title">${c(k.title)}</div>
                              ${k.subtitle?`<div class="space-card-sub">${c(k.subtitle)}</div>`:""}
                            </div>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>
                          </button>
                        `).join("")}
                      </div>`:""}
                <div class="card">
                  <h2>${c(l.title)}</h2>
                  <p style="margin-bottom:10px">空间内容正在电脑端加载，点击下方重新同步，或先在电脑端打开该空间。</p>
                  ${y?`<p style="font-size:11px;color:var(--text-muted);margin-bottom:10px">${c(y)}</p>`:""}
                  <div style="display:flex;gap:8px">
                    <button class="btn primary sm" id="btn-refresh-space-empty" style="flex:1">↻ 重新同步</button>
                    <button class="btn sm" id="btn-spaces-focus-desktop" style="flex:1">🖥️ 电脑端显示</button>
                  </div>
                </div>
              </main>`}
      ${P()}
      ${N()}
    `}const t=r?ke.get(r):null,s=r?he.get(r)?.spaces??[]:[],n=t?.items&&t.items.length>0?t.items.filter(l=>!l.isToggle&&l.title&&l.title.length>=2).slice(0,24).map((l,u)=>({id:l.href||`sp_item_${u}`,title:l.title,preview:l.subtitle||"",href:l.href||""})):[],i=(t?.spaces&&t.spaces.length>0?t.spaces:s.length>0?s:n)??[],o=t?.newSpaceLabel||"";return`
    <header class="app-header">
      ${q()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e?.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(z(e?.alias||"M"))}</div>
            ${e?`<span class="sw-status-dot ${ue(e)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">空间 · ${c(e?.alias||"Muse")}</span>
              <svg class="header-chevron ${L?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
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
      ${U&&i.length===0?`<div class="skeleton-wrap">
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
            </div>`:i.length>0?`<div class="spaces-list">
                ${i.map(l=>`
                  <button class="space-card" data-open-space-href="${c(l.href||"")}" data-open-space-label="${c(l.title)}">
                    <div class="thread-ico">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/></svg>
                      ${l.unread?'<span class="unread-dot" style="top:-2px;right:-2px"></span>':""}
                    </div>
                    <div class="space-card-meta">
                      <div class="space-card-title">${c(l.title)}</div>
                      ${l.preview?`<div class="space-card-sub">${c(l.preview)}</div>`:""}
                    </div>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                  </button>
                `).join("")}
              </div>`:`<div class="card">
                <h2>${c(e?.alias||"当前账号")} · 空间</h2>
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
    ${P()}
    ${N()}
  `}function vt(){const e=$?.groups??[];return`
    <header class="app-header">
      ${q()}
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
                  <article class="group-card" data-open-group="${c(t.id)}">
                    <div class="acc-top">
                      <div class="avatar" style="background:linear-gradient(135deg,#6366f1,#8b5cf6)">群</div>
                      <div class="acc-meta">
                        <div class="acc-name-row">
                          <span class="acc-name">${c(t.name)}</span>
                          <span class="badge">${t.members.length} 成员</span>
                        </div>
                        <div class="acc-email">${c(t.lastPreview||`${t.messageCount} 条消息`)}</div>
                      </div>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                    </div>
                  </article>
                `).join("")}
            </div>`}
    </main>
    ${P()}
    ${N()}
  `}function gt(e){const t=ce.get(e)||$?.groups.find(i=>i.id===e),s=Ve(t);de=s.fp;const n=t?.members??[];return`
    <header class="app-header">
      ${q()}
      <div class="header-main-row">
        <div class="header-left">
          <button class="icon-btn" id="btn-back-groups" aria-label="返回群聊列表">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <div style="min-width:0">
            <div class="header-title">${c(t?.name||"群聊")}</div>
            <div class="header-sub">${n.length} 位成员 · ${c(t?.workflowMode||"parallel")}</div>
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
      ${n.map(i=>`<button class="chip" data-mention="@${c(i.name)} ">@${c(i.name)}</button>`).join("")}
    </div>
    <div class="composer-bar">
      ${ze()}
      <div class="composer-pill">
        <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
        <button id="btn-send-group" class="send-btn" ${G?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${P()}
    ${N()}
  `}function bt(){const e=r?$?.accounts.find(u=>u.id===r):null,t=e?.quotaDetail,s=e?$e(e):null,n=Ce.get(`${r||""}:settings`),i=n?.tabs??[],o=n?.items??[],l=n?.actions??[];return`
    <header class="app-header">
      ${q()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e?.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(z(e?.alias||"M"))}</div>
            ${e?`<span class="sw-status-dot ${ue(e)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${c(e?.alias||"Muse")} · 账号设置</span>
              <svg class="header-chevron ${L?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub">${c(e?.email||"单账号 Muse 网页设置与额度同步")}</div>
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
              <h2>${c(e.alias)} · 额度与快捷控制</h2>
              ${e.email?`<div class="kv-row"><span>绑定邮箱</span><span>${c(e.email)}</span></div>`:""}
              <div class="kv-row"><span>${c(t?.planLabel||"基础额度")}</span><span>${c(t?.planValue||s?.label||"-")}</span></div>
              ${t?.planSubtext?`<div class="kv-row"><span>重置时间</span><span>${c(t.planSubtext)}</span></div>`:""}
              ${t?.extraLabel?`<div class="kv-row"><span>${c(t.extraLabel)}</span><span>${c(t.extraValue||`${t.extraUsedPercent??0}%`)}</span></div>`:""}
              <div class="settings-quick-grid">
                <button class="settings-quick-btn" id="btn-set-refresh-quota">⚡ 同步额度</button>
                <button class="settings-quick-btn" id="btn-set-reload-web">🔄 刷新网页</button>
                <button class="settings-quick-btn" id="btn-set-focus-desktop">🖥️ 电脑端显示</button>
                <button class="settings-quick-btn" id="btn-set-go-chat">💬 返回对话</button>
              </div>
            </div>`:""}
      <div class="card">
        <h2>${c(e?.alias||"当前账号")} · Muse 网页设置</h2>
        <p>${c(n?.url?n.url.replace(/^https?:\/\//,""):"正在从电脑端同步该账号的 Muse 网页设置…")}</p>
        ${i.length>0?`<div class="sub-tabs">
                ${i.map(u=>`<button class="sub-tab ${u.active?"active":""}" data-open-settings-href="${c(u.href||"")}" data-open-settings-label="${c(u.label)}">${c(u.label)}</button>`).join("")}
              </div>`:""}
        ${l.length>0?`<div class="action-pills">
                ${l.slice(0,6).map(u=>`<button class="chip" data-open-settings-label="${c(u.label)}">${c(u.label)}</button>`).join("")}
              </div>`:""}
        ${U&&!n?`<div class="skeleton-wrap">
                <div class="skel-bubble" style="width:100%;height:54px"></div>
                <div class="skel-bubble" style="width:100%;height:54px"></div>
              </div>`:o.length>0?`<div class="spaces-list">
                  ${o.slice(0,20).map(u=>`
                    <button class="space-card" data-open-settings-href="${c(u.href||"")}" data-open-settings-label="${c(u.title)}">
                      <div class="space-card-meta">
                        <div class="space-card-title">${c(u.title)}</div>
                        ${u.subtitle?`<div class="space-card-sub">${c(u.subtitle)}</div>`:""}
                      </div>
                      ${u.isToggle?`<span class="badge ${u.checked?"ok":""}">${u.checked?"已开启":"已关闭"}</span>`:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>'}
                    </button>
                  `).join("")}
                </div>`:n?.summaryText?`<div class="summary-pre">${c(n.summaryText)}</div>`:'<p style="margin-bottom:0">暂未读取到该账号的网页设置项，请点右上角 ↻ 重试或点上方「电脑端显示」直接查看。</p>'}
      </div>
    </main>
    ${P()}
    ${N()}
  `}function wt(){const e=p?.config;return`
    <header class="app-header">
      ${q()}
      <div class="header-main-row">
        <div class="header-left">
          <button class="icon-btn" id="btn-back-from-relay" aria-label="返回">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <div>
            <div class="header-title">Muse Relay 互联设置</div>
            <div class="header-sub">${c(I.hostOnline?"电脑端在线":I.error||"等待连接")}</div>
          </div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>手机互联连接状态</h2>
        <div class="kv-row"><span>连接方式</span><span>${e?.mode==="relay"?"公网端到端加密 Relay":"局域网 / Tailscale 直连"}</span></div>
        <div class="kv-row"><span>目标地址</span><span>${c(e?.mode==="relay"?e.relayUrl:e?.hostUrl||"-")}</span></div>
        <div class="kv-row"><span>电脑端主机</span><span>${c($?.hostName||"-")} (${c($?.platform||"-")})</span></div>
        <div class="kv-row"><span>桌面端版本</span><span>${$?.appVersion?`v${c($.appVersion)}`:"-"}</span></div>
        <div class="kv-row"><span>往返延迟</span><span>${I.latencyMs!=null?`${I.latencyMs} ms`:"-"}</span></div>
        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button id="btn-copy-pair-url" class="btn" style="flex:1">复制配对链接</button>
          <button id="btn-reconnect" class="btn primary" style="flex:1">重新连接</button>
          <button id="btn-unpair" class="btn danger" style="flex:1">解除配对</button>
        </div>
      </div>
      <div class="card">
        <h2>关于 Muse Switcher</h2>
        <p style="margin-bottom:0">• <strong>iPhone Safari</strong>：点底部「分享」→「添加到主屏幕」，即可全屏秒开并记住配对。<br/>• <strong>开源项目</strong>：<a href="${Ye}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600">github.com/lucaisgrowing/muse-switcher</a></p>
      </div>
    </main>
    ${P()}
    ${N()}
  `}function Ee(e){if(f!=="account_chat"||r!==e)return!1;const t=$?.accounts.find(u=>u.id===e),s=document.getElementById("chat-messages-scroll");if(!t||!s)return!1;const n=Ke(t);if(n.fp===C)return!0;const i=s.scrollHeight-s.scrollTop-s.clientHeight<120;C=n.fp,s.innerHTML=n.html,Xe(),i&&(s.scrollTop=s.scrollHeight);const o=document.getElementById("chat-header-sub");if(o){const u=$e(t);o.textContent=n.isWorking?"Muse 正在回复…":`${u.label}${I.latencyMs!=null?` · ${I.latencyMs}ms`:""}`}const l=document.getElementById("approval-banner-slot");return l&&(l.innerHTML=n.needsApproval?`<div class="approval-banner">
          <span>⚠️ 该账号有待确认的工具授权</span>
          <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
        </div>`:"",document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Je())),!0}function yt(e){if(f!=="group_chat"||T!==e)return!1;const t=document.getElementById("chat-messages-scroll");if(!t)return!1;const s=ce.get(e)||$?.groups.find(o=>o.id===e),n=Ve(s);if(n.fp===de)return!0;const i=t.scrollHeight-t.scrollTop-t.clientHeight<120;return de=n.fp,t.innerHTML=n.html,i&&(t.scrollTop=t.scrollHeight),!0}let qe="";function m(e=!1){const t=document.getElementById("app");if(!t)return;const s=document.activeElement,n=s?.id||"",i=s&&(n==="chat-input"||n==="group-input"||n==="pair-url-input")?s.value:null;let o="";if(p?f==="group_chat"&&T?o=gt(T):f==="groups"?o=vt():f==="spaces"?(V(),o=ft()):f==="account_settings"?(V(),o=bt()):f==="relay_settings"?o=wt():(V(),o=ht(r)):o=pt(),o===qe){if(e){const u=document.getElementById("chat-messages-scroll");u&&(u.scrollTop=u.scrollHeight)}return}if(qe=o,t.innerHTML=o,i!==null&&n){const u=document.getElementById(n);u&&(u.value=i,u instanceof HTMLTextAreaElement&&W(u),u.focus())}const l=document.getElementById("chat-messages-scroll");l&&e&&(l.scrollTop=l.scrollHeight),Et()}async function R(e=!0){if(p)try{const t=r,s=await p.rpc("relay.snapshot"),n=JSON.stringify({a:s.accounts.map(o=>[o.id,o.alias,o.authState,o.botState,o.quotaPercent,o.quotaText]),g:s.groups.map(o=>[o.id,o.messageCount])});$=s,V();const i=!t&&!!r;i||!L&&n!==F&&f!=="account_chat"?(F=n,m(i)):n!==F&&(F=n,r&&!Ee(r)&&!L&&m(!1)),f==="account_chat"&&r&&(!H.has(r)||r!==t)&&A(r,!0)}catch(t){e||v(t instanceof Error?t.message:"刷新失败")}}async function A(e,t=!0){if(p)try{const s=H.has(e),n=await p.rpc("relay.getChat",{accountId:e});if(H.set(e,n),f==="account_chat"&&r===e){if(!Ee(e))m(!s);else if(!s){const i=document.getElementById("chat-messages-scroll");i&&(i.scrollTop=i.scrollHeight)}}}catch(s){t||v(s instanceof Error?s.message:"读取对话失败")}}async function ve(e,t=!0){if(p)try{const s=ce.has(e),n=await p.rpc("relay.getGroup",{groupId:e});ce.set(e,n),f==="group_chat"&&T===e&&(yt(e)||m(!s))}catch(s){t||v(s instanceof Error?s.message:"读取群聊失败")}}function kt(){Se&&window.clearInterval(Se);let e=0;Se=window.setInterval(()=>{!p||document.hidden||(e+=1,f==="account_chat"&&r?(A(r,!0),e%4===0&&R(!0)):f==="spaces"&&r&&Z!==!1&&!re&&!ae?e%2===0&&O(r,"refresh",void 0,!0):f==="group_chat"&&T?ve(T,!0):R(!0))},2400)}async function Me(e){Ne(),p?.destroy(),p=new it(e,t=>{I=t;const s=document.getElementById("brand-status-text"),n=document.getElementById("btn-open-relay-settings");if(s&&n){const i=t.hostOnline?`${e.mode==="relay"?"E2EE":"LAN"}${t.latencyMs!=null?` · ${t.latencyMs}ms`:""}`:t.error?"重连中":"连接中";s.textContent=i;const o=n.querySelector(".conn-dot");o&&(o.className=`conn-dot ${ee()}`)}else{const i=document.querySelector(".conn-dot");i&&(i.className=`conn-dot ${ee()}`)}}),m(!1),await p.connect(),e.mode==="relay"?window.setTimeout(()=>void R(!0),450):await R(!1),kt()}function Be(e){if(r=e,ct(e),L=!1,M=!1,K=!1,be(),f==="spaces"){m(!1),Z!==!1?O(e,"openSpaces"):pe(e,!1);return}if(f==="account_settings"){m(!1),le(e,"settings",!1,{targetBucket:"settings"});return}f="account_chat",C="",m(!0),A(e,!1)}async function O(e,t,s,n=!1){if(!p||n&&(re||ae))return;se&&(window.clearTimeout(se),se=null);const i=++X,o=l=>{re=l;const u=document.getElementById("mobile-mirror-busy");u&&(u.style.display=l?"block":"none")};ae=!0,n||o(!0);try{const l=me.get(e),u=t==="openSpaces"||t==="reload"?18e3:11e3,a=await p.rpc("relay.mobileMirror",{accountId:e,action:t,rx:s?.rx,ry:s?.ry,deltaY:s?.deltaY,lastHash:t==="refresh"?l?.frameHash:void 0},u);if(Z=!0,n&&i<X)return;if(a.unchanged&&l){me.set(e,{...l,title:a.title||l.title,url:a.url||l.url});return}const d=!!l?.snapshotDataUrl,h=a.snapshotDataUrl?a:{...a,snapshotDataUrl:l?.snapshotDataUrl,frameHash:a.frameHash||l?.frameHash};if(me.set(e,h),!n&&i===X&&o(!1),f==="spaces"&&r===e){const w=document.getElementById("mobile-mirror-img"),g=ye(h.snapshotDataUrl);w&&d&&g?(w.style.transition="",w.style.transform="",w.src=g):m(!1)}(t==="tap"||t==="openSpaces"||t==="back")&&(se=window.setTimeout(()=>{se=null,f==="spaces"&&r===e&&!re&&!ae&&O(e,"refresh",void 0,!0)},950))}catch(l){const u=l instanceof Error?l.message:String(l);/未知 Relay 指令|unknown/i.test(u)?(Z=!1,f==="spaces"&&r===e&&(i===X&&o(!1),m(!1),pe(e,!1))):!n&&i===X&&v(u||"空间同步超时，请重试")}finally{i===X&&(ae=!1,n||o(!1))}}async function Re(e,t=!0){if(p){Ie=!0,M&&m(!1);try{const s=await p.rpc("relay.listThreads",{accountId:e},18e3);he.set(e,s),Array.isArray(s.spaces)&&s.spaces.length>0&&ke.set(e,{accountId:e,title:"空间",url:s.url,spaces:s.spaces,navTabs:s.navTabs,newSpaceLabel:s.newSpaceLabel})}catch(s){t||v(s instanceof Error?s.message:"同步旁聊列表失败")}finally{Ie=!1,(M||f==="account_chat")&&m(!1)}}}async function pe(e,t=!0){if(p){U=!0,f==="spaces"&&m(!1);try{const s=await p.rpc("relay.listSpaces",{accountId:e},2e4);ke.set(e,s)}catch(s){t||v(s instanceof Error?s.message:"同步空间列表失败")}finally{U=!1,f==="spaces"&&m(!1)}}}async function ne(e,t){if(!p||!r)return;const s=r,n=++ie;Q+=1,D=!1,U=!0,oe="native",v(t?`正在打开「${t}」…`:"正在同步当前空间…",1600),E&&m(!1);try{const i=await p.rpc("relay.openSpace",{accountId:s,href:e||void 0,label:t||void 0,wantSnapshot:!1},3e4);if(n!==ie||r!==s||f!=="spaces")return;E=i,i.messages&&i.messages.length>0&&H.set(s,{accountId:s,title:i.title,url:i.url,isGenerating:!!i.isGenerating,hasPendingApproval:!1,messages:i.messages})}catch(i){n===ie&&v(i instanceof Error?i.message:"打开空间失败")}finally{n===ie&&(U=!1,m(!1))}}async function Y(e,t){if(!p||!r||!E||D)return;const s=r,n=++Q,i=E.title,o=E.cropRect||void 0;D=!0,m(!1);try{const l=await p.rpc("relay.interactSpace",{accountId:s,action:e,title:i,cropRect:o,rx:t?.rx,ry:t?.ry,deltaY:t?.deltaY,actId:t?.actId,label:t?.label,wantSnapshot:t?.wantSnapshot??(oe==="snapshot"||e==="snapshot")},26e3);if(n!==Q||r!==s||f!=="spaces")return;E=l,l.messages&&l.messages.length>0&&H.set(s,{accountId:s,title:l.title,url:l.url,isGenerating:!!l.isGenerating,hasPendingApproval:!1,messages:l.messages})}catch(l){n===Q&&v(l instanceof Error?l.message:"同步网页操作失败")}finally{n===Q&&(D=!1,m(!1))}}async function Le(e,t){if(!p||!r)return;const s=r;M=!1,f="account_chat",v(`正在切换到「${t||"会话"}」…`,1400),m(!1);try{const n=await p.rpc("relay.selectThread",{accountId:s,href:e||void 0,label:t||void 0},22e3);H.set(s,n),C="",r===s&&f==="account_chat"&&m(!0)}catch(n){v(n instanceof Error?n.message:"切换旁聊失败")}}async function le(e,t,s=!0,n){if(p){U=!0,(f==="spaces"||f==="account_settings")&&m(!1);try{const i=await p.rpc("relay.navigateSection",{accountId:e,section:t,url:n?.url,clickLabel:n?.clickLabel},22e3),o=n?.targetBucket??(t==="settings"||f==="account_settings"?"settings":"spaces");Ce.set(`${e}:${o}`,i)}catch(i){s||v(i instanceof Error?i.message:"读取页面失败")}finally{U=!1,m(!1)}}}function j(e){if(L=!1,M=!1,K=!1,e==="groups"){f="groups",T=null,m(!1),R(!0);return}if(e==="spaces"){V(),be(),f="spaces",m(!1),r&&(Z!==!1?O(r,"openSpaces"):pe(r,!1));return}if(e==="account_settings"){V(),f="account_settings",m(!1),r&&le(r,"settings",!1,{targetBucket:"settings"});return}if(e==="relay_settings"){f="relay_settings",m(!1);return}if(V(),f="account_chat",C="",m(!0),r){const t=r;p?.rpc("relay.navigateSection",{accountId:t,section:"chat"}).catch(()=>{}),A(t,!0)}}async function Je(){if(!(!r||!p))try{await p.rpc("relay.approvePending",{accountId:r}),v("已发送允许指令"),window.setTimeout(()=>r&&void A(r,!0),900)}catch(e){v(e instanceof Error?e.message:"授权操作失败")}}async function $t(){if(!r||!p)return;const e=r,t=document.getElementById("btn-load-earlier");t&&(t.disabled=!0,t.textContent="正在加载更早历史…");try{const s=await p.rpc("relay.loadEarlierChat",{accountId:e},2e4);H.set(e,s),f==="account_chat"&&r===e&&(C="",Ee(e))}catch(s){v(s instanceof Error?s.message:"加载更早历史失败"),t&&(t.disabled=!1,t.textContent="↑ 加载更早历史")}}function Xe(){document.getElementById("btn-load-earlier")?.addEventListener("click",()=>void $t()),document.getElementById("btn-sync-history-empty")?.addEventListener("click",()=>{r&&(v("正在同步当前账号历史记录…",1600),C="",A(r,!1))})}function Et(){Xe(),document.getElementById("btn-pair-submit")?.addEventListener("click",()=>{const a=document.getElementById("pair-url-input")?.value||"",d=Pe(a,window.location.origin);if(!d){/^wss?:\/\//i.test(a.trim())||a.includes(".workers.dev")?v("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴",4e3):v("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接",3200);return}We(d),Me(d),v("配对成功，正在连接电脑端…")}),document.querySelectorAll("[data-open-switcher]").forEach(a=>{a.addEventListener("click",()=>{M=!1,L=!L,m(!1)})}),document.getElementById("btn-open-threads")?.addEventListener("click",()=>{L=!1,M=!M,m(!1),M&&r&&Re(r,!1)}),document.getElementById("threads-backdrop")?.addEventListener("click",()=>{M=!1,m(!1)}),document.getElementById("btn-close-threads")?.addEventListener("click",()=>{M=!1,m(!1)}),document.getElementById("btn-drawer-refresh-threads")?.addEventListener("click",()=>{r&&Re(r,!1)}),document.getElementById("btn-open-relay-settings")?.addEventListener("click",()=>{j("relay_settings")}),document.getElementById("btn-back-from-relay")?.addEventListener("click",()=>{j("account_chat")}),document.getElementById("btn-drawer-new-chat")?.addEventListener("click",async a=>{if(!r||!p)return;const d=a.currentTarget?.dataset.newSideLabel||"";M=!1;try{d?(await Le("",d),v("已发起新旁聊")):(await p.rpc("relay.newChat",{accountId:r}),H.delete(r),fe.delete(r),C="",v("已开启新对话"),m(!0),window.setTimeout(()=>r&&void A(r,!0),1200))}catch(h){v(h instanceof Error?h.message:"开启新对话失败")}}),document.querySelectorAll("[data-select-thread-idx]").forEach(a=>{a.addEventListener("click",()=>{Le(a.dataset.threadHref||"",a.dataset.threadLabel||"")})}),document.querySelectorAll("[data-open-muse-nav-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!r)return;const d=a.dataset.openMuseNavHref||"",h=a.dataset.openMuseNavLabel||"";M=!1,/spaces|空间/i.test(d+" "+h)?j("spaces"):/settings|设置/i.test(d+" "+h)?j("account_settings"):(f="spaces",m(!1),await le(r,"openItem",!1,{url:d,clickLabel:h,targetBucket:"spaces"}))})}),document.getElementById("btn-drawer-go-main")?.addEventListener("click",()=>{Le("https://muse.ai/","主对话")}),document.getElementById("btn-drawer-go-spaces")?.addEventListener("click",()=>j("spaces")),document.getElementById("btn-drawer-go-acc-settings")?.addEventListener("click",()=>j("account_settings")),document.querySelectorAll("[data-nav-tab]").forEach(a=>{a.addEventListener("click",()=>{const d=a.dataset.navTab;d&&j(d)})}),document.getElementById("btn-refresh-spaces")?.addEventListener("click",()=>{r&&pe(r,!1)}),document.getElementById("btn-spaces-reload")?.addEventListener("click",()=>{r&&pe(r,!1)}),document.getElementById("btn-spaces-live-current")?.addEventListener("click",()=>{ne("","")}),document.getElementById("btn-new-space")?.addEventListener("click",a=>{const d=a.currentTarget?.dataset.newSpaceLabel||"新建空间";ne("",d)}),document.getElementById("btn-back-spaces-list")?.addEventListener("click",()=>{be(),m(!1)}),document.getElementById("btn-refresh-space-detail")?.addEventListener("click",()=>{E&&Y("refresh")}),document.getElementById("btn-refresh-space-empty")?.addEventListener("click",()=>{E&&ne(E.url||"",E.title||"")}),document.getElementById("btn-toggle-space-view")?.addEventListener("click",()=>{E&&(oe==="snapshot"?(oe="native",m(!1)):(oe="snapshot",E.snapshotDataUrl?m(!1):Y("snapshot",{wantSnapshot:!0})))}),document.getElementById("btn-mirror-back")?.addEventListener("click",()=>{r&&O(r,"back")}),document.getElementById("btn-mirror-refresh")?.addEventListener("click",()=>{r&&O(r,"reload")});const e=document.getElementById("mobile-mirror-stage");if(e){let a=0,d=0,h=!1,w=0;const g=(b,y)=>{const S=(document.getElementById("mobile-mirror-img")||e).getBoundingClientRect();return S.width<20||S.height<20?null:{rx:Math.max(0,Math.min(1,(b-S.left)/S.width)),ry:Math.max(0,Math.min(1,(y-S.top)/S.height)),rect:S}},x=(b,y)=>{const k=e.getBoundingClientRect(),S=document.createElement("span");S.className="space-tap-dot",S.style.left=`${b-k.left}px`,S.style.top=`${y-k.top}px`,e.appendChild(S),window.setTimeout(()=>S.remove(),420)};e.addEventListener("touchstart",b=>{if(b.touches.length!==1)return;h=!0,a=b.touches[0].clientX,d=b.touches[0].clientY;const y=document.getElementById("mobile-mirror-img");y&&(y.style.transition="none")},{passive:!0}),e.addEventListener("touchmove",b=>{if(!h||b.touches.length!==1)return;b.preventDefault();const y=b.touches[0].clientY-d,k=b.touches[0].clientX-a;if(Math.abs(y)>8&&Math.abs(y)>=Math.abs(k)){const S=document.getElementById("mobile-mirror-img");if(S){const J=Math.max(-68,Math.min(68,Math.round(y*.35)));S.style.transform=`translateY(${J}px)`}}},{passive:!1}),e.addEventListener("touchend",b=>{if(!h||!r)return;h=!1,w=Date.now();const y=document.getElementById("mobile-mirror-img"),k=b.changedTouches[0];if(!k){y&&(y.style.transition="transform 160ms ease",y.style.transform="");return}const S=k.clientX-a,J=k.clientY-d,te=g(k.clientX,k.clientY);if(!te){y&&(y.style.transition="transform 160ms ease",y.style.transform="");return}if(Math.abs(J)>=20&&Math.abs(J)>=Math.abs(S)){const Qe=Math.round(-J*1.8);y&&(y.style.transition="transform 180ms ease",y.style.transform=""),O(r,"scroll",{rx:te.rx,ry:te.ry,deltaY:Qe})}else y&&(y.style.transition="transform 120ms ease",y.style.transform=""),Math.hypot(S,J)<18&&(x(k.clientX,k.clientY),O(r,"tap",{rx:te.rx,ry:te.ry}))}),e.addEventListener("click",b=>{if(Date.now()-w<500||!r)return;const y=g(b.clientX,b.clientY);y&&(x(b.clientX,b.clientY),O(r,"tap",{rx:y.rx,ry:y.ry}))});let B=null,_=0;e.addEventListener("wheel",b=>{if(b.preventDefault(),!r)return;_+=b.deltaY;const y=g(b.clientX,b.clientY)||{rx:.5,ry:.5};B&&window.clearTimeout(B),B=window.setTimeout(()=>{const k=Math.round(_);_=0,r&&Math.abs(k)>=10&&O(r,"scroll",{rx:y.rx,ry:y.ry,deltaY:k})},120)},{passive:!1})}const t=document.getElementById("space-live-iframe");t&&E&&E.spaceHtml&&(t.srcdoc=mt(E)),document.getElementById("btn-space-snap-refresh")?.addEventListener("click",()=>{Y("snapshot",{wantSnapshot:!0})}),document.getElementById("btn-space-scroll-up")?.addEventListener("click",()=>{Y("scroll",{deltaY:-440,wantSnapshot:!0})}),document.getElementById("btn-space-scroll-down")?.addEventListener("click",()=>{Y("scroll",{deltaY:440,wantSnapshot:!0})}),document.getElementById("space-mirror-stage")?.addEventListener("click",a=>{if(D)return;const d=a.currentTarget,h=document.getElementById("space-mirror-img");if(!d||!h)return;const w=h.getBoundingClientRect();if(w.width<20||w.height<20)return;const g=Math.max(0,Math.min(1,(a.clientX-w.left)/w.width)),x=Math.max(0,Math.min(1,(a.clientY-w.top)/w.height)),B=document.createElement("span");B.className="space-tap-dot",B.style.left=`${g*100}%`,B.style.top=`${x*100}%`,d.appendChild(B),window.setTimeout(()=>B.remove(),480),Y("tap",{rx:g,ry:x,wantSnapshot:!0})}),document.getElementById("btn-space-open-chat")?.addEventListener("click",()=>{f="account_chat",C="",m(!0),r&&A(r,!0)}),document.getElementById("btn-spaces-focus-desktop")?.addEventListener("click",async()=>{if(!(!r||!p))try{await p.rpc("relay.navigateSection",{accountId:r,section:"focusDesktop"}),v("已在电脑端切到该账号前台")}catch(a){v(a instanceof Error?a.message:"切到电脑端前台失败")}}),document.querySelectorAll("[data-open-space-label]").forEach(a=>{a.addEventListener("click",()=>{ne(a.dataset.openSpaceHref||"",a.dataset.openSpaceLabel||"")})}),document.querySelectorAll("[data-space-action]").forEach(a=>{a.addEventListener("click",()=>{ne("",a.dataset.spaceAction||"")})}),document.getElementById("btn-set-refresh-quota")?.addEventListener("click",async()=>{v("正在同步全部账号额度…",1400);try{await p?.rpc("relay.refreshQuota",{})}catch{}F="",await R(!1),m(!1)}),document.getElementById("btn-set-reload-web")?.addEventListener("click",async()=>{if(!(!r||!p)){v("正在刷新该账号的 Muse 网页…",1500);try{await p.rpc("relay.navigateSection",{accountId:r,section:"reload"}),v("网页已刷新")}catch(a){v(a instanceof Error?a.message:"刷新网页失败")}}}),document.getElementById("btn-set-open-muse-settings")?.addEventListener("click",()=>{r&&(v("正在同步该账号的 Muse 网页设置…",1500),le(r,"settings",!1,{targetBucket:"settings"}))}),document.getElementById("btn-set-focus-desktop")?.addEventListener("click",async()=>{if(!(!r||!p))try{await p.rpc("relay.navigateSection",{accountId:r,section:"focusDesktop"}),v("已在电脑端切到该账号前台")}catch(a){v(a instanceof Error?a.message:"切到电脑端前台失败")}}),document.getElementById("btn-set-go-chat")?.addEventListener("click",()=>j("account_chat")),document.querySelectorAll("[data-open-settings-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!r)return;const d=a.dataset.openSettingsHref||"",h=a.dataset.openSettingsLabel||"";v(`正在同步「${h}」…`,1400),await le(r,"openItem",!1,{url:d,clickLabel:h,targetBucket:"settings"})})}),document.getElementById("switcher-backdrop")?.addEventListener("click",()=>{L=!1,m(!1)}),document.getElementById("btn-close-sheet")?.addEventListener("click",()=>{L=!1,m(!1)}),document.querySelectorAll("[data-switch-account]").forEach(a=>{a.addEventListener("click",()=>{const d=a.dataset.switchAccount;d&&Be(d)})}),document.getElementById("btn-sw-refresh")?.addEventListener("click",async()=>{v("正在同步全部账号状态…",1200);try{await p?.rpc("relay.refreshQuota",{})}catch{}F="",await R(!1),m(!1)}),document.getElementById("btn-sw-best")?.addEventListener("click",async()=>{if(p){L=!1,m(!1);try{const a=await p.rpc("relay.switchBest",{handoff:!1});a?.accountId&&(v(`已切至最充裕号：${a.alias||""}`),Be(a.accountId))}catch(a){v(a instanceof Error?a.message:"切换失败"),m(!1)}}}),document.getElementById("btn-sw-acc-settings")?.addEventListener("click",()=>j("account_settings")),document.getElementById("btn-sw-relay-conn")?.addEventListener("click",()=>j("relay_settings")),document.getElementById("btn-refresh-snapshot")?.addEventListener("click",async()=>{v("正在同步电脑端状态…",1200),F="",await R(!1),m(!1)}),document.querySelectorAll("[data-open-group]").forEach(a=>{a.addEventListener("click",()=>{const d=a.dataset.openGroup;d&&(T=d,f="group_chat",de="",m(!0),ve(d,!1))})}),document.getElementById("btn-back-groups")?.addEventListener("click",()=>{T=null,f="groups",m(!1),R(!0)}),document.getElementById("btn-refresh-chat")?.addEventListener("click",()=>{r&&(C="",A(r,!1))}),document.getElementById("btn-refresh-group")?.addEventListener("click",()=>{T&&(de="",ve(T,!1))}),document.getElementById("btn-new-chat")?.addEventListener("click",async()=>{if(!(!r||!p))try{await p.rpc("relay.newChat",{accountId:r}),H.delete(r),fe.delete(r),C="",v("已开启新对话"),m(!0),window.setTimeout(()=>r&&void A(r,!0),1200)}catch(a){v(a instanceof Error?a.message:"开启新对话失败")}}),document.getElementById("btn-handoff-chat")?.addEventListener("click",async()=>{if(!(!r||!p)){v("正在提取上下文并切换最充裕号…");try{const a=await p.rpc("relay.switchBest",{currentAccountId:r,handoff:!0});a?.accountId&&(v(`已续聊切换至 ${a.alias||"最充裕号"}`),Be(a.accountId))}catch(a){v(a instanceof Error?a.message:"跨号续聊失败")}}}),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Je()),document.getElementById("btn-toggle-prompts")?.addEventListener("click",()=>{K=!K,m(!1)}),document.querySelectorAll("[data-quick-prompt]").forEach(a=>{a.addEventListener("click",()=>{const d=document.getElementById("chat-input");if(!d)return;d.value=a.dataset.quickPrompt||"",W(d),K=!1,m(!1);const h=document.getElementById("chat-input");h&&(h.value=a.dataset.quickPrompt||"",W(h),h.focus())})}),document.querySelectorAll("[data-mention]").forEach(a=>{a.addEventListener("click",()=>{const d=document.getElementById("group-input");if(!d)return;const h=a.dataset.mention||"";d.value=d.value?`${d.value.trimEnd()} ${h}`:h,W(d),d.focus()})});const s=document.getElementById("chat-input");s?.addEventListener("input",()=>W(s));const n=document.getElementById("group-input");n?.addEventListener("input",()=>W(n));const i=document.getElementById("app"),o=a=>{i?.classList.toggle("kb-open",a)};s?.addEventListener("focus",()=>o(!0)),s?.addEventListener("blur",()=>window.setTimeout(()=>o(!1),120)),n?.addEventListener("focus",()=>o(!0)),n?.addEventListener("blur",()=>window.setTimeout(()=>o(!1),120));const l=async()=>{const a=document.getElementById("chat-input");if(!a||!r||!p||G)return;const d=a.value.trim();if(!d)return;const h=r;G=!0,a.value="",W(a),fe.set(h,{text:d,atMs:Date.now()}),Ee(h);const w=document.getElementById("btn-send-chat");w&&(w.disabled=!0);try{await p.rpc("relay.sendChat",{accountId:h,text:d},35e3),window.setTimeout(()=>r===h&&void A(h,!0),900)}catch(g){v(g instanceof Error?g.message:"发送失败")}finally{G=!1;const g=document.getElementById("btn-send-chat");g&&(g.disabled=!1)}};document.getElementById("btn-send-chat")?.addEventListener("click",()=>void l()),s?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),l())});const u=async()=>{const a=document.getElementById("group-input");if(!a||!T||!p||G)return;const d=a.value.trim();if(!d)return;const h=T;G=!0,a.value="",W(a);const w=document.getElementById("btn-send-group");w&&(w.disabled=!0);try{await p.rpc("relay.sendGroup",{groupId:h,text:d},35e3),await ve(h,!0)}catch(g){v(g instanceof Error?g.message:"群聊发送失败")}finally{G=!1;const g=document.getElementById("btn-send-group");g&&(g.disabled=!1)}};document.getElementById("btn-send-group")?.addEventListener("click",()=>void u()),n?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),u())}),document.getElementById("btn-copy-pair-url")?.addEventListener("click",async()=>{if(!p)return;const a=st(p.config);try{await navigator.clipboard.writeText(a),v("已复制完整配对链接，可在 Safari 直接打开")}catch{v("请直接复制浏览器地址栏链接即可",2800)}}),document.getElementById("btn-reconnect")?.addEventListener("click",()=>{p&&(Me(p.config),v("正在重新连接…"))}),document.getElementById("btn-unpair")?.addEventListener("click",()=>{p?.destroy(),p=null,$=null,H.clear(),he.clear(),ke.clear(),be(),Ce.clear(),ce.clear(),r=null,T=null,L=!1,M=!1,nt(),v("已解除配对"),m(!1)})}window.addEventListener("message",e=>{const t=document.getElementById("space-live-iframe");if(!t||!t.contentWindow||e.source!==t.contentWindow)return;const s=e.data;!s||s.type!=="__muse_phone_space_act__"||!ge||s.nonce!==ge||f!=="spaces"||!E||D||Y("clickAct",{actId:typeof s.actId=="string"?s.actId:"",label:typeof s.label=="string"?s.label:"",wantSnapshot:!1})});if("serviceWorker"in navigator&&window.location.protocol!=="file:"){let e=!1;navigator.serviceWorker.addEventListener("controllerchange",()=>{e||(e=!0,window.location.reload())}),window.addEventListener("load",()=>{navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).then(t=>{t.update().catch(()=>{}),document.addEventListener("visibilitychange",()=>{document.hidden||t.update().catch(()=>{})})}).catch(()=>{})})}const xt=at(),De=xt||et();De?Me(De):m(!1);
