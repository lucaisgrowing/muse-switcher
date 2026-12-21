(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))n(i);new MutationObserver(i=>{for(const o of i)if(o.type==="childList")for(const c of o.addedNodes)c.tagName==="LINK"&&c.rel==="modulepreload"&&n(c)}).observe(document,{childList:!0,subtree:!0});function s(i){const o={};return i.integrity&&(o.integrity=i.integrity),i.referrerPolicy&&(o.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?o.credentials="include":i.crossOrigin==="anonymous"?o.credentials="omit":o.credentials="same-origin",o}function n(i){if(i.ep)return;i.ep=!0;const o=s(i);fetch(i.href,o)}})();const Ce="muse_mobile_relay_conn_v1";function et(e){const t=e.length%4===0?"":"=".repeat(4-e.length%4),s=(e+t).replace(/-/g,"+").replace(/_/g,"/"),n=atob(s),i=new Uint8Array(n.length);for(let o=0;o<n.length;o++)i[o]=n.charCodeAt(o);return i}function Ue(e){let t="";for(let s=0;s<e.length;s++)t+=String.fromCharCode(e[s]);return btoa(t)}function He(e){const t=atob(e),s=new Uint8Array(t.length);for(let n=0;n<t.length;n++)s[n]=t.charCodeAt(n);return s}function We(e,t){const s=(e||"").trim();if(!s)return null;let n="",i=t||"";if(s.includes("#")){const m=s.indexOf("#"),b=s.slice(0,m);if(n=s.slice(m+1),/^https?:\/\//i.test(b))try{i=new URL(b).origin}catch{}}else if(s.includes("?")){const m=s.indexOf("?"),b=s.slice(0,m);if(n=s.slice(m+1),/^https?:\/\//i.test(b))try{i=new URL(b).origin}catch{}}else if(s.includes("="))n=s;else return null;const o=new URLSearchParams(n),c=(o.get("relay")||"").trim(),d=(o.get("room")||"").trim(),a=(o.get("key")||"").trim();if(c&&d&&a&&/^(?:https?|wss?):\/\//i.test(c))return{mode:"relay",relayUrl:c.replace(/\/+$/,""),roomId:d,e2eeKey:a};const u=(o.get("pair")||o.get("token")||"").trim(),p=(o.get("host")||i||"").trim().replace(/\/+$/,"");return u&&p&&/^https?:\/\//i.test(p)?{mode:"lan",hostUrl:p,token:u}:null}function tt(){try{const e=localStorage.getItem(Ce);if(!e)return null;const t=JSON.parse(e);if(t&&t.mode==="lan"&&t.hostUrl&&t.token||t&&t.mode==="relay"&&t.relayUrl&&t.roomId&&t.e2eeKey)return t}catch{}return null}function st(e){return e.mode==="relay"?`#relay=${encodeURIComponent(e.relayUrl)}&room=${encodeURIComponent(e.roomId)}&key=${encodeURIComponent(e.e2eeKey)}`:typeof window<"u"&&window.location.origin===e.hostUrl?`#pair=${encodeURIComponent(e.token)}`:`#host=${encodeURIComponent(e.hostUrl)}&pair=${encodeURIComponent(e.token)}`}function nt(e){return`${typeof window<"u"?`${window.location.origin}${window.location.pathname}`:"https://museswitcher.org/mobile/"}${st(e)}`}function Ge(e){try{window.location.hash&&window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}`)}catch{}}function Ye(e){try{localStorage.setItem(Ce,JSON.stringify(e))}catch{}Ge()}function at(){try{localStorage.removeItem(Ce)}catch{}try{window.history.replaceState(null,"",window.location.pathname+window.location.search)}catch{}}function it(){const e=window.location.hash||"";if(!e||e.length<4)return null;const t=We(window.location.href,window.location.origin);return t&&Ye(t),t}class rt{constructor(t,s){this.ws=null,this.cryptoKey=null,this.pending=new Map,this.reconnectTimer=null,this.pingTimer=null,this.lastRxAt=0,this.onWakeBound=null,this.destroyed=!1,this.status={connected:!1,hostOnline:!1,latencyMs:null,error:null},this.cfg=t,this.onStatusChange=s}get config(){return this.cfg}emitStatus(t){this.status={...this.status,...t},this.onStatusChange(this.status)}async connect(){if(this.cfg.mode==="lan"){this.emitStatus({connected:!0,hostOnline:!0,error:null});return}if(!this.cryptoKey){let t;try{t=et(this.cfg.e2eeKey)}catch{this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效，请重新扫码配对"});return}if(t.length!==32){this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效（需 32 字节）"});return}const s=t.buffer.slice(t.byteOffset,t.byteOffset+t.byteLength);this.cryptoKey=await crypto.subtle.importKey("raw",s,"AES-GCM",!1,["encrypt","decrypt"])}this.attachWakeListeners(),this.openWebSocket()}attachWakeListeners(){this.onWakeBound||typeof window>"u"||(this.onWakeBound=()=>{if(this.destroyed||this.cfg.mode!=="relay"||typeof document<"u"&&document.visibilityState==="hidden")return;const t=this.lastRxAt>0&&Date.now()-this.lastRxAt>2e4;if(!this.ws||this.ws.readyState!==WebSocket.OPEN||t)this.forceReconnect();else try{this.ws.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}},window.addEventListener("online",this.onWakeBound),window.addEventListener("focus",this.onWakeBound),typeof document<"u"&&document.addEventListener("visibilitychange",this.onWakeBound))}forceReconnect(){if(this.destroyed||this.cfg.mode!=="relay")return;this.reconnectTimer&&(window.clearTimeout(this.reconnectTimer),this.reconnectTimer=null),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null);const t=this.ws;if(this.ws=null,t){t.onclose=null,t.onerror=null,t.onmessage=null;try{t.close()}catch{}}this.openWebSocket()}openWebSocket(){if(this.destroyed||this.cfg.mode!=="relay"||this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const s=`${this.cfg.relayUrl.replace(/^http:\/\//i,"ws://").replace(/^https:\/\//i,"wss://")}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;try{const n=new WebSocket(s);this.ws=n,this.lastRxAt=Date.now(),n.onopen=()=>{this.ws===n&&(this.lastRxAt=Date.now(),this.emitStatus({connected:!0,error:null}),this.pingTimer&&window.clearInterval(this.pingTimer),this.pingTimer=window.setInterval(()=>{if(!(this.ws!==n||n.readyState!==WebSocket.OPEN)){if(Date.now()-this.lastRxAt>34e3){this.forceReconnect();return}try{n.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}}},15e3))},n.onmessage=i=>{this.ws===n&&(this.lastRxAt=Date.now(),this.handleWsMessage(String(i.data||"")))},n.onerror=()=>{this.ws===n&&this.emitStatus({error:"中继连接异常，正在重试…"})},n.onclose=()=>{this.ws===n&&(this.ws=null,this.emitStatus({connected:!1,hostOnline:!1}),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null),this.destroyed||(this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.reconnectTimer=window.setTimeout(()=>this.openWebSocket(),2200)))}}catch(n){this.emitStatus({connected:!1,hostOnline:!1,error:n instanceof Error?n.message:"无法建立 WebSocket 连接"})}}async handleWsMessage(t){let s;try{s=JSON.parse(t)}catch{return}if(s.type==="presence"||s.type==="pong"){this.emitStatus({connected:!0,hostOnline:!!s.hostOnline,error:s.hostOnline?null:"电脑端 Muse Switcher 暂未在线"});return}if(s.type==="error"){const n=typeof s.id=="string"?s.id:"",i=s.message==="host_offline"?"电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联":String(s.message||"中继返回错误");if(n&&this.pending.has(n)){const o=this.pending.get(n);window.clearTimeout(o.timer),this.pending.delete(n),o.reject(new Error(i))}else this.emitStatus({hostOnline:s.message!=="host_offline",error:i});return}if(s.type==="e2ee"&&typeof s.iv=="string"&&typeof s.ct=="string"&&this.cryptoKey)try{const n=He(s.iv),i=He(s.ct),o=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),c=i.buffer.slice(i.byteOffset,i.byteOffset+i.byteLength),d=await crypto.subtle.decrypt({name:"AES-GCM",iv:o},this.cryptoKey,c),a=new TextDecoder().decode(d),u=JSON.parse(a);if(u.dir&&u.dir!=="h2c"||u.roomId&&this.cfg.mode==="relay"&&u.roomId!==this.cfg.roomId)return;if(u.id&&this.pending.has(u.id)){const p=this.pending.get(u.id);window.clearTimeout(p.timer),this.pending.delete(u.id),u.ok?p.resolve(u.data):p.reject(new Error(u.error||"桌面端执行失败"))}}catch{}}async rpc(t,s={},n=25e3){const i=performance.now();if(this.cfg.mode==="lan"){const p=new AbortController,m=window.setTimeout(()=>p.abort(),n);try{const b=await fetch(`${this.cfg.hostUrl}/api/rpc`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${this.cfg.token}`},body:JSON.stringify({method:t,params:s}),signal:p.signal});if(window.clearTimeout(m),b.status===401)throw new Error("配对令牌已失效，请在电脑端重新扫码配对");const B=await b.json(),L=Math.round(performance.now()-i);if(!B.ok)throw new Error(B.error||`请求失败 (${b.status})`);return this.emitStatus({connected:!0,hostOnline:!0,latencyMs:L,error:null}),B.data}catch(b){window.clearTimeout(m);const B=b instanceof Error&&b.name==="AbortError"?"请求超时，请检查手机与电脑是否在同一网络":b instanceof Error?b.message:"连接电脑失败";throw this.emitStatus({connected:!1,hostOnline:!1,error:B}),new Error(B)}}if(this.cryptoKey||await this.connect(),!this.ws||this.ws.readyState!==WebSocket.OPEN)throw this.openWebSocket(),new Error("正在连接公网加密中继，请稍候重试…");const o=`m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`,c=new TextEncoder().encode(JSON.stringify({id:o,method:t,params:s,ts:Date.now(),dir:"c2h",roomId:this.cfg.roomId})),d=crypto.getRandomValues(new Uint8Array(12)),a=await crypto.subtle.encrypt({name:"AES-GCM",iv:d},this.cryptoKey,c),u={v:1,type:"e2ee",id:o,iv:Ue(d),ct:Ue(new Uint8Array(a))};return new Promise((p,m)=>{const b=window.setTimeout(()=>{this.pending.delete(o),m(new Error("远程响应超时，请确认电脑端在线"))},n);this.pending.set(o,{resolve:B=>{this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Math.round(performance.now()-i),error:null}),p(B)},reject:m,timer:b}),this.ws.send(JSON.stringify(u))})}destroy(){this.destroyed=!0,this.onWakeBound&&typeof window<"u"&&(window.removeEventListener("online",this.onWakeBound),window.removeEventListener("focus",this.onWakeBound),typeof document<"u"&&document.removeEventListener("visibilitychange",this.onWakeBound),this.onWakeBound=null),this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.pingTimer&&window.clearInterval(this.pingTimer);for(const t of this.pending.values())window.clearTimeout(t.timer),t.reject(new Error("连接已关闭"));this.pending.clear();try{this.ws?.close()}catch{}this.ws=null}}const Fe="muse_mobile_last_account_v1",Ke="https://github.com/lucaisgrowing/muse-switcher",ot='<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.94c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>';let h=null,M={connected:!1,hostOnline:!1,latencyMs:null,error:null},x=null,v="account_chat",r=null,C=null,I=!1,T=!1,Me=!1,U=!1,z=!1,H=new Map,he=new Map,$e=new Map,fe=new Map,ee=null,re=!1,ae=!1,Q=0,se=null,S=null,oe="native",N=!1,ie=0,Z=0,be="";function ye(){ie+=1,Z+=1,S=null,U=!1,N=!1}let _e=new Map,ve=new Map,ce=new Map,F=!1,we=null,Se=null,Be=null,_="",de="",V="";function l(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function ke(e){const t=String(e||"").trim();return/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(t)?t:""}function je(e){const t=String(e||"").trim();return/^https?:\/\/[^\s"'<>]+$/i.test(t)?t:ke(t)}function Oe(e){const t=String(e||"").trim();return!t||/[<>;{}()\\]|url\s*\(|expression\s*\(/i.test(t)?"":t.slice(0,64)}function qe(e,t){const s=String(e||"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"");try{const i=new DOMParser().parseFromString(s,"text/html");return i.querySelectorAll("script, iframe, object, embed, applet, frame, frameset, meta[http-equiv], base").forEach(o=>o.remove()),i.querySelectorAll("*").forEach(o=>{for(const c of Array.from(o.attributes)){const d=c.name.toLowerCase(),a=c.value.trim();(d.startsWith("on")||d==="srcdoc"||(d==="href"||d==="src"||d==="action"||d==="formaction"||d==="xlink:href")&&/^(?:javascript|vbscript|data:text\/html):/i.test(a.replace(/[\s\u0000-\u001f]+/g,"")))&&o.removeAttribute(c.name)}}),t?`<!doctype html>
${i.documentElement.outerHTML}`:i.body.innerHTML}catch{return l(s)}}function lt(){const e=new Uint8Array(12);return typeof crypto<"u"&&crypto.getRandomValues&&crypto.getRandomValues(e),Array.from(e,t=>t.toString(16).padStart(2,"0")).join("")||String(Date.now())}function Ve(e){const t=String(e||"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"").trim();let s=l(t);return s=s.replace(/```([\s\S]*?)```/g,(n,i)=>`<pre><code>${i.trim()}</code></pre>`),s=s.replace(/`([^`\n]+)`/g,"<code>$1</code>"),s=s.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>"),s=s.replace(/(https?:\/\/[^\s<>"')]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'),s}function g(e,t=2200){we=e,Re(),Se&&window.clearTimeout(Se),Se=window.setTimeout(()=>{we=null,Re()},t)}function Re(){let e=document.getElementById("muse-mobile-toast");if(!we){e?.remove();return}e||(e=document.createElement("div"),e.id="muse-mobile-toast",e.className="toast",document.body.appendChild(e)),e.textContent=we}function X(e){return(e||"M").trim().slice(0,1).toUpperCase()}function ct(e){try{localStorage.setItem(Fe,e)}catch{}}function dt(){try{return localStorage.getItem(Fe)}catch{return null}}function Ae(){return[...x?.accounts??[]].sort((t,s)=>+!!s.pinned-+!!t.pinned)}function J(){const e=Ae();if(e.length===0){r=null;return}if(r&&e.some(s=>s.id===r))return;const t=dt();if(t&&e.some(s=>s.id===t)){r=t;return}if(x?.activeAccountId&&e.some(s=>s.id===x.activeAccountId)){r=x.activeAccountId;return}r=e[0].id}function te(){return h?M.connected&&M.hostOnline?"ok":M.connected?"warn":"err":""}function ue(e){return e.botState==="needs_auth"?"warn":e.botState==="working"?"working":e.authState==="authenticated"?"ok":e.authState==="logged_out"?"err":""}function Ee(e){const t=e.quotaDetail;if(t){const n=t.planUsedPercent??e.quotaPercent??0;return n>=99&&t.extraLabel?{pct:t.extraUsedPercent??0,label:`基础满 · 额外 ${t.extraUsedPercent??0}%`,isExtra:!0}:{pct:n,label:`${t.planLabel||"基础"} ${n}%`,isExtra:!1}}const s=e.quotaPercent??0;return{pct:s,label:e.quotaText||(e.quotaPercent!=null?`已用 ${s}%`:"在线"),isExtra:!1}}function Y(e){e.style.height="auto",e.style.height=`${Math.min(118,Math.max(32,e.scrollHeight))}px`}function ze(e){const t=H.get(e.id),s=ve.get(e.id),n=[...t?.messages??[]];s&&Date.now()-s.atMs<45e3&&(n.some(m=>m.role==="user"&&m.content.trim()===s.text.trim())||n.push({role:"user",content:s.text}));const i=!!(t?.isGenerating||e.botState==="working"),o=!!(t?.hasPendingApproval||e.botState==="needs_auth"),c=n.reduce((p,m)=>p+(m.images?.length||0)*100+(m.videos?.length||0)*10+(m.links?.length||0),0),d=`${e.id}|${i?1:0}|${o?1:0}|${n.length}|${c}|${n[n.length-1]?.content.slice(-80)||""}|${t?1:0}`;if(!t&&n.length===0)return{fp:d,isWorking:i,needsApproval:o,html:`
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
          </div>`+n.map((p,m)=>{const B=(m>0?n[m-1].role:null)!==p.role,L=Array.isArray(p.images)&&p.images.length>0?`<div class="msg-imgs">${p.images.map($=>je($)).filter(Boolean).map($=>`<img class="msg-img" src="${l($)}" alt="" loading="lazy" />`).join("")}</div>`:"",j=Array.isArray(p.videos)&&p.videos.length>0?`<div class="msg-videos">${p.videos.map($=>{const O=je($.poster),me=$.url&&/^https?:\/\/[^\s"'<>]+$/i.test($.url)?$.url:"";return me?`<div class="msg-video-card"><video class="msg-video" controls playsinline preload="metadata"${O?` poster="${l(O)}"`:""} src="${l(me)}"></video></div>`:`<div class="msg-video-card">${O?`<img class="msg-img" src="${l(O)}" alt="" loading="lazy" />`:""}<div class="msg-video-badge">🎬 视频已生成 · 可在电脑端查看或下载原片</div></div>`}).join("")}</div>`:"",y=Array.isArray(p.links)&&p.links.length>0?`<div class="msg-links">${p.links.filter($=>$&&typeof $.url=="string"&&/^https?:\/\/[^\s"'<>]+$/i.test($.url)).map($=>`<a class="msg-link-chip" href="${l($.url)}" target="_blank" rel="noopener noreferrer">🔗 ${l($.label||$.url)}</a>`).join("")}</div>`:"",w=p.content?Ve(p.content):"",k=p.role==="user"?"user":"assistant",E=B?k==="assistant"?`<div class="msg-sender">
                    <span class="msg-mini-av">${e.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(X(e.alias))}</span>
                    <span>${l(e.alias)}</span>
                  </div>`:'<div class="msg-sender user-side"><span>我</span></div>':"";return`
            <div class="msg-row ${k}">
              ${E}
              <div class="bubble">${w}${L}${j}${y}</div>
            </div>
          `}).join("");return{fp:d,isWorking:i,needsApproval:o,html:a+(i?`<div class="msg-row assistant">
        <div class="bubble" style="display:inline-flex;align-items:center;gap:9px;color:var(--text-muted)">
          <span class="typing-dots"><i></i><i></i><i></i></span>
          <span style="font-size:13.5px">Muse 正在思考回复…</span>
        </div>
      </div>`:"")}}function Je(e){const t=e?.messages??[],s=t[t.length-1],n=`${e?.id||""}|${t.length}|${s?.status||""}|${s?.content.slice(-80)||""}`;if(t.length===0)return{fp:n,html:'<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>'};const i=t.map(o=>{const c=o.role==="user",d=o.status==="streaming"||o.status==="pending"?'<span class="badge working"><span class="pulse-dot"></span>回复中</span>':o.status==="error"||o.status==="needs_auth"?`<span class="badge err">${o.status==="needs_auth"?"待授权":"失败"}</span>`:"";return`
        <div class="msg-row ${c?"user":"assistant"}">
          ${c?"":`<div class="msg-sender">${l(o.senderName)} ${d}</div>`}
          <div class="bubble">${Ve(o.content||o.error||(o.status==="pending"?"等待响应…":""))}</div>
        </div>
      `}).join("");return{fp:n,html:i}}function D(){const e=h?M.hostOnline?`${h.config.mode==="relay"?"E2EE":"LAN"}${M.latencyMs!=null?` · ${M.latencyMs}ms`:""}`:M.error?"重连中":"连接中":"手机互联";return`
    <div class="brand-bar">
      <div class="brand-bar-left">
        <img class="brand-mini-ico" src="./icon-192.png" alt="" />
        <span class="brand-title">Muse Switcher</span>
      </div>
      <div class="brand-bar-right">
        ${h?`<button class="brand-status-pill ${v==="relay_settings"?"active":""}" id="btn-open-relay-settings" title="Relay 手机互联连接设置" aria-label="Relay 连接设置">
                <span class="conn-dot ${te()}"></span>
                <span id="brand-status-text">${l(e)}</span>
              </button>`:`<span class="brand-status-pill">
                <span class="conn-dot ${te()}"></span>
                <span>${l(e)}</span>
              </span>`}
        <a class="brand-gh-link" href="${Ke}" target="_blank" rel="noopener noreferrer" title="Muse Switcher GitHub" aria-label="GitHub 开源仓库">
          ${ot}
        </a>
      </div>
    </div>
  `}function W(){if(!h)return"";const e=x?.groups.length??0,t=v==="account_chat",s=v==="spaces",n=v==="groups"||v==="group_chat",i=v==="account_settings";return`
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
  `}function ut(){if(!T)return"";const e=r?x?.accounts.find(i=>i.id===r):null,t=r?he.get(r):null,s=t?.threads??[],n=t?.newSideChatLabel?`+ ${t.newSideChatLabel.replace(/^\+\s*/,"")}`:"+ 新对话";return`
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
        ${Me&&s.length===0?'<div class="empty-state" style="padding:24px 12px">正在从电脑端同步旁聊列表…</div>':s.length===0?`<div class="empty-state" style="padding:20px 12px">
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
  `}function pt(){return`
    <header class="app-header">
      ${D()}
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
  `}function G(){if(!I)return"";const e=Ae();return`
    <div class="switcher-backdrop" id="switcher-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="切换 Muse 账号">
      <div class="sheet-grabber-wrap" id="btn-close-sheet">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span class="conn-dot ${te()}"></span>
          <span>切换 Muse 账号 (${e.length})</span>
        </div>
        <button class="icon-btn" id="btn-sw-refresh" style="width:30px;height:30px" title="同步状态与额度" aria-label="同步状态">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
      ${e.length>0?`<div class="avatar-rail">
              ${e.map(t=>`
                    <button class="avatar-rail-btn ${v==="account_chat"&&r===t.id?"active":""}" data-switch-account="${l(t.id)}">
                      <div class="sw-av-wrap">
                        <div class="avatar lg">${t.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(X(t.alias))}</div>
                        <span class="sw-status-dot ${ue(t)}"></span>
                      </div>
                      <span class="avatar-rail-name">${l(t.alias)}</span>
                    </button>
                  `).join("")}
            </div>`:""}
      <div class="switcher-list">
        ${e.length===0?'<div class="empty-state" style="padding:20px 10px">暂无账号，请先在电脑端添加</div>':e.map(t=>{const s=v==="account_chat"&&r===t.id,n=Ee(t),i=t.botState==="needs_auth"?'<span class="badge warn">待授权</span>':t.botState==="working"?'<span class="badge working"><span class="pulse-dot"></span>工作中</span>':"";return`
                    <button class="switcher-item ${s?"active":""}" data-switch-account="${l(t.id)}">
                      <div class="sw-meta">
                        <div class="sw-name-row">
                          <span class="sw-name">${t.pinned?"📌 ":""}${l(t.alias)}</span>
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
  `}function Xe(){const e=Ae(),t=e.find(i=>i.id===r)||e[0]||null,s=e.some(i=>i.botState==="needs_auth"),n=e.length;return`
    <button class="composer-av-btn" data-open-switcher="1" aria-expanded="${I?"true":"false"}" aria-label="切换 Muse 账号">
      <div class="composer-av-circle">
        ${t?.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(X(t?.alias||"M"))}
      </div>
      ${s?'<span class="composer-av-badge warn">!</span>':n>1?`<span class="composer-av-badge">${n}</span>`:""}
    </button>
  `}function ht(e){const t=e?x?.accounts.find(a=>a.id===e):null;if(!t)return`
      <header class="app-header">
        ${D()}
        <div class="header-main-row">
          <div class="header-left">
            <span class="conn-dot ${te()}"></span>
            <div>
              <div class="header-title">正在同步账号</div>
              <div class="header-sub">${l(M.error||"正在连接电脑端…")}</div>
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
        <div class="empty-state">${x?"电脑端还没有添加 Muse 账号":"正在连接电脑端 Muse Switcher…"}</div>
      </main>
      ${W()}
      ${G()}
    `;const s=ze(t);_=s.fp;const n=x?.quickPrompts??[],i=Ee(t),c=!!he.get(t.id)?.threads?.some(a=>a.unread),d=s.isWorking?"Muse 正在回复…":M.error?M.error:i.label;return`
    <header class="app-header">
      ${D()}
      <div class="header-main-row">
        <button class="icon-btn hamburger-btn" id="btn-open-threads" title="旁聊与会话列表" aria-label="旁聊列表">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="16" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          ${c?'<span class="unread-dot"></span>':""}
        </button>
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(X(t.alias))}</div>
            <span class="sw-status-dot ${ue(t)}"></span>
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${l(t.alias)}</span>
              <svg class="header-chevron ${I?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub" id="chat-header-sub">${l(d)}</div>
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
    ${z&&n.length?`<div class="quick-chips">
            ${n.map(a=>`<button class="chip" data-quick-prompt="${l(a.content)}">${l(a.label)}</button>`).join("")}
          </div>`:""}
    <div class="composer-bar">
      ${Xe()}
      <div class="composer-pill">
        ${n.length?`<button class="composer-inline-btn ${z?"active":""}" id="btn-toggle-prompts" title="快捷指令" aria-label="快捷指令">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>
              </button>`:""}
        <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${l(t.alias)} 发消息…"></textarea>
        <button id="btn-send-chat" class="send-btn" ${F?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${W()}
    ${ut()}
    ${G()}
  `}function mt(e){be=lt();const s=`<script>
(function(){
var __nonce = ${JSON.stringify(be)};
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
</style>`;if(e.spaceIsFullDoc&&e.spaceHtml){let y=qe(e.spaceHtml,!0);const w='<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />';return/<head[^>]*>/i.test(y)?y=y.replace(/<head([^>]*)>/i,`<head$1>${w}${n}`):y=`${w}${n}${y}`,/<\/body>/i.test(y)?y=y.replace(/<\/body>/i,`${s}</body>`):y+=s,y}const i=(e.spaceCss||"").replace(/<\/style/gi,"<\\/style"),o=qe(e.spaceHtml||"",!1),c=(e.spaceLinks??[]).filter(y=>/^https?:\/\//i.test(y)).slice(0,16).map(y=>`<link rel="stylesheet" href="${l(y)}" />`).join(`
`),d=/^https?:\/\//i.test(e.spaceBaseUrl||"")?e.spaceBaseUrl:/^https?:\/\//i.test(e.url||"")?e.url:"https://muse.ai/",a=e.spaceHtmlClass?` class="${l(e.spaceHtmlClass)}"`:"",u=e.spaceHtmlTheme?` data-theme="${l(e.spaceHtmlTheme)}"`:"",p=e.spaceHtmlStyle?` style="${l(e.spaceHtmlStyle)}"`:"",m=Oe(e.spaceBg),b=Oe(e.spaceColor),L=!m||m==="rgba(0, 0, 0, 0)"||m==="transparent"?"":`background:${m};`,j=b?`color:${b};`:"";return`<!doctype html>
<html${a}${u}${p}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />
<base href="${l(d)}" target="_blank" />
${c}
<style>${i}</style>
${n}
<style>
  html, body { ${L} ${j} }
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
</html>`}function ft(){const e=r?x?.accounts.find(c=>c.id===r):null;if(ee!==!1&&r){const c=fe.get(r),d=ke(c?.snapshotDataUrl),a=!!d;return`
      <header class="app-header">
        ${D()}
        <div class="header-main-row">
          <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
            <div class="sw-av-wrap">
              <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(X(e?.alias||"M"))}</div>
              ${e?`<span class="sw-status-dot ${ue(e)}"></span>`:""}
            </div>
            <div style="min-width:0;text-align:left">
              <div class="header-title-row">
                <span class="header-title">空间 · ${l(e?.alias||"Muse")}</span>
                <svg class="header-chevron ${I?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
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
                <img id="mobile-mirror-img" src="${l(d)}" alt="Muse 空间" draggable="false" style="max-width:100%;max-height:100%;width:auto;height:auto;display:block;pointer-events:none;background:#fff" />
              </div>`:`<div class="empty-state" style="padding:36px 20px">
                <div style="font-size:14px;font-weight:600;margin-bottom:6px">正在加载 ${l(e?.alias||"Muse")} 手机空间…</div>
                <div style="font-size:12px;color:var(--text-muted)">首次打开会同步该账号的 Muse 手机网页，约需 2–3 秒</div>
              </div>`}
        <div id="mobile-mirror-busy" class="space-mirror-progress" style="display:${re?"block":"none"}">
          <div class="space-mirror-progress-bar"></div>
        </div>
      </div>
      ${W()}
      ${G()}
    `}if(S&&S.accountId===r){const c=S,d=c.tabs??[],a=c.items??[],u=c.actions??[],p=c.messages??[],m=(c.spaceHtml||"").trim(),b=/<(?:img|svg|table|canvas|h1|h2|h3|article|section|button)/i.test(m),B=typeof c.visibleTextLen=="number"?c.visibleTextLen:m.replace(/<[^>]+>/g,"").trim().length,L=m.length>=40&&(B>=10||b||!!c.spaceIsFullDoc),j=ke(c.snapshotDataUrl),y=!!j,w=c.diag?`来源: ${c.diag.source||"main"} · 子帧: ${c.diag.childFrames??0}/${c.diag.iframeCount??0}`:"";return`
      <header class="app-header">
        ${D()}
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
      ${L?`<div class="space-full-wrap">
              <iframe id="space-live-iframe" class="space-full-iframe" sandbox="allow-scripts"></iframe>
              ${N||U?'<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>':""}
            </div>`:y?`<div class="space-full-wrap" style="overflow-y:auto;-webkit-overflow-scrolling:touch">
                <div class="space-snap-stage" id="space-mirror-stage" style="width:100%">
                  <img class="space-mirror-img" id="space-mirror-img" src="${l(j)}" alt="${l(c.title)}" draggable="false" />
                </div>
                ${N||U?'<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>':""}
              </div>`:`<main class="main-scroll">
                ${d.length>0?`<div class="sub-tabs">
                        ${d.map(k=>`<button class="sub-tab ${k.active?"active":""}" data-open-space-href="${l(k.href||"")}" data-open-space-label="${l(k.label)}">${l(k.label)}</button>`).join("")}
                      </div>`:""}
                ${u.length>0?`<div class="action-pills">
                        ${u.slice(0,6).map(k=>`<button class="chip" data-space-action="${l(k.label)}">${l(k.label)}</button>`).join("")}
                      </div>`:""}
                ${a.length>0?`<div class="spaces-list" style="margin-bottom:12px">
                        ${a.map(k=>`
                          <button class="space-card" data-open-space-href="${l(k.href||"")}" data-open-space-label="${l(k.title)}">
                            <div class="space-card-meta">
                              <div class="space-card-title">${l(k.title)}</div>
                              ${k.subtitle?`<div class="space-card-sub">${l(k.subtitle)}</div>`:""}
                            </div>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>
                          </button>
                        `).join("")}
                      </div>`:""}
                <div class="card">
                  <h2>${l(c.title)}</h2>
                  <p style="margin-bottom:10px">空间内容正在电脑端加载，点击下方重新同步，或先在电脑端打开该空间。</p>
                  ${w?`<p style="font-size:11px;color:var(--text-muted);margin-bottom:10px">${l(w)}</p>`:""}
                  <div style="display:flex;gap:8px">
                    <button class="btn primary sm" id="btn-refresh-space-empty" style="flex:1">↻ 重新同步</button>
                    <button class="btn sm" id="btn-spaces-focus-desktop" style="flex:1">🖥️ 电脑端显示</button>
                  </div>
                </div>
              </main>`}
      ${W()}
      ${G()}
    `}const t=r?$e.get(r):null,s=r?he.get(r)?.spaces??[]:[],n=t?.items&&t.items.length>0?t.items.filter(c=>!c.isToggle&&c.title&&c.title.length>=2).slice(0,24).map((c,d)=>({id:c.href||`sp_item_${d}`,title:c.title,preview:c.subtitle||"",href:c.href||""})):[],i=(t?.spaces&&t.spaces.length>0?t.spaces:s.length>0?s:n)??[],o=t?.newSpaceLabel||"";return`
    <header class="app-header">
      ${D()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(X(e?.alias||"M"))}</div>
            ${e?`<span class="sw-status-dot ${ue(e)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">空间 · ${l(e?.alias||"Muse")}</span>
              <svg class="header-chevron ${I?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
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
      ${U&&i.length===0?`<div class="skeleton-wrap">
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
    ${W()}
    ${G()}
  `}function vt(){const e=x?.groups??[];return`
    <header class="app-header">
      ${D()}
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
    ${W()}
    ${G()}
  `}function gt(e){const t=ce.get(e)||x?.groups.find(i=>i.id===e),s=Je(t);de=s.fp;const n=t?.members??[];return`
    <header class="app-header">
      ${D()}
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
      ${n.map(i=>`<button class="chip" data-mention="@${l(i.name)} ">@${l(i.name)}</button>`).join("")}
    </div>
    <div class="composer-bar">
      ${Xe()}
      <div class="composer-pill">
        <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
        <button id="btn-send-group" class="send-btn" ${F?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${W()}
    ${G()}
  `}function bt(){const e=r?x?.accounts.find(d=>d.id===r):null,t=e?.quotaDetail,s=e?Ee(e):null,n=_e.get(`${r||""}:settings`),i=n?.tabs??[],o=n?.items??[],c=n?.actions??[];return`
    <header class="app-header">
      ${D()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(X(e?.alias||"M"))}</div>
            ${e?`<span class="sw-status-dot ${ue(e)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${l(e?.alias||"Muse")} · 账号设置</span>
              <svg class="header-chevron ${I?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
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
        ${i.length>0?`<div class="sub-tabs">
                ${i.map(d=>`<button class="sub-tab ${d.active?"active":""}" data-open-settings-href="${l(d.href||"")}" data-open-settings-label="${l(d.label)}">${l(d.label)}</button>`).join("")}
              </div>`:""}
        ${c.length>0?`<div class="action-pills">
                ${c.slice(0,6).map(d=>`<button class="chip" data-open-settings-label="${l(d.label)}">${l(d.label)}</button>`).join("")}
              </div>`:""}
        ${U&&!n?`<div class="skeleton-wrap">
                <div class="skel-bubble" style="width:100%;height:54px"></div>
                <div class="skel-bubble" style="width:100%;height:54px"></div>
              </div>`:o.length>0?`<div class="spaces-list">
                  ${o.slice(0,20).map(d=>`
                    <button class="space-card" data-open-settings-href="${l(d.href||"")}" data-open-settings-label="${l(d.title)}">
                      <div class="space-card-meta">
                        <div class="space-card-title">${l(d.title)}</div>
                        ${d.subtitle?`<div class="space-card-sub">${l(d.subtitle)}</div>`:""}
                      </div>
                      ${d.isToggle?`<span class="badge ${d.checked?"ok":""}">${d.checked?"已开启":"已关闭"}</span>`:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>'}
                    </button>
                  `).join("")}
                </div>`:n?.summaryText?`<div class="summary-pre">${l(n.summaryText)}</div>`:'<p style="margin-bottom:0">暂未读取到该账号的网页设置项，请点右上角 ↻ 重试或点上方「电脑端显示」直接查看。</p>'}
      </div>
    </main>
    ${W()}
    ${G()}
  `}function yt(){const e=h?.config;return`
    <header class="app-header">
      ${D()}
      <div class="header-main-row">
        <div class="header-left">
          <button class="icon-btn" id="btn-back-from-relay" aria-label="返回">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <div>
            <div class="header-title">Muse Relay 互联设置</div>
            <div class="header-sub">${l(M.hostOnline?"电脑端在线":M.error||"等待连接")}</div>
          </div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>手机互联连接状态</h2>
        <div class="kv-row"><span>连接方式</span><span>${e?.mode==="relay"?"公网端到端加密 Relay":"局域网 / Tailscale 直连"}</span></div>
        <div class="kv-row"><span>目标地址</span><span>${l(e?.mode==="relay"?e.relayUrl:e?.hostUrl||"-")}</span></div>
        <div class="kv-row"><span>电脑端主机</span><span>${l(x?.hostName||"-")} (${l(x?.platform||"-")})</span></div>
        <div class="kv-row"><span>桌面端版本</span><span>${x?.appVersion?`v${l(x.appVersion)}`:"-"}</span></div>
        <div class="kv-row"><span>往返延迟</span><span>${M.latencyMs!=null?`${M.latencyMs} ms`:"-"}</span></div>
        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button id="btn-copy-pair-url" class="btn" style="flex:1">复制配对链接</button>
          <button id="btn-reconnect" class="btn primary" style="flex:1">重新连接</button>
          <button id="btn-unpair" class="btn danger" style="flex:1">解除配对</button>
        </div>
      </div>
      <div class="card">
        <h2>关于 Muse Switcher</h2>
        <p style="margin-bottom:0">• <strong>iPhone Safari</strong>：点底部「分享」→「添加到主屏幕」，即可全屏秒开并记住配对。<br/>• <strong>开源项目</strong>：<a href="${Ke}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600">github.com/lucaisgrowing/muse-switcher</a></p>
      </div>
    </main>
    ${W()}
    ${G()}
  `}function xe(e){if(v!=="account_chat"||r!==e)return!1;const t=x?.accounts.find(d=>d.id===e),s=document.getElementById("chat-messages-scroll");if(!t||!s)return!1;const n=ze(t);if(n.fp===_)return!0;const i=s.scrollHeight-s.scrollTop-s.clientHeight<120;_=n.fp,s.innerHTML=n.html,Ze(),i&&(s.scrollTop=s.scrollHeight);const o=document.getElementById("chat-header-sub");if(o){const d=Ee(t);o.textContent=n.isWorking?"Muse 正在回复…":`${d.label}${M.latencyMs!=null?` · ${M.latencyMs}ms`:""}`}const c=document.getElementById("approval-banner-slot");return c&&(c.innerHTML=n.needsApproval?`<div class="approval-banner">
          <span>⚠️ 该账号有待确认的工具授权</span>
          <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
        </div>`:"",document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Qe())),!0}function wt(e){if(v!=="group_chat"||C!==e)return!1;const t=document.getElementById("chat-messages-scroll");if(!t)return!1;const s=ce.get(e)||x?.groups.find(o=>o.id===e),n=Je(s);if(n.fp===de)return!0;const i=t.scrollHeight-t.scrollTop-t.clientHeight<120;return de=n.fp,t.innerHTML=n.html,i&&(t.scrollTop=t.scrollHeight),!0}let De="";function f(e=!1){const t=document.getElementById("app");if(!t)return;const s=document.activeElement,n=s?.id||"",i=s&&(n==="chat-input"||n==="group-input"||n==="pair-url-input")?s.value:null;let o="";if(h?v==="group_chat"&&C?o=gt(C):v==="groups"?o=vt():v==="spaces"?(J(),o=ft()):v==="account_settings"?(J(),o=bt()):v==="relay_settings"?o=yt():(J(),o=ht(r)):o=pt(),o===De){if(e){const d=document.getElementById("chat-messages-scroll");d&&(d.scrollTop=d.scrollHeight)}return}if(De=o,t.innerHTML=o,i!==null&&n){const d=document.getElementById(n);d&&(d.value=i,d instanceof HTMLTextAreaElement&&Y(d),d.focus())}const c=document.getElementById("chat-messages-scroll");c&&e&&(c.scrollTop=c.scrollHeight),Et()}async function P(e=!0){if(h)try{const t=r,s=await h.rpc("relay.snapshot"),n=JSON.stringify({a:s.accounts.map(o=>[o.id,o.alias,o.authState,o.botState,o.quotaPercent,o.quotaText]),g:s.groups.map(o=>[o.id,o.messageCount])});x=s,J();const i=!t&&!!r;i||!I&&n!==V&&v!=="account_chat"?(V=n,f(i)):n!==V&&(V=n,r&&!xe(r)&&!I&&f(!1)),v==="account_chat"&&r&&(!H.has(r)||r!==t)&&A(r,!0)}catch(t){e||g(t instanceof Error?t.message:"刷新失败")}}async function A(e,t=!0){if(h)try{const s=H.has(e),n=await h.rpc("relay.getChat",{accountId:e});if(H.set(e,n),v==="account_chat"&&r===e){if(!xe(e))f(!s);else if(!s){const i=document.getElementById("chat-messages-scroll");i&&(i.scrollTop=i.scrollHeight)}}}catch(s){t||g(s instanceof Error?s.message:"读取对话失败")}}async function ge(e,t=!0){if(h)try{const s=ce.has(e),n=await h.rpc("relay.getGroup",{groupId:e});ce.set(e,n),v==="group_chat"&&C===e&&(wt(e)||f(!s))}catch(s){t||g(s instanceof Error?s.message:"读取群聊失败")}}function kt(){Be&&window.clearInterval(Be);let e=0;Be=window.setInterval(()=>{!h||document.hidden||(e+=1,v==="account_chat"&&r?(A(r,!0),e%4===0&&P(!0)):v==="spaces"&&r&&ee!==!1&&!re&&!ae?e%2===0&&R(r,"refresh",void 0,!0):v==="group_chat"&&C?ge(C,!0):P(!0))},2400)}async function Te(e){Ge(),h?.destroy(),h=new rt(e,t=>{M=t;const s=document.getElementById("brand-status-text"),n=document.getElementById("btn-open-relay-settings");if(s&&n){const i=t.hostOnline?`${e.mode==="relay"?"E2EE":"LAN"}${t.latencyMs!=null?` · ${t.latencyMs}ms`:""}`:t.error?"重连中":"连接中";s.textContent=i;const o=n.querySelector(".conn-dot");o&&(o.className=`conn-dot ${te()}`)}else{const i=document.querySelector(".conn-dot");i&&(i.className=`conn-dot ${te()}`)}}),f(!1),await h.connect(),e.mode==="relay"?window.setTimeout(()=>void P(!0),450):await P(!1),kt()}function Le(e){if(r=e,ct(e),I=!1,T=!1,z=!1,ye(),v==="spaces"){f(!1),ee!==!1?R(e,"openSpaces"):pe(e,!1);return}if(v==="account_settings"){f(!1),le(e,"settings",!1,{targetBucket:"settings"});return}v="account_chat",_="",f(!0),A(e,!1)}async function R(e,t,s,n=!1){if(!h||n&&(re||ae))return;se&&(window.clearTimeout(se),se=null);const i=++Q,o=c=>{re=c;const d=document.getElementById("mobile-mirror-busy");d&&(d.style.display=c?"block":"none")};ae=!0,n||o(!0);try{const c=fe.get(e),d=t==="openSpaces"||t==="reload"?18e3:11e3,a=await h.rpc("relay.mobileMirror",{accountId:e,action:t,rx:s?.rx,ry:s?.ry,deltaY:s?.deltaY,lastHash:t==="refresh"?c?.frameHash:void 0},d);if(ee=!0,n&&i<Q)return;if(a.unchanged&&c){fe.set(e,{...c,title:a.title||c.title,url:a.url||c.url});return}const u=!!c?.snapshotDataUrl,p=a.snapshotDataUrl?a:{...a,snapshotDataUrl:c?.snapshotDataUrl,frameHash:a.frameHash||c?.frameHash};if(fe.set(e,p),!n&&i===Q&&o(!1),v==="spaces"&&r===e){const m=document.getElementById("mobile-mirror-img"),b=ke(p.snapshotDataUrl);m&&u&&b?(m.style.transition="",m.style.transform="",m.src=b):f(!1)}(t==="tap"||t==="openSpaces"||t==="back")&&(se=window.setTimeout(()=>{se=null,v==="spaces"&&r===e&&!re&&!ae&&R(e,"refresh",void 0,!0)},950))}catch(c){const d=c instanceof Error?c.message:String(c);/未知 Relay 指令|unknown/i.test(d)?(ee=!1,v==="spaces"&&r===e&&(i===Q&&o(!1),f(!1),pe(e,!1))):!n&&i===Q&&g(d||"空间同步超时，请重试")}finally{i===Q&&(ae=!1,n||o(!1))}}async function Pe(e,t=!0){if(h){Me=!0,T&&f(!1);try{const s=await h.rpc("relay.listThreads",{accountId:e},18e3);he.set(e,s),Array.isArray(s.spaces)&&s.spaces.length>0&&$e.set(e,{accountId:e,title:"空间",url:s.url,spaces:s.spaces,navTabs:s.navTabs,newSpaceLabel:s.newSpaceLabel})}catch(s){t||g(s instanceof Error?s.message:"同步旁聊列表失败")}finally{Me=!1,(T||v==="account_chat")&&f(!1)}}}async function pe(e,t=!0){if(h){U=!0,v==="spaces"&&f(!1);try{const s=await h.rpc("relay.listSpaces",{accountId:e},2e4);$e.set(e,s)}catch(s){t||g(s instanceof Error?s.message:"同步空间列表失败")}finally{U=!1,v==="spaces"&&f(!1)}}}async function ne(e,t){if(!h||!r)return;const s=r,n=++ie;Z+=1,N=!1,U=!0,oe="native",g(t?`正在打开「${t}」…`:"正在同步当前空间…",1600),S&&f(!1);try{const i=await h.rpc("relay.openSpace",{accountId:s,href:e||void 0,label:t||void 0,wantSnapshot:!1},3e4);if(n!==ie||r!==s||v!=="spaces")return;S=i,i.messages&&i.messages.length>0&&H.set(s,{accountId:s,title:i.title,url:i.url,isGenerating:!!i.isGenerating,hasPendingApproval:!1,messages:i.messages})}catch(i){n===ie&&g(i instanceof Error?i.message:"打开空间失败")}finally{n===ie&&(U=!1,f(!1))}}async function K(e,t){if(!h||!r||!S||N)return;const s=r,n=++Z,i=S.title,o=S.cropRect||void 0;N=!0,f(!1);try{const c=await h.rpc("relay.interactSpace",{accountId:s,action:e,title:i,cropRect:o,rx:t?.rx,ry:t?.ry,deltaY:t?.deltaY,actId:t?.actId,label:t?.label,wantSnapshot:t?.wantSnapshot??(oe==="snapshot"||e==="snapshot")},26e3);if(n!==Z||r!==s||v!=="spaces")return;S=c,c.messages&&c.messages.length>0&&H.set(s,{accountId:s,title:c.title,url:c.url,isGenerating:!!c.isGenerating,hasPendingApproval:!1,messages:c.messages})}catch(c){n===Z&&g(c instanceof Error?c.message:"同步网页操作失败")}finally{n===Z&&(N=!1,f(!1))}}async function Ie(e,t){if(!h||!r)return;const s=r;T=!1,v="account_chat",g(`正在切换到「${t||"会话"}」…`,1400),f(!1);try{const n=await h.rpc("relay.selectThread",{accountId:s,href:e||void 0,label:t||void 0},22e3);H.set(s,n),_="",r===s&&v==="account_chat"&&f(!0)}catch(n){g(n instanceof Error?n.message:"切换旁聊失败")}}async function le(e,t,s=!0,n){if(h){U=!0,(v==="spaces"||v==="account_settings")&&f(!1);try{const i=await h.rpc("relay.navigateSection",{accountId:e,section:t,url:n?.url,clickLabel:n?.clickLabel},22e3),o=n?.targetBucket??(t==="settings"||v==="account_settings"?"settings":"spaces");_e.set(`${e}:${o}`,i)}catch(i){s||g(i instanceof Error?i.message:"读取页面失败")}finally{U=!1,f(!1)}}}function q(e){if(I=!1,T=!1,z=!1,e==="groups"){v="groups",C=null,f(!1),P(!0);return}if(e==="spaces"){J(),ye(),v="spaces",f(!1),r&&(ee!==!1?R(r,"openSpaces"):pe(r,!1));return}if(e==="account_settings"){J(),v="account_settings",f(!1),r&&le(r,"settings",!1,{targetBucket:"settings"});return}if(e==="relay_settings"){v="relay_settings",f(!1);return}if(J(),v="account_chat",_="",f(!0),r){const t=r;h?.rpc("relay.navigateSection",{accountId:t,section:"chat"}).catch(()=>{}),A(t,!0)}}async function Qe(){if(!(!r||!h))try{await h.rpc("relay.approvePending",{accountId:r}),g("已发送允许指令"),window.setTimeout(()=>r&&void A(r,!0),900)}catch(e){g(e instanceof Error?e.message:"授权操作失败")}}async function $t(){if(!r||!h)return;const e=r,t=document.getElementById("btn-load-earlier");t&&(t.disabled=!0,t.textContent="正在加载更早历史…");try{const s=await h.rpc("relay.loadEarlierChat",{accountId:e},2e4);H.set(e,s),v==="account_chat"&&r===e&&(_="",xe(e))}catch(s){g(s instanceof Error?s.message:"加载更早历史失败"),t&&(t.disabled=!1,t.textContent="↑ 加载更早历史")}}function Ze(){document.getElementById("btn-load-earlier")?.addEventListener("click",()=>void $t()),document.getElementById("btn-sync-history-empty")?.addEventListener("click",()=>{r&&(g("正在同步当前账号历史记录…",1600),_="",A(r,!1))})}function Et(){Ze(),document.getElementById("btn-pair-submit")?.addEventListener("click",()=>{const a=document.getElementById("pair-url-input")?.value||"",u=We(a,window.location.origin);if(!u){/^wss?:\/\//i.test(a.trim())||a.includes(".workers.dev")?g("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴",4e3):g("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接",3200);return}Ye(u),Te(u),g("配对成功，正在连接电脑端…")}),document.querySelectorAll("[data-open-switcher]").forEach(a=>{a.addEventListener("click",()=>{T=!1,I=!I,f(!1)})}),document.getElementById("btn-open-threads")?.addEventListener("click",()=>{I=!1,T=!T,f(!1),T&&r&&Pe(r,!1)}),document.getElementById("threads-backdrop")?.addEventListener("click",()=>{T=!1,f(!1)}),document.getElementById("btn-close-threads")?.addEventListener("click",()=>{T=!1,f(!1)}),document.getElementById("btn-drawer-refresh-threads")?.addEventListener("click",()=>{r&&Pe(r,!1)}),document.getElementById("btn-open-relay-settings")?.addEventListener("click",()=>{q("relay_settings")}),document.getElementById("btn-back-from-relay")?.addEventListener("click",()=>{q("account_chat")}),document.getElementById("btn-drawer-new-chat")?.addEventListener("click",async a=>{if(!r||!h)return;const u=a.currentTarget?.dataset.newSideLabel||"";T=!1;try{u?(await Ie("",u),g("已发起新旁聊")):(await h.rpc("relay.newChat",{accountId:r}),H.delete(r),ve.delete(r),_="",g("已开启新对话"),f(!0),window.setTimeout(()=>r&&void A(r,!0),1200))}catch(p){g(p instanceof Error?p.message:"开启新对话失败")}}),document.querySelectorAll("[data-select-thread-idx]").forEach(a=>{a.addEventListener("click",()=>{Ie(a.dataset.threadHref||"",a.dataset.threadLabel||"")})}),document.querySelectorAll("[data-open-muse-nav-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!r)return;const u=a.dataset.openMuseNavHref||"",p=a.dataset.openMuseNavLabel||"";T=!1,/spaces|空间/i.test(u+" "+p)?q("spaces"):/settings|设置/i.test(u+" "+p)?q("account_settings"):(v="spaces",f(!1),await le(r,"openItem",!1,{url:u,clickLabel:p,targetBucket:"spaces"}))})}),document.getElementById("btn-drawer-go-main")?.addEventListener("click",()=>{Ie("https://muse.ai/","主对话")}),document.getElementById("btn-drawer-go-spaces")?.addEventListener("click",()=>q("spaces")),document.getElementById("btn-drawer-go-acc-settings")?.addEventListener("click",()=>q("account_settings")),document.querySelectorAll("[data-nav-tab]").forEach(a=>{a.addEventListener("click",()=>{const u=a.dataset.navTab;u&&q(u)})}),document.getElementById("btn-refresh-spaces")?.addEventListener("click",()=>{r&&pe(r,!1)}),document.getElementById("btn-spaces-reload")?.addEventListener("click",()=>{r&&pe(r,!1)}),document.getElementById("btn-spaces-live-current")?.addEventListener("click",()=>{ne("","")}),document.getElementById("btn-new-space")?.addEventListener("click",a=>{const u=a.currentTarget?.dataset.newSpaceLabel||"新建空间";ne("",u)}),document.getElementById("btn-back-spaces-list")?.addEventListener("click",()=>{ye(),f(!1)}),document.getElementById("btn-refresh-space-detail")?.addEventListener("click",()=>{S&&K("refresh")}),document.getElementById("btn-refresh-space-empty")?.addEventListener("click",()=>{S&&ne(S.url||"",S.title||"")}),document.getElementById("btn-toggle-space-view")?.addEventListener("click",()=>{S&&(oe==="snapshot"?(oe="native",f(!1)):(oe="snapshot",S.snapshotDataUrl?f(!1):K("snapshot",{wantSnapshot:!0})))}),document.getElementById("btn-mirror-back")?.addEventListener("click",()=>{r&&R(r,"back")}),document.getElementById("btn-mirror-refresh")?.addEventListener("click",()=>{r&&R(r,"reload")});const e=document.getElementById("mobile-mirror-stage");if(e){let a=0,u=0,p=!1,m=0;const b=(y,w)=>{const E=(document.getElementById("mobile-mirror-img")||e).getBoundingClientRect();return E.width<20||E.height<20?null:{rx:Math.max(0,Math.min(1,(y-E.left)/E.width)),ry:Math.max(0,Math.min(1,(w-E.top)/E.height)),rect:E}},B=(y,w)=>{const k=e.getBoundingClientRect(),E=document.createElement("span");E.className="space-tap-dot",E.style.left=`${y-k.left}px`,E.style.top=`${w-k.top}px`,e.appendChild(E),window.setTimeout(()=>E.remove(),420)};e.addEventListener("touchstart",y=>{if(y.touches.length!==1)return;p=!0,a=y.touches[0].clientX,u=y.touches[0].clientY;const w=document.getElementById("mobile-mirror-img");w&&(w.style.transition="none")},{passive:!0}),e.addEventListener("touchmove",y=>{if(!p||y.touches.length!==1)return;y.preventDefault();const w=y.touches[0].clientY-u,k=y.touches[0].clientX-a;if(Math.abs(w)>8&&Math.abs(w)>=Math.abs(k)){const E=document.getElementById("mobile-mirror-img");if(E){const $=Math.max(-68,Math.min(68,Math.round(w*.35)));E.style.transform=`translateY(${$}px)`}}},{passive:!1}),e.addEventListener("touchend",y=>{if(!p||!r)return;p=!1,m=Date.now();const w=document.getElementById("mobile-mirror-img"),k=y.changedTouches[0];if(!k){w&&(w.style.transition="transform 160ms ease",w.style.transform="");return}const E=k.clientX-a,$=k.clientY-u,O=b(k.clientX,k.clientY);if(!O){w&&(w.style.transition="transform 160ms ease",w.style.transform="");return}if(Math.abs($)>=20&&Math.abs($)>=Math.abs(E)){const me=Math.round(-$*1.8);w&&(w.style.transition="transform 180ms ease",w.style.transform=""),R(r,"scroll",{rx:O.rx,ry:O.ry,deltaY:me})}else w&&(w.style.transition="transform 120ms ease",w.style.transform=""),Math.hypot(E,$)<18&&(B(k.clientX,k.clientY),R(r,"tap",{rx:O.rx,ry:O.ry}))}),e.addEventListener("click",y=>{if(Date.now()-m<500||!r)return;const w=b(y.clientX,y.clientY);w&&(B(y.clientX,y.clientY),R(r,"tap",{rx:w.rx,ry:w.ry}))});let L=null,j=0;e.addEventListener("wheel",y=>{if(y.preventDefault(),!r)return;j+=y.deltaY;const w=b(y.clientX,y.clientY)||{rx:.5,ry:.5};L&&window.clearTimeout(L),L=window.setTimeout(()=>{const k=Math.round(j);j=0,r&&Math.abs(k)>=10&&R(r,"scroll",{rx:w.rx,ry:w.ry,deltaY:k})},120)},{passive:!1})}const t=document.getElementById("space-live-iframe");t&&S&&S.spaceHtml&&(t.srcdoc=mt(S)),document.getElementById("btn-space-snap-refresh")?.addEventListener("click",()=>{K("snapshot",{wantSnapshot:!0})}),document.getElementById("btn-space-scroll-up")?.addEventListener("click",()=>{K("scroll",{deltaY:-440,wantSnapshot:!0})}),document.getElementById("btn-space-scroll-down")?.addEventListener("click",()=>{K("scroll",{deltaY:440,wantSnapshot:!0})}),document.getElementById("space-mirror-stage")?.addEventListener("click",a=>{if(N)return;const u=a.currentTarget,p=document.getElementById("space-mirror-img");if(!u||!p)return;const m=p.getBoundingClientRect();if(m.width<20||m.height<20)return;const b=Math.max(0,Math.min(1,(a.clientX-m.left)/m.width)),B=Math.max(0,Math.min(1,(a.clientY-m.top)/m.height)),L=document.createElement("span");L.className="space-tap-dot",L.style.left=`${b*100}%`,L.style.top=`${B*100}%`,u.appendChild(L),window.setTimeout(()=>L.remove(),480),K("tap",{rx:b,ry:B,wantSnapshot:!0})}),document.getElementById("btn-space-open-chat")?.addEventListener("click",()=>{v="account_chat",_="",f(!0),r&&A(r,!0)}),document.getElementById("btn-spaces-focus-desktop")?.addEventListener("click",async()=>{if(!(!r||!h))try{await h.rpc("relay.navigateSection",{accountId:r,section:"focusDesktop"}),g("已在电脑端切到该账号前台")}catch(a){g(a instanceof Error?a.message:"切到电脑端前台失败")}}),document.querySelectorAll("[data-open-space-label]").forEach(a=>{a.addEventListener("click",()=>{ne(a.dataset.openSpaceHref||"",a.dataset.openSpaceLabel||"")})}),document.querySelectorAll("[data-space-action]").forEach(a=>{a.addEventListener("click",()=>{ne("",a.dataset.spaceAction||"")})}),document.getElementById("btn-set-refresh-quota")?.addEventListener("click",async()=>{g("正在同步全部账号额度…",1400);try{await h?.rpc("relay.refreshQuota",{})}catch{}V="",await P(!1),f(!1)}),document.getElementById("btn-set-reload-web")?.addEventListener("click",async()=>{if(!(!r||!h)){g("正在刷新该账号的 Muse 网页…",1500);try{await h.rpc("relay.navigateSection",{accountId:r,section:"reload"}),g("网页已刷新")}catch(a){g(a instanceof Error?a.message:"刷新网页失败")}}}),document.getElementById("btn-set-open-muse-settings")?.addEventListener("click",()=>{r&&(g("正在同步该账号的 Muse 网页设置…",1500),le(r,"settings",!1,{targetBucket:"settings"}))}),document.getElementById("btn-set-focus-desktop")?.addEventListener("click",async()=>{if(!(!r||!h))try{await h.rpc("relay.navigateSection",{accountId:r,section:"focusDesktop"}),g("已在电脑端切到该账号前台")}catch(a){g(a instanceof Error?a.message:"切到电脑端前台失败")}}),document.getElementById("btn-set-go-chat")?.addEventListener("click",()=>q("account_chat")),document.querySelectorAll("[data-open-settings-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!r)return;const u=a.dataset.openSettingsHref||"",p=a.dataset.openSettingsLabel||"";g(`正在同步「${p}」…`,1400),await le(r,"openItem",!1,{url:u,clickLabel:p,targetBucket:"settings"})})}),document.getElementById("switcher-backdrop")?.addEventListener("click",()=>{I=!1,f(!1)}),document.getElementById("btn-close-sheet")?.addEventListener("click",()=>{I=!1,f(!1)}),document.querySelectorAll("[data-switch-account]").forEach(a=>{a.addEventListener("click",()=>{const u=a.dataset.switchAccount;u&&Le(u)})}),document.getElementById("btn-sw-refresh")?.addEventListener("click",async()=>{g("正在同步全部账号状态…",1200);try{await h?.rpc("relay.refreshQuota",{})}catch{}V="",await P(!1),f(!1)}),document.getElementById("btn-sw-best")?.addEventListener("click",async()=>{if(h){I=!1,f(!1);try{const a=await h.rpc("relay.switchBest",{handoff:!1});a?.accountId&&(g(`已切至最充裕号：${a.alias||""}`),Le(a.accountId))}catch(a){g(a instanceof Error?a.message:"切换失败"),f(!1)}}}),document.getElementById("btn-sw-acc-settings")?.addEventListener("click",()=>q("account_settings")),document.getElementById("btn-sw-relay-conn")?.addEventListener("click",()=>q("relay_settings")),document.getElementById("btn-refresh-snapshot")?.addEventListener("click",async()=>{g("正在同步电脑端状态…",1200),V="",await P(!1),f(!1)}),document.querySelectorAll("[data-open-group]").forEach(a=>{a.addEventListener("click",()=>{const u=a.dataset.openGroup;u&&(C=u,v="group_chat",de="",f(!0),ge(u,!1))})}),document.getElementById("btn-back-groups")?.addEventListener("click",()=>{C=null,v="groups",f(!1),P(!0)}),document.getElementById("btn-refresh-chat")?.addEventListener("click",()=>{r&&(_="",A(r,!1))}),document.getElementById("btn-refresh-group")?.addEventListener("click",()=>{C&&(de="",ge(C,!1))}),document.getElementById("btn-new-chat")?.addEventListener("click",async()=>{if(!(!r||!h))try{await h.rpc("relay.newChat",{accountId:r}),H.delete(r),ve.delete(r),_="",g("已开启新对话"),f(!0),window.setTimeout(()=>r&&void A(r,!0),1200)}catch(a){g(a instanceof Error?a.message:"开启新对话失败")}}),document.getElementById("btn-handoff-chat")?.addEventListener("click",async()=>{if(!(!r||!h)){g("正在提取上下文并切换最充裕号…");try{const a=await h.rpc("relay.switchBest",{currentAccountId:r,handoff:!0});a?.accountId&&(g(`已续聊切换至 ${a.alias||"最充裕号"}`),Le(a.accountId))}catch(a){g(a instanceof Error?a.message:"跨号续聊失败")}}}),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Qe()),document.getElementById("btn-toggle-prompts")?.addEventListener("click",()=>{z=!z,f(!1)}),document.querySelectorAll("[data-quick-prompt]").forEach(a=>{a.addEventListener("click",()=>{const u=document.getElementById("chat-input");if(!u)return;u.value=a.dataset.quickPrompt||"",Y(u),z=!1,f(!1);const p=document.getElementById("chat-input");p&&(p.value=a.dataset.quickPrompt||"",Y(p),p.focus())})}),document.querySelectorAll("[data-mention]").forEach(a=>{a.addEventListener("click",()=>{const u=document.getElementById("group-input");if(!u)return;const p=a.dataset.mention||"";u.value=u.value?`${u.value.trimEnd()} ${p}`:p,Y(u),u.focus()})});const s=document.getElementById("chat-input");s?.addEventListener("input",()=>Y(s));const n=document.getElementById("group-input");n?.addEventListener("input",()=>Y(n));const i=document.getElementById("app"),o=a=>{i?.classList.toggle("kb-open",a)};s?.addEventListener("focus",()=>o(!0)),s?.addEventListener("blur",()=>window.setTimeout(()=>o(!1),120)),n?.addEventListener("focus",()=>o(!0)),n?.addEventListener("blur",()=>window.setTimeout(()=>o(!1),120));const c=async()=>{const a=document.getElementById("chat-input");if(!a||!r||!h||F)return;const u=a.value.trim();if(!u)return;const p=r;F=!0,a.value="",Y(a),ve.set(p,{text:u,atMs:Date.now()}),xe(p);const m=document.getElementById("btn-send-chat");m&&(m.disabled=!0);try{await h.rpc("relay.sendChat",{accountId:p,text:u},35e3),window.setTimeout(()=>r===p&&void A(p,!0),900)}catch(b){g(b instanceof Error?b.message:"发送失败")}finally{F=!1;const b=document.getElementById("btn-send-chat");b&&(b.disabled=!1)}};document.getElementById("btn-send-chat")?.addEventListener("click",()=>void c()),s?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),c())});const d=async()=>{const a=document.getElementById("group-input");if(!a||!C||!h||F)return;const u=a.value.trim();if(!u)return;const p=C;F=!0,a.value="",Y(a);const m=document.getElementById("btn-send-group");m&&(m.disabled=!0);try{await h.rpc("relay.sendGroup",{groupId:p,text:u},35e3),await ge(p,!0)}catch(b){g(b instanceof Error?b.message:"群聊发送失败")}finally{F=!1;const b=document.getElementById("btn-send-group");b&&(b.disabled=!1)}};document.getElementById("btn-send-group")?.addEventListener("click",()=>void d()),n?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),d())}),document.getElementById("btn-copy-pair-url")?.addEventListener("click",async()=>{if(!h)return;const a=nt(h.config);try{await navigator.clipboard.writeText(a),g("已复制完整配对链接，可在 Safari 直接打开")}catch{g("请直接复制浏览器地址栏链接即可",2800)}}),document.getElementById("btn-reconnect")?.addEventListener("click",()=>{h&&(Te(h.config),g("正在重新连接…"))}),document.getElementById("btn-unpair")?.addEventListener("click",()=>{h?.destroy(),h=null,x=null,H.clear(),he.clear(),$e.clear(),ye(),_e.clear(),ce.clear(),r=null,C=null,I=!1,T=!1,at(),g("已解除配对"),f(!1)})}window.addEventListener("message",e=>{const t=document.getElementById("space-live-iframe");if(!t||!t.contentWindow||e.source!==t.contentWindow)return;const s=e.data;!s||s.type!=="__muse_phone_space_act__"||!be||s.nonce!==be||v!=="spaces"||!S||N||K("clickAct",{actId:typeof s.actId=="string"?s.actId:"",label:typeof s.label=="string"?s.label:"",wantSnapshot:!1})});if("serviceWorker"in navigator&&window.location.protocol!=="file:"){let e=!1;navigator.serviceWorker.addEventListener("controllerchange",()=>{e||(e=!0,window.location.reload())}),window.addEventListener("load",()=>{navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).then(t=>{t.update().catch(()=>{}),document.addEventListener("visibilitychange",()=>{document.hidden||t.update().catch(()=>{})})}).catch(()=>{})})}const xt=it(),Ne=xt||tt();Ne?Te(Ne):f(!1);
