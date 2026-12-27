(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const a of document.querySelectorAll('link[rel="modulepreload"]'))n(a);new MutationObserver(a=>{for(const c of a)if(c.type==="childList")for(const o of c.addedNodes)o.tagName==="LINK"&&o.rel==="modulepreload"&&n(o)}).observe(document,{childList:!0,subtree:!0});function s(a){const c={};return a.integrity&&(c.integrity=a.integrity),a.referrerPolicy&&(c.referrerPolicy=a.referrerPolicy),a.crossOrigin==="use-credentials"?c.credentials="include":a.crossOrigin==="anonymous"?c.credentials="omit":c.credentials="same-origin",c}function n(a){if(a.ep)return;a.ep=!0;const c=s(a);fetch(a.href,c)}})();const Oe="muse_mobile_relay_conn_v1";function ut(e){const t=e.length%4===0?"":"=".repeat(4-e.length%4),s=(e+t).replace(/-/g,"+").replace(/_/g,"/"),n=atob(s),a=new Uint8Array(n.length);for(let c=0;c<n.length;c++)a[c]=n.charCodeAt(c);return a}function Ne(e){let t="";for(let s=0;s<e.length;s++)t+=String.fromCharCode(e[s]);return btoa(t)}function We(e){const t=atob(e),s=new Uint8Array(t.length);for(let n=0;n<t.length;n++)s[n]=t.charCodeAt(n);return s}function Je(e,t){const s=(e||"").trim();if(!s)return null;let n="",a=t||"";if(s.includes("#")){const u=s.indexOf("#"),f=s.slice(0,u);if(n=s.slice(u+1),/^https?:\/\//i.test(f))try{a=new URL(f).origin}catch{}}else if(s.includes("?")){const u=s.indexOf("?"),f=s.slice(0,u);if(n=s.slice(u+1),/^https?:\/\//i.test(f))try{a=new URL(f).origin}catch{}}else if(s.includes("="))n=s;else return null;const c=new URLSearchParams(n),o=(c.get("relay")||"").trim(),p=(c.get("room")||"").trim(),g=(c.get("key")||"").trim();if(o&&p&&g&&/^(?:https?|wss?):\/\//i.test(o))return{mode:"relay",relayUrl:o.replace(/\/+$/,""),roomId:p,e2eeKey:g};const i=(c.get("pair")||c.get("token")||"").trim(),d=(c.get("host")||a||"").trim().replace(/\/+$/,"");return i&&d&&/^https?:\/\//i.test(d)?{mode:"lan",hostUrl:d,token:i}:null}function pt(){try{const e=localStorage.getItem(Oe);if(!e)return null;const t=JSON.parse(e);if(t&&t.mode==="lan"&&t.hostUrl&&t.token||t&&t.mode==="relay"&&t.relayUrl&&t.roomId&&t.e2eeKey)return t}catch{}return null}function ht(e){return e.mode==="relay"?`#relay=${encodeURIComponent(e.relayUrl)}&room=${encodeURIComponent(e.roomId)}&key=${encodeURIComponent(e.e2eeKey)}`:typeof window<"u"&&window.location.origin===e.hostUrl?`#pair=${encodeURIComponent(e.token)}`:`#host=${encodeURIComponent(e.hostUrl)}&pair=${encodeURIComponent(e.token)}`}function mt(e){return`${typeof window<"u"?`${window.location.origin}${window.location.pathname}`:"https://museswitcher.org/mobile/"}${ht(e)}`}function Xe(e){try{window.location.hash&&window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}`)}catch{}}function Qe(e){try{localStorage.setItem(Oe,JSON.stringify(e))}catch{}Xe()}function ft(){try{localStorage.removeItem(Oe)}catch{}try{window.history.replaceState(null,"",window.location.pathname+window.location.search)}catch{}}function gt(){const e=window.location.hash||"";if(!e||e.length<4)return null;const t=Je(window.location.href,window.location.origin);return t&&Qe(t),t}class vt{constructor(t,s){this.ws=null,this.cryptoKey=null,this.pending=new Map,this.reconnectTimer=null,this.pingTimer=null,this.lastRxAt=0,this.onWakeBound=null,this.destroyed=!1,this.status={connected:!1,hostOnline:!1,latencyMs:null,error:null},this.cfg=t,this.onStatusChange=s}get config(){return this.cfg}emitStatus(t){this.status={...this.status,...t},this.onStatusChange(this.status)}async connect(){if(this.cfg.mode==="lan"){this.emitStatus({connected:!0,hostOnline:!0,error:null});return}if(!this.cryptoKey){let t;try{t=ut(this.cfg.e2eeKey)}catch{this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效，请重新扫码配对"});return}if(t.length!==32){this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效（需 32 字节）"});return}const s=t.buffer.slice(t.byteOffset,t.byteOffset+t.byteLength);this.cryptoKey=await crypto.subtle.importKey("raw",s,"AES-GCM",!1,["encrypt","decrypt"])}this.attachWakeListeners(),this.openWebSocket()}attachWakeListeners(){this.onWakeBound||typeof window>"u"||(this.onWakeBound=()=>{if(this.destroyed||this.cfg.mode!=="relay"||typeof document<"u"&&document.visibilityState==="hidden")return;const t=this.lastRxAt>0&&Date.now()-this.lastRxAt>2e4;if(!this.ws||this.ws.readyState!==WebSocket.OPEN||t)this.forceReconnect();else try{this.ws.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}},window.addEventListener("online",this.onWakeBound),window.addEventListener("focus",this.onWakeBound),typeof document<"u"&&document.addEventListener("visibilitychange",this.onWakeBound))}forceReconnect(){if(this.destroyed||this.cfg.mode!=="relay")return;this.reconnectTimer&&(window.clearTimeout(this.reconnectTimer),this.reconnectTimer=null),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null);const t=this.ws;if(this.ws=null,t){t.onclose=null,t.onerror=null,t.onmessage=null;try{t.close()}catch{}}this.openWebSocket()}openWebSocket(){if(this.destroyed||this.cfg.mode!=="relay"||this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const s=`${this.cfg.relayUrl.replace(/^http:\/\//i,"ws://").replace(/^https:\/\//i,"wss://")}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;try{const n=new WebSocket(s);this.ws=n,this.lastRxAt=Date.now(),n.onopen=()=>{this.ws===n&&(this.lastRxAt=Date.now(),this.emitStatus({connected:!0,error:null}),this.pingTimer&&window.clearInterval(this.pingTimer),this.pingTimer=window.setInterval(()=>{if(!(this.ws!==n||n.readyState!==WebSocket.OPEN)){if(Date.now()-this.lastRxAt>34e3){this.forceReconnect();return}try{n.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}}},15e3))},n.onmessage=a=>{this.ws===n&&(this.lastRxAt=Date.now(),this.handleWsMessage(String(a.data||"")))},n.onerror=()=>{this.ws===n&&this.emitStatus({error:"中继连接异常，正在重试…"})},n.onclose=()=>{this.ws===n&&(this.ws=null,this.emitStatus({connected:!1,hostOnline:!1}),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null),this.destroyed||(this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.reconnectTimer=window.setTimeout(()=>this.openWebSocket(),2200)))}}catch(n){this.emitStatus({connected:!1,hostOnline:!1,error:n instanceof Error?n.message:"无法建立 WebSocket 连接"})}}async handleWsMessage(t){let s;try{s=JSON.parse(t)}catch{return}if(s.type==="presence"||s.type==="pong"){this.emitStatus({connected:!0,hostOnline:!!s.hostOnline,error:s.hostOnline?null:"电脑端 Muse Switcher 暂未在线"});return}if(s.type==="error"){const n=typeof s.id=="string"?s.id:"",a=s.message==="host_offline"?"电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联":String(s.message||"中继返回错误");if(n&&this.pending.has(n)){const c=this.pending.get(n);window.clearTimeout(c.timer),this.pending.delete(n),c.reject(new Error(a))}else this.emitStatus({hostOnline:s.message!=="host_offline",error:a});return}if(s.type==="e2ee"&&typeof s.iv=="string"&&typeof s.ct=="string"&&this.cryptoKey)try{const n=We(s.iv),a=We(s.ct),c=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),o=a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength),p=await crypto.subtle.decrypt({name:"AES-GCM",iv:c},this.cryptoKey,o),g=new TextDecoder().decode(p),i=JSON.parse(g);if(i.dir&&i.dir!=="h2c"||i.roomId&&this.cfg.mode==="relay"&&i.roomId!==this.cfg.roomId)return;if(i.id&&this.pending.has(i.id)){const d=this.pending.get(i.id);window.clearTimeout(d.timer),this.pending.delete(i.id),i.ok?d.resolve(i.data):d.reject(new Error(i.error||"桌面端执行失败"))}}catch{}}async rpc(t,s={},n=25e3){const a=performance.now();if(this.cfg.mode==="lan"){const d=new AbortController,u=window.setTimeout(()=>d.abort(),n);try{const f=await fetch(`${this.cfg.hostUrl}/api/rpc`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${this.cfg.token}`},body:JSON.stringify({method:t,params:s}),signal:d.signal});if(window.clearTimeout(u),f.status===401)throw new Error("配对令牌已失效，请在电脑端重新扫码配对");const $=await f.json(),L=Math.round(performance.now()-a);if(!$.ok)throw new Error($.error||`请求失败 (${f.status})`);return this.emitStatus({connected:!0,hostOnline:!0,latencyMs:L,error:null}),$.data}catch(f){window.clearTimeout(u);const $=f instanceof Error&&f.name==="AbortError"?"请求超时，请检查手机与电脑是否在同一网络":f instanceof Error?f.message:"连接电脑失败";throw this.emitStatus({connected:!1,hostOnline:!1,error:$}),new Error($)}}if(this.cryptoKey||await this.connect(),!this.ws||this.ws.readyState!==WebSocket.OPEN)throw this.openWebSocket(),new Error("正在连接公网加密中继，请稍候重试…");const c=`m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`,o=new TextEncoder().encode(JSON.stringify({id:c,method:t,params:s,ts:Date.now(),dir:"c2h",roomId:this.cfg.roomId})),p=crypto.getRandomValues(new Uint8Array(12)),g=await crypto.subtle.encrypt({name:"AES-GCM",iv:p},this.cryptoKey,o),i={v:1,type:"e2ee",id:c,iv:Ne(p),ct:Ne(new Uint8Array(g))};return new Promise((d,u)=>{const f=window.setTimeout(()=>{this.pending.delete(c),u(new Error("远程响应超时，请确认电脑端在线"))},n);this.pending.set(c,{resolve:$=>{this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Math.round(performance.now()-a),error:null}),d($)},reject:u,timer:f}),this.ws.send(JSON.stringify(i))})}destroy(){this.destroyed=!0,this.onWakeBound&&typeof window<"u"&&(window.removeEventListener("online",this.onWakeBound),window.removeEventListener("focus",this.onWakeBound),typeof document<"u"&&document.removeEventListener("visibilitychange",this.onWakeBound),this.onWakeBound=null),this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.pingTimer&&window.clearInterval(this.pingTimer);for(const t of this.pending.values())window.clearTimeout(t.timer),t.reject(new Error("连接已关闭"));this.pending.clear();try{this.ws?.close()}catch{}this.ws=null}}const Ze="muse_mobile_last_account_v1",et="https://github.com/lucaisgrowing/muse-switcher",bt='<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.94c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>';let h=null,T={connected:!1,hostOnline:!1,latencyMs:null,error:null},S=null,b="account_chat",r=null,_=null,M=!1,A=!1,Ue=!1,H=!1,ee=!1,O=new Map,ye=new Map,Ie=new Map,we=new Map,re=null,pe=!1,de=!1,ne=0,ce=null,B=null,he="native",G=!1,ue=0,ie=0,Ee="";function xe(){ue+=1,ie+=1,B=null,H=!1,G=!1}let qe=new Map,ke=new Map,fe=new Map,z=!1,Se=null,Te=null,Ce=null,j="",ge="",Z="",D=[],V=null;function l(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function Be(e){const t=String(e||"").trim();return/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(t)?t:""}function je(e){const t=String(e||"").trim();return/^https?:\/\/[^\s"'<>]+$/i.test(t)?t:Be(t)}function Ge(e){const t=String(e||"").trim();return!t||/[<>;{}()\\]|url\s*\(|expression\s*\(/i.test(t)?"":t.slice(0,64)}function Fe(e,t){const s=String(e||"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"");try{const a=new DOMParser().parseFromString(s,"text/html");return a.querySelectorAll("script, iframe, object, embed, applet, frame, frameset, meta[http-equiv], base").forEach(c=>c.remove()),a.querySelectorAll("*").forEach(c=>{for(const o of Array.from(c.attributes)){const p=o.name.toLowerCase(),g=o.value.trim();(p.startsWith("on")||p==="srcdoc"||(p==="href"||p==="src"||p==="action"||p==="formaction"||p==="xlink:href")&&/^(?:javascript|vbscript|data:text\/html):/i.test(g.replace(/[\s\u0000-\u001f]+/g,"")))&&c.removeAttribute(o.name)}}),t?`<!doctype html>
${a.documentElement.outerHTML}`:a.body.innerHTML}catch{return l(s)}}function yt(){const e=new Uint8Array(12);return typeof crypto<"u"&&crypto.getRandomValues&&crypto.getRandomValues(e),Array.from(e,t=>t.toString(16).padStart(2,"0")).join("")||String(Date.now())}function tt(e){const t=String(e||"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"").trim(),s=[],n=c=>{const o=s.length;return s.push(c),`\0HOLD${o}\0`};let a=l(t);return a=a.replace(/```([\s\S]*?)```/g,(c,o)=>n(`<pre><code>${o.trim()}</code></pre>`)),a=a.replace(/`([^`\n]+)`/g,(c,o)=>n(`<code>${o}</code>`)),a=a.replace(/\[([^\]]{1,120})\]\((https?:\/\/[^\s<>"')]+)\)/g,(c,o,p)=>n(`<a href="${p}" target="_blank" rel="noopener noreferrer">${o}</a>`)),a=a.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>"),a=a.replace(/(https?:\/\/[^\s<>"')]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'),a.replace(/\u0000HOLD(\d+)\u0000/g,(c,o)=>s[Number(o)]??"")}function st(e,t){if(!e)return"";const s=String(t||"").trim().slice(0,220);return`<div class="approval-banner">
    <div class="approval-info">
      <div class="approval-title">⚠️ 该账号有待确认的工具授权</div>
      ${s?`<div class="approval-detail">${l(s)}</div>`:""}
    </div>
    <div class="approval-actions">
      <button class="btn sm" id="btn-deny-pending">拒绝</button>
      <button class="btn sm primary" id="btn-approve-pending">允许</button>
    </div>
  </div>`}async function wt(e){return new Promise(t=>{const s=new FileReader;s.onerror=()=>t(null),s.onload=()=>{const n=new Image;n.onerror=()=>t(null),n.onload=()=>{try{const c=Math.min(1,1200/Math.max(n.width||1,n.height||1)),o=Math.max(1,Math.round((n.width||1)*c)),p=Math.max(1,Math.round((n.height||1)*c)),g=document.createElement("canvas");g.width=o,g.height=p;const i=g.getContext("2d");if(!i){t(null);return}i.drawImage(n,0,0,o,p);const d=g.toDataURL("image/jpeg",.8);if(!d||!d.startsWith("data:image/")){t(null);return}t({id:`mob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,7)}`,name:(e.name||"photo.jpg").replace(/\.[^.]+$/,"")+".jpg",mimeType:"image/jpeg",dataUrl:d})}catch{t(null)}},n.src=String(s.result||"")},s.readAsDataURL(e)})}function v(e,t=2200){Se=e,Ye(),Te&&window.clearTimeout(Te),Te=window.setTimeout(()=>{Se=null,Ye()},t)}function Ye(){let e=document.getElementById("muse-mobile-toast");if(!Se){e?.remove();return}e||(e=document.createElement("div"),e.id="muse-mobile-toast",e.className="toast",document.body.appendChild(e)),e.textContent=Se}function se(e){return(e||"M").trim().slice(0,1).toUpperCase()}function kt(e){try{localStorage.setItem(Ze,e)}catch{}}function $t(){try{return localStorage.getItem(Ze)}catch{return null}}function De(){return[...S?.accounts??[]].sort((t,s)=>+!!s.pinned-+!!t.pinned)}function te(){const e=De();if(e.length===0){r=null;return}if(r&&e.some(s=>s.id===r))return;const t=$t();if(t&&e.some(s=>s.id===t)){r=t;return}if(S?.activeAccountId&&e.some(s=>s.id===S.activeAccountId)){r=S.activeAccountId;return}r=e[0].id}function oe(){return h?T.connected&&T.hostOnline?"ok":T.connected?"warn":"err":""}function ve(e){return e.botState==="needs_auth"?"warn":e.botState==="working"?"working":e.authState==="authenticated"?"ok":e.authState==="logged_out"?"err":""}function Me(e){const t=e.quotaDetail;if(t){const n=t.planUsedPercent??e.quotaPercent??0;return n>=99&&t.extraLabel?{pct:t.extraUsedPercent??0,label:`基础满 · 额外 ${t.extraUsedPercent??0}%`,isExtra:!0}:{pct:n,label:`${t.planLabel||"基础"} ${n}%`,isExtra:!1}}const s=e.quotaPercent??0;return{pct:s,label:e.quotaText||(e.quotaPercent!=null?`已用 ${s}%`:"在线"),isExtra:!1}}function K(e){e.style.height="auto",e.style.height=`${Math.min(118,Math.max(32,e.scrollHeight))}px`}function nt(e){const t=O.get(e.id),s=ke.get(e.id),n=[...t?.messages??[]];s&&Date.now()-s.atMs<45e3&&(n.some(f=>f.role==="user"&&f.content.trim()===s.text.trim())||n.push({role:"user",content:s.text}));const a=!!(t?.isGenerating||e.botState==="working"),c=!!(t?.hasPendingApproval||e.botState==="needs_auth"),o=String(t?.approvalDetail||"").trim(),p=n.reduce((u,f)=>u+(f.images?.length||0)*1e3+(f.videos?.length||0)*100+(f.cards?.length||0)*10+(f.options?.length||0)*3+(f.links?.length||0),0),g=`${e.id}|${a?1:0}|${c?1:0}|${o.slice(0,40)}|${n.length}|${p}|${n[n.length-1]?.content.slice(-80)||""}|${t?1:0}`;if(!t&&n.length===0)return{fp:g,isWorking:a,needsApproval:c,approvalDetail:o,html:`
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
          </div>`+n.map((u,f)=>{const L=(f>0?n[f-1].role:null)!==u.role,C=Array.isArray(u.images)&&u.images.length>0?`<div class="msg-imgs">${u.images.map(k=>je(k)).filter(Boolean).map(k=>`<img class="msg-img" src="${l(k)}" alt="" loading="lazy" />`).join("")}</div>`:"",E=Array.isArray(u.videos)&&u.videos.length>0?`<div class="msg-videos">${u.videos.map(k=>{const X=je(k.poster),le=k.url&&/^https?:\/\/[^\s"'<>]+$/i.test(k.url)?k.url:"";return le?`<div class="msg-video-card"><video class="msg-video" controls playsinline preload="metadata"${X?` poster="${l(X)}"`:""} src="${l(le)}"></video></div>`:`<div class="msg-video-card">${X?`<img class="msg-img" src="${l(X)}" alt="" loading="lazy" />`:""}<div class="msg-video-badge">🎬 视频已生成 · 可在电脑端查看或下载原片</div></div>`}).join("")}</div>`:"",w=Array.isArray(u.links)&&u.links.length>0?`<div class="msg-links">${u.links.filter(k=>k&&typeof k.url=="string"&&/^https?:\/\/[^\s"'<>]+$/i.test(k.url)).map(k=>`<a class="msg-link-chip" href="${l(k.url)}" target="_blank" rel="noopener noreferrer">🔗 ${l(k.label||k.url)}</a>`).join("")}</div>`:"",y=Array.isArray(u.cards)&&u.cards.length>0?`<div class="msg-cards">${u.cards.map(k=>{const X=k.kind==="space",le=l(k.badge||(X?"Space":"FILE")),dt=k.href&&/^https?:\/\/[^\s"'<>]+$/i.test(k.href)?k.href:"",Pe=k.subtitle?`<div class="msg-card-sub">${l(k.subtitle)}</div>`:"";return X?`<button type="button" class="msg-rich-card is-space" data-relay-open-space-href="${l(dt)}" data-relay-open-space-title="${l(k.title)}"><span class="msg-card-badge space">${le}</span><span class="msg-card-body"><span class="msg-card-title">${l(k.title)}</span>${Pe}</span><span class="msg-card-arrow">›</span></button>`:`<div class="msg-rich-card is-file"><span class="msg-card-badge file">${le}</span><span class="msg-card-body"><span class="msg-card-title">${l(k.title)}</span>${Pe}</span></div>`}).join("")}</div>`:"",I=u.role==="assistant"&&Array.isArray(u.options)&&u.options.length>0?`<div class="msg-options">${u.options.map(k=>`<button type="button" class="msg-option-pill" data-relay-option="${l(k)}">${l(k)}</button>`).join("")}</div>`:"",x=u.content?tt(u.content):"",N=u.role==="user"?"user":"assistant",J=L?N==="assistant"?`<div class="msg-sender">
                    <span class="msg-mini-av">${e.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(se(e.alias))}</span>
                    <span>${l(e.alias)}</span>
                  </div>`:'<div class="msg-sender user-side"><span>我</span></div>':"";return`
            <div class="msg-row ${N}">
              ${J}
              <div class="bubble">${x}${C}${E}${y}${w}${I}</div>
            </div>
          `}).join("");return{fp:g,isWorking:a,needsApproval:c,approvalDetail:o,html:i+(a?`<div class="msg-row assistant">
        <div class="bubble" style="display:inline-flex;align-items:center;gap:9px;color:var(--text-muted)">
          <span class="typing-dots"><i></i><i></i><i></i></span>
          <span style="font-size:13.5px">Muse 正在思考回复…</span>
          <button class="btn-stop-gen" id="btn-stop-generation" type="button">■ 停止</button>
        </div>
      </div>`:"")}}function at(e){const t=e?.messages??[],s=t[t.length-1],n=`${e?.id||""}|${t.length}|${s?.status||""}|${s?.content.slice(-80)||""}`;if(t.length===0)return{fp:n,html:'<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>'};const a=t.map(c=>{const o=c.role==="user",p=c.status==="streaming"||c.status==="pending"?'<span class="badge working"><span class="pulse-dot"></span>回复中</span>':c.status==="error"||c.status==="needs_auth"?`<span class="badge err">${c.status==="needs_auth"?"待授权":"失败"}</span>`:"";return`
        <div class="msg-row ${o?"user":"assistant"}">
          ${o?"":`<div class="msg-sender">${l(c.senderName)} ${p}</div>`}
          <div class="bubble">${tt(c.content||c.error||(c.status==="pending"?"等待响应…":""))}</div>
        </div>
      `}).join("");return{fp:n,html:a}}function P(){const e=h?T.hostOnline?`${h.config.mode==="relay"?"E2EE":"LAN"}${T.latencyMs!=null?` · ${T.latencyMs}ms`:""}`:T.error?"重连中":"连接中":"手机互联";return`
    <div class="brand-bar">
      <div class="brand-bar-left">
        <img class="brand-mini-ico" src="./icon-192.png" alt="" />
        <span class="brand-title">Muse Switcher</span>
      </div>
      <div class="brand-bar-right">
        ${h?`<button class="brand-status-pill ${b==="relay_settings"?"active":""}" id="btn-open-relay-settings" title="Relay 手机互联连接设置" aria-label="Relay 连接设置">
                <span class="conn-dot ${oe()}"></span>
                <span id="brand-status-text">${l(e)}</span>
              </button>`:`<span class="brand-status-pill">
                <span class="conn-dot ${oe()}"></span>
                <span>${l(e)}</span>
              </span>`}
        <a class="brand-gh-link" href="${et}" target="_blank" rel="noopener noreferrer" title="Muse Switcher GitHub" aria-label="GitHub 开源仓库">
          ${bt}
        </a>
      </div>
    </div>
  `}function F(){if(!h)return"";const e=S?.groups.length??0,t=b==="account_chat",s=b==="spaces",n=b==="groups"||b==="group_chat",a=b==="account_settings";return`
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
      <button class="tabbar-btn ${a?"active":""}" data-nav-tab="account_settings">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        <span>账号设置</span>
      </button>
    </nav>
  `}function Et(){if(!A)return"";const e=r?S?.accounts.find(a=>a.id===r):null,t=r?ye.get(r):null,s=t?.threads??[],n=t?.newSideChatLabel?`+ ${t.newSideChatLabel.replace(/^\+\s*/,"")}`:"+ 新对话";return`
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
        ${Ue&&s.length===0?'<div class="empty-state" style="padding:24px 12px">正在从电脑端同步旁聊列表…</div>':s.length===0?`<div class="empty-state" style="padding:20px 12px">
                  <div>当前账号暂无旁聊，点右上角可新建或刷新</div>
                </div>`:s.map((a,c)=>`
                  <button class="thread-item ${a.active?"active":""}" data-select-thread-idx="${c}" data-thread-href="${l(a.href||"")}" data-thread-label="${l(a.title)}">
                    <div class="thread-ico">
                      ${a.isSideChat?'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>':'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'}
                      ${a.unread?'<span class="unread-dot" style="top:-2px;right:-2px"></span>':""}
                    </div>
                    <div class="thread-meta">
                      <div class="thread-title">${l(a.title)}</div>
                      ${a.preview?`<div class="thread-sub">${l(a.preview)}</div>`:""}
                    </div>
                    ${a.active?'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>':""}
                  </button>
                `).join("")}
      </div>
      <div class="switcher-foot">
        <button class="sw-foot-btn" id="btn-drawer-go-main">💬 主聊天</button>
        <button class="sw-foot-btn" id="btn-drawer-go-spaces">🗂️ 空间</button>
        <button class="sw-foot-btn" id="btn-drawer-go-acc-settings">⚙️ 账号设置</button>
      </div>
    </div>
  `}function xt(){return`
    <header class="app-header">
      ${P()}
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
  `}function Y(){if(!M)return"";const e=De();return`
    <div class="switcher-backdrop" id="switcher-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="切换 Muse 账号">
      <div class="sheet-grabber-wrap" id="btn-close-sheet">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span class="conn-dot ${oe()}"></span>
          <span>切换 Muse 账号 (${e.length})</span>
        </div>
        <button class="icon-btn" id="btn-sw-refresh" style="width:30px;height:30px" title="同步状态与额度" aria-label="同步状态">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
      ${e.length>0?`<div class="avatar-rail">
              ${e.map(t=>`
                    <button class="avatar-rail-btn ${b==="account_chat"&&r===t.id?"active":""}" data-switch-account="${l(t.id)}">
                      <div class="sw-av-wrap">
                        <div class="avatar lg">${t.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(se(t.alias))}</div>
                        <span class="sw-status-dot ${ve(t)}"></span>
                      </div>
                      <span class="avatar-rail-name">${l(t.alias)}</span>
                    </button>
                  `).join("")}
            </div>`:""}
      <div class="switcher-list">
        ${e.length===0?'<div class="empty-state" style="padding:20px 10px">暂无账号，请先在电脑端添加</div>':e.map(t=>{const s=b==="account_chat"&&r===t.id,n=Me(t),a=t.botState==="needs_auth"?'<span class="badge warn">待授权</span>':t.botState==="working"?'<span class="badge working"><span class="pulse-dot"></span>工作中</span>':"";return`
                    <button class="switcher-item ${s?"active":""}" data-switch-account="${l(t.id)}">
                      <div class="sw-meta">
                        <div class="sw-name-row">
                          <span class="sw-name">${t.pinned?"📌 ":""}${l(t.alias)}</span>
                          ${a}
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
        <button class="sw-foot-btn ${b==="account_settings"?"active":""}" id="btn-sw-acc-settings">⚙️ 账号设置</button>
        <button class="sw-foot-btn ${b==="relay_settings"?"active":""}" id="btn-sw-relay-conn">🔗 Relay 连接</button>
      </div>
    </div>
  `}function it(){const e=De(),t=e.find(a=>a.id===r)||e[0]||null,s=e.some(a=>a.botState==="needs_auth"),n=e.length;return`
    <button class="composer-av-btn" data-open-switcher="1" aria-expanded="${M?"true":"false"}" aria-label="切换 Muse 账号">
      <div class="composer-av-circle">
        ${t?.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(se(t?.alias||"M"))}
      </div>
      ${s?'<span class="composer-av-badge warn">!</span>':n>1?`<span class="composer-av-badge">${n}</span>`:""}
    </button>
  `}function St(e){const t=e?S?.accounts.find(g=>g.id===e):null;if(!t)return`
      <header class="app-header">
        ${P()}
        <div class="header-main-row">
          <div class="header-left">
            <span class="conn-dot ${oe()}"></span>
            <div>
              <div class="header-title">正在同步账号</div>
              <div class="header-sub">${l(T.error||"正在连接电脑端…")}</div>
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
        <div class="empty-state">${S?"电脑端还没有添加 Muse 账号":"正在连接电脑端 Muse Switcher…"}</div>
      </main>
      ${F()}
      ${Y()}
    `;const s=nt(t);j=s.fp;const n=S?.quickPrompts??[],a=Me(t),o=!!ye.get(t.id)?.threads?.some(g=>g.unread),p=s.isWorking?"Muse 正在回复…":T.error?T.error:a.label;return`
    <header class="app-header">
      ${P()}
      <div class="header-main-row">
        <button class="icon-btn hamburger-btn" id="btn-open-threads" title="旁聊与会话列表" aria-label="旁聊列表">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="16" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          ${o?'<span class="unread-dot"></span>':""}
        </button>
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(se(t.alias))}</div>
            <span class="sw-status-dot ${ve(t)}"></span>
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${l(t.alias)}</span>
              <svg class="header-chevron ${M?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub" id="chat-header-sub">${l(p)}</div>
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
      ${st(s.needsApproval,s.approvalDetail)}
    </div>
    <div class="chat-messages" id="chat-messages-scroll">${s.html}</div>
    ${ee&&n.length?`<div class="quick-chips">
            ${n.map(g=>`<button class="chip" data-quick-prompt="${l(g.content)}">${l(g.label)}</button>`).join("")}
          </div>`:""}
    ${D.length>0?`<div class="pending-photos-bar">
            ${D.map((g,i)=>`<div class="pending-photo-item">
                  <img src="${l(g.dataUrl)}" alt="" />
                  <button type="button" class="pending-photo-del" data-remove-photo="${i}" aria-label="移除图片">✕</button>
                </div>`).join("")}
          </div>`:""}
    <div class="composer-bar">
      ${it()}
      <div class="composer-pill">
        <input type="file" id="chat-photo-input" accept="image/*" multiple hidden />
        <button class="composer-inline-btn" id="btn-pick-photo" type="button" title="发送图片" aria-label="发送图片">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
        </button>
        ${n.length?`<button class="composer-inline-btn ${ee?"active":""}" id="btn-toggle-prompts" title="快捷指令" aria-label="快捷指令">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>
              </button>`:""}
        <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${l(t.alias)} 发消息…"></textarea>
        <button id="btn-send-chat" class="send-btn" ${z?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${V?`<div class="img-lightbox" id="img-lightbox">
            <button type="button" class="img-lightbox-close" id="btn-close-lightbox" aria-label="关闭预览">✕</button>
            <img src="${l(V)}" alt="" />
          </div>`:""}
    ${F()}
    ${Et()}
    ${Y()}
  `}function Bt(e){Ee=yt();const s=`<script>
(function(){
var __nonce = ${JSON.stringify(Ee)};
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
</style>`;if(e.spaceIsFullDoc&&e.spaceHtml){let E=Fe(e.spaceHtml,!0);const w='<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />';return/<head[^>]*>/i.test(E)?E=E.replace(/<head([^>]*)>/i,`<head$1>${w}${n}`):E=`${w}${n}${E}`,/<\/body>/i.test(E)?E=E.replace(/<\/body>/i,`${s}</body>`):E+=s,E}const a=(e.spaceCss||"").replace(/<\/style/gi,"<\\/style"),c=Fe(e.spaceHtml||"",!1),o=(e.spaceLinks??[]).filter(E=>/^https?:\/\//i.test(E)).slice(0,16).map(E=>`<link rel="stylesheet" href="${l(E)}" />`).join(`
`),p=/^https?:\/\//i.test(e.spaceBaseUrl||"")?e.spaceBaseUrl:/^https?:\/\//i.test(e.url||"")?e.url:"https://muse.ai/",g=e.spaceHtmlClass?` class="${l(e.spaceHtmlClass)}"`:"",i=e.spaceHtmlTheme?` data-theme="${l(e.spaceHtmlTheme)}"`:"",d=e.spaceHtmlStyle?` style="${l(e.spaceHtmlStyle)}"`:"",u=Ge(e.spaceBg),f=Ge(e.spaceColor),L=!u||u==="rgba(0, 0, 0, 0)"||u==="transparent"?"":`background:${u};`,C=f?`color:${f};`:"";return`<!doctype html>
<html${g}${i}${d}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />
<base href="${l(p)}" target="_blank" />
${o}
<style>${a}</style>
${n}
<style>
  html, body { ${L} ${C} }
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
${c}
${s}
</body>
</html>`}function Lt(){const e=r?S?.accounts.find(o=>o.id===r):null;if(re!==!1&&r){const o=we.get(r),p=Be(o?.snapshotDataUrl),g=!!p;return`
      <header class="app-header">
        ${P()}
        <div class="header-main-row">
          <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
            <div class="sw-av-wrap">
              <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(se(e?.alias||"M"))}</div>
              ${e?`<span class="sw-status-dot ${ve(e)}"></span>`:""}
            </div>
            <div style="min-width:0;text-align:left">
              <div class="header-title-row">
                <span class="header-title">空间 · ${l(e?.alias||"Muse")}</span>
                <svg class="header-chevron ${M?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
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
        ${g?`<div id="mobile-mirror-stage" style="position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none">
                <img id="mobile-mirror-img" src="${l(p)}" alt="Muse 空间" draggable="false" style="max-width:100%;max-height:100%;width:auto;height:auto;display:block;pointer-events:none;background:#fff" />
              </div>`:`<div class="empty-state" style="padding:36px 20px">
                <div style="font-size:14px;font-weight:600;margin-bottom:6px">正在加载 ${l(e?.alias||"Muse")} 手机空间…</div>
                <div style="font-size:12px;color:var(--text-muted)">首次打开会同步该账号的 Muse 手机网页，约需 2–3 秒</div>
              </div>`}
        <div id="mobile-mirror-busy" class="space-mirror-progress" style="display:${pe?"block":"none"}">
          <div class="space-mirror-progress-bar"></div>
        </div>
      </div>
      ${F()}
      ${Y()}
    `}if(B&&B.accountId===r){const o=B,p=o.tabs??[],g=o.items??[],i=o.actions??[],d=o.messages??[],u=(o.spaceHtml||"").trim(),f=/<(?:img|svg|table|canvas|h1|h2|h3|article|section|button)/i.test(u),$=typeof o.visibleTextLen=="number"?o.visibleTextLen:u.replace(/<[^>]+>/g,"").trim().length,L=u.length>=40&&($>=10||f||!!o.spaceIsFullDoc),C=Be(o.snapshotDataUrl),E=!!C,w=o.diag?`来源: ${o.diag.source||"main"} · 子帧: ${o.diag.childFrames??0}/${o.diag.iframeCount??0}`:"";return`
      <header class="app-header">
        ${P()}
        <div class="header-main-row">
          <div class="header-left">
            <button class="icon-btn" id="btn-back-spaces-list" aria-label="返回空间列表">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <div style="min-width:0">
              <div class="header-title">${l(o.title)}</div>
              <div class="header-sub">${l(e?.alias||"Muse")} · 空间</div>
            </div>
          </div>
          <div class="header-actions">
            ${o.hasComposer||d.length>0?'<button class="btn sm primary" id="btn-space-open-chat">💬 对话</button>':""}
            <button class="icon-btn" id="btn-refresh-space-detail" title="刷新空间" aria-label="刷新空间">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
          </div>
        </div>
      </header>
      ${L?`<div class="space-full-wrap">
              <iframe id="space-live-iframe" class="space-full-iframe" sandbox="allow-scripts"></iframe>
              ${G||H?'<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>':""}
            </div>`:E?`<div class="space-full-wrap" style="overflow-y:auto;-webkit-overflow-scrolling:touch">
                <div class="space-snap-stage" id="space-mirror-stage" style="width:100%">
                  <img class="space-mirror-img" id="space-mirror-img" src="${l(C)}" alt="${l(o.title)}" draggable="false" />
                </div>
                ${G||H?'<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>':""}
              </div>`:`<main class="main-scroll">
                ${p.length>0?`<div class="sub-tabs">
                        ${p.map(y=>`<button class="sub-tab ${y.active?"active":""}" data-open-space-href="${l(y.href||"")}" data-open-space-label="${l(y.label)}">${l(y.label)}</button>`).join("")}
                      </div>`:""}
                ${i.length>0?`<div class="action-pills">
                        ${i.slice(0,6).map(y=>`<button class="chip" data-space-action="${l(y.label)}">${l(y.label)}</button>`).join("")}
                      </div>`:""}
                ${g.length>0?`<div class="spaces-list" style="margin-bottom:12px">
                        ${g.map(y=>`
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
                  <h2>${l(o.title)}</h2>
                  <p style="margin-bottom:10px">空间内容正在电脑端加载，点击下方重新同步，或先在电脑端打开该空间。</p>
                  ${w?`<p style="font-size:11px;color:var(--text-muted);margin-bottom:10px">${l(w)}</p>`:""}
                  <div style="display:flex;gap:8px">
                    <button class="btn primary sm" id="btn-refresh-space-empty" style="flex:1">↻ 重新同步</button>
                    <button class="btn sm" id="btn-spaces-focus-desktop" style="flex:1">🖥️ 电脑端显示</button>
                  </div>
                </div>
              </main>`}
      ${F()}
      ${Y()}
    `}const t=r?Ie.get(r):null,s=r?ye.get(r)?.spaces??[]:[],n=t?.items&&t.items.length>0?t.items.filter(o=>!o.isToggle&&o.title&&o.title.length>=2).slice(0,24).map((o,p)=>({id:o.href||`sp_item_${p}`,title:o.title,preview:o.subtitle||"",href:o.href||""})):[],a=(t?.spaces&&t.spaces.length>0?t.spaces:s.length>0?s:n)??[],c=t?.newSpaceLabel||"";return`
    <header class="app-header">
      ${P()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(se(e?.alias||"M"))}</div>
            ${e?`<span class="sw-status-dot ${ve(e)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">空间 · ${l(e?.alias||"Muse")}</span>
              <svg class="header-chevron ${M?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub">${a.length>0?`共 ${a.length} 个空间 · 点击同步网页`:"同步当前账号的 Muse 空间"}</div>
          </div>
        </button>
        <div class="header-actions">
          ${c?`<button class="btn sm" id="btn-new-space" data-new-space-label="${l(c)}">+ 新建</button>`:""}
          <button class="icon-btn" id="btn-refresh-spaces" title="刷新空间列表" aria-label="刷新空间">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      ${H&&a.length===0?`<div class="skeleton-wrap">
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
            </div>`:a.length>0?`<div class="spaces-list">
                ${a.map(o=>`
                  <button class="space-card" data-open-space-href="${l(o.href||"")}" data-open-space-label="${l(o.title)}">
                    <div class="thread-ico">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/></svg>
                      ${o.unread?'<span class="unread-dot" style="top:-2px;right:-2px"></span>':""}
                    </div>
                    <div class="space-card-meta">
                      <div class="space-card-title">${l(o.title)}</div>
                      ${o.preview?`<div class="space-card-sub">${l(o.preview)}</div>`:""}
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
    ${F()}
    ${Y()}
  `}function It(){const e=S?.groups??[];return`
    <header class="app-header">
      ${P()}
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
    ${F()}
    ${Y()}
  `}function Mt(e){const t=fe.get(e)||S?.groups.find(a=>a.id===e),s=at(t);ge=s.fp;const n=t?.members??[];return`
    <header class="app-header">
      ${P()}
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
      ${n.map(a=>`<button class="chip" data-mention="@${l(a.name)} ">@${l(a.name)}</button>`).join("")}
    </div>
    <div class="composer-bar">
      ${it()}
      <div class="composer-pill">
        <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
        <button id="btn-send-group" class="send-btn" ${z?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${F()}
    ${Y()}
  `}function Tt(){const e=r?S?.accounts.find(p=>p.id===r):null,t=e?.quotaDetail,s=e?Me(e):null,n=qe.get(`${r||""}:settings`),a=n?.tabs??[],c=n?.items??[],o=n?.actions??[];return`
    <header class="app-header">
      ${P()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(se(e?.alias||"M"))}</div>
            ${e?`<span class="sw-status-dot ${ve(e)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${l(e?.alias||"Muse")} · 账号设置</span>
              <svg class="header-chevron ${M?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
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
        ${a.length>0?`<div class="sub-tabs">
                ${a.map(p=>`<button class="sub-tab ${p.active?"active":""}" data-open-settings-href="${l(p.href||"")}" data-open-settings-label="${l(p.label)}">${l(p.label)}</button>`).join("")}
              </div>`:""}
        ${o.length>0?`<div class="action-pills">
                ${o.slice(0,6).map(p=>`<button class="chip" data-open-settings-label="${l(p.label)}">${l(p.label)}</button>`).join("")}
              </div>`:""}
        ${H&&!n?`<div class="skeleton-wrap">
                <div class="skel-bubble" style="width:100%;height:54px"></div>
                <div class="skel-bubble" style="width:100%;height:54px"></div>
              </div>`:c.length>0?`<div class="spaces-list">
                  ${c.slice(0,20).map(p=>`
                    <button class="space-card" data-open-settings-href="${l(p.href||"")}" data-open-settings-label="${l(p.title)}">
                      <div class="space-card-meta">
                        <div class="space-card-title">${l(p.title)}</div>
                        ${p.subtitle?`<div class="space-card-sub">${l(p.subtitle)}</div>`:""}
                      </div>
                      ${p.isToggle?`<span class="badge ${p.checked?"ok":""}">${p.checked?"已开启":"已关闭"}</span>`:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>'}
                    </button>
                  `).join("")}
                </div>`:n?.summaryText?`<div class="summary-pre">${l(n.summaryText)}</div>`:'<p style="margin-bottom:0">暂未读取到该账号的网页设置项，请点右上角 ↻ 重试或点上方「电脑端显示」直接查看。</p>'}
      </div>
    </main>
    ${F()}
    ${Y()}
  `}function Ct(){const e=h?.config;return`
    <header class="app-header">
      ${P()}
      <div class="header-main-row">
        <div class="header-left">
          <button class="icon-btn" id="btn-back-from-relay" aria-label="返回">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <div>
            <div class="header-title">Muse Relay 互联设置</div>
            <div class="header-sub">${l(T.hostOnline?"电脑端在线":T.error||"等待连接")}</div>
          </div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>手机互联连接状态</h2>
        <div class="kv-row"><span>连接方式</span><span>${e?.mode==="relay"?"公网端到端加密 Relay":"局域网 / Tailscale 直连"}</span></div>
        <div class="kv-row"><span>目标地址</span><span>${l(e?.mode==="relay"?e.relayUrl:e?.hostUrl||"-")}</span></div>
        <div class="kv-row"><span>电脑端主机</span><span>${l(S?.hostName||"-")} (${l(S?.platform||"-")})</span></div>
        <div class="kv-row"><span>桌面端版本</span><span>${S?.appVersion?`v${l(S.appVersion)}`:"-"}</span></div>
        <div class="kv-row"><span>往返延迟</span><span>${T.latencyMs!=null?`${T.latencyMs} ms`:"-"}</span></div>
        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button id="btn-copy-pair-url" class="btn" style="flex:1">复制配对链接</button>
          <button id="btn-reconnect" class="btn primary" style="flex:1">重新连接</button>
          <button id="btn-unpair" class="btn danger" style="flex:1">解除配对</button>
        </div>
      </div>
      <div class="card">
        <h2>关于 Muse Switcher</h2>
        <p style="margin-bottom:0">• <strong>iPhone Safari</strong>：点底部「分享」→「添加到主屏幕」，即可全屏秒开并记住配对。<br/>• <strong>开源项目</strong>：<a href="${et}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600">github.com/lucaisgrowing/muse-switcher</a></p>
      </div>
    </main>
    ${F()}
    ${Y()}
  `}function Re(e){if(b!=="account_chat"||r!==e)return!1;const t=S?.accounts.find(p=>p.id===e),s=document.getElementById("chat-messages-scroll");if(!t||!s)return!1;const n=nt(t);if(n.fp===j)return!0;const a=s.scrollHeight-s.scrollTop-s.clientHeight<120;j=n.fp,s.innerHTML=n.html,ct(),a&&(s.scrollTop=s.scrollHeight);const c=document.getElementById("chat-header-sub");if(c){const p=Me(t);c.textContent=n.isWorking?"Muse 正在回复…":`${p.label}${T.latencyMs!=null?` · ${T.latencyMs}ms`:""}`}const o=document.getElementById("approval-banner-slot");return o&&(o.innerHTML=st(n.needsApproval,n.approvalDetail),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Le("allow")),document.getElementById("btn-deny-pending")?.addEventListener("click",()=>void Le("deny"))),document.getElementById("btn-stop-generation")?.addEventListener("click",()=>void lt()),ot(s),rt(s),!0}function At(e){if(b!=="group_chat"||_!==e)return!1;const t=document.getElementById("chat-messages-scroll");if(!t)return!1;const s=fe.get(e)||S?.groups.find(c=>c.id===e),n=at(s);if(n.fp===ge)return!0;const a=t.scrollHeight-t.scrollTop-t.clientHeight<120;return ge=n.fp,t.innerHTML=n.html,a&&(t.scrollTop=t.scrollHeight),!0}let Ke="";function m(e=!1){const t=document.getElementById("app");if(!t)return;const n=document.activeElement?.id||"",a=["chat-input","group-input","pair-url-input"],c=new Map;for(const g of a){const i=document.getElementById(g);i&&i.value&&c.set(g,i.value)}let o="";if(h?b==="group_chat"&&_?o=Mt(_):b==="groups"?o=It():b==="spaces"?(te(),o=Lt()):b==="account_settings"?(te(),o=Tt()):b==="relay_settings"?o=Ct():(te(),o=St(r)):o=xt(),o===Ke){if(e){const g=document.getElementById("chat-messages-scroll");g&&(g.scrollTop=g.scrollHeight)}return}Ke=o,t.innerHTML=o;for(const[g,i]of c){const d=document.getElementById(g);d&&(d.value=i,d instanceof HTMLTextAreaElement&&K(d),g===n&&d.focus())}const p=document.getElementById("chat-messages-scroll");p&&e&&(p.scrollTop=p.scrollHeight),jt()}async function W(e=!0){if(h)try{const t=r,s=await h.rpc("relay.snapshot"),n=JSON.stringify({a:s.accounts.map(c=>[c.id,c.alias,c.authState,c.botState,c.quotaPercent,c.quotaText]),g:s.groups.map(c=>[c.id,c.messageCount])});S=s,te();const a=!t&&!!r;a||!M&&n!==Z&&b!=="account_chat"?(Z=n,m(a)):n!==Z&&(Z=n,r&&!Re(r)&&!M&&m(!1)),b==="account_chat"&&r&&(!O.has(r)||r!==t)&&U(r,!0)}catch(t){e||v(t instanceof Error?t.message:"刷新失败")}}async function U(e,t=!0){if(h)try{const s=O.has(e),n=await h.rpc("relay.getChat",{accountId:e});if(O.set(e,n),b==="account_chat"&&r===e){if(!Re(e))m(!s);else if(!s){const a=document.getElementById("chat-messages-scroll");a&&(a.scrollTop=a.scrollHeight)}}}catch(s){t||v(s instanceof Error?s.message:"读取对话失败")}}async function $e(e,t=!0){if(h)try{const s=fe.has(e),n=await h.rpc("relay.getGroup",{groupId:e});fe.set(e,n),b==="group_chat"&&_===e&&(At(e)||m(!s))}catch(s){t||v(s instanceof Error?s.message:"读取群聊失败")}}function _t(){Ce&&window.clearInterval(Ce);let e=0;Ce=window.setInterval(()=>{!h||document.hidden||(e+=1,b==="account_chat"&&r?(U(r,!0),e%4===0&&W(!0)):b==="spaces"&&r&&re!==!1&&!pe&&!de?e%2===0&&R(r,"refresh",void 0,!0):b==="group_chat"&&_?$e(_,!0):W(!0))},2400)}async function He(e){Xe(),h?.destroy(),h=new vt(e,t=>{T=t;const s=document.getElementById("brand-status-text"),n=document.getElementById("btn-open-relay-settings");if(s&&n){const a=t.hostOnline?`${e.mode==="relay"?"E2EE":"LAN"}${t.latencyMs!=null?` · ${t.latencyMs}ms`:""}`:t.error?"重连中":"连接中";s.textContent=a;const c=n.querySelector(".conn-dot");c&&(c.className=`conn-dot ${oe()}`)}else{const a=document.querySelector(".conn-dot");a&&(a.className=`conn-dot ${oe()}`)}}),m(!1),await h.connect(),e.mode==="relay"?window.setTimeout(()=>void W(!0),450):await W(!1),_t()}function Ae(e){if(r=e,kt(e),M=!1,A=!1,ee=!1,D=[],V=null,xe(),b==="spaces"){m(!1),re!==!1?R(e,"openSpaces"):be(e,!1);return}if(b==="account_settings"){m(!1),me(e,"settings",!1,{targetBucket:"settings"});return}b="account_chat",j="",m(!0),U(e,!1)}async function R(e,t,s,n=!1){if(!h||n&&(pe||de))return;ce&&(window.clearTimeout(ce),ce=null);const a=++ne,c=o=>{pe=o;const p=document.getElementById("mobile-mirror-busy");p&&(p.style.display=o?"block":"none")};de=!0,n||c(!0);try{const o=we.get(e),p=t==="openSpaces"||t==="reload"?18e3:11e3,g=await h.rpc("relay.mobileMirror",{accountId:e,action:t,rx:s?.rx,ry:s?.ry,deltaY:s?.deltaY,lastHash:t==="refresh"?o?.frameHash:void 0},p);if(re=!0,n&&a<ne)return;if(g.unchanged&&o){we.set(e,{...o,title:g.title||o.title,url:g.url||o.url});return}const i=!!o?.snapshotDataUrl,d=g.snapshotDataUrl?g:{...g,snapshotDataUrl:o?.snapshotDataUrl,frameHash:g.frameHash||o?.frameHash};if(we.set(e,d),!n&&a===ne&&c(!1),b==="spaces"&&r===e){const u=document.getElementById("mobile-mirror-img"),f=Be(d.snapshotDataUrl);u&&i&&f?(u.style.transition="",u.style.transform="",u.src=f):m(!1)}(t==="tap"||t==="openSpaces"||t==="back")&&(ce=window.setTimeout(()=>{ce=null,b==="spaces"&&r===e&&!pe&&!de&&R(e,"refresh",void 0,!0)},950))}catch(o){const p=o instanceof Error?o.message:String(o);/未知 Relay 指令|unknown/i.test(p)?(re=!1,b==="spaces"&&r===e&&(a===ne&&c(!1),m(!1),be(e,!1))):!n&&a===ne&&v(p||"空间同步超时，请重试")}finally{a===ne&&(de=!1,n||c(!1))}}async function ze(e,t=!0){if(h){Ue=!0,A&&m(!1);try{const s=await h.rpc("relay.listThreads",{accountId:e},18e3);ye.set(e,s),Array.isArray(s.spaces)&&s.spaces.length>0&&Ie.set(e,{accountId:e,title:"空间",url:s.url,spaces:s.spaces,navTabs:s.navTabs,newSpaceLabel:s.newSpaceLabel})}catch(s){t||v(s instanceof Error?s.message:"同步旁聊列表失败")}finally{Ue=!1,(A||b==="account_chat")&&m(!1)}}}async function be(e,t=!0){if(h){H=!0,b==="spaces"&&m(!1);try{const s=await h.rpc("relay.listSpaces",{accountId:e},2e4);Ie.set(e,s)}catch(s){t||v(s instanceof Error?s.message:"同步空间列表失败")}finally{H=!1,b==="spaces"&&m(!1)}}}async function ae(e,t){if(!h||!r)return;const s=r,n=++ue;ie+=1,G=!1,H=!0,he="native",v(t?`正在打开「${t}」…`:"正在同步当前空间…",1600),B&&m(!1);try{const a=await h.rpc("relay.openSpace",{accountId:s,href:e||void 0,label:t||void 0,wantSnapshot:!1},3e4);if(n!==ue||r!==s||b!=="spaces")return;B=a,a.messages&&a.messages.length>0&&O.set(s,{accountId:s,title:a.title,url:a.url,isGenerating:!!a.isGenerating,hasPendingApproval:!1,messages:a.messages})}catch(a){n===ue&&v(a instanceof Error?a.message:"打开空间失败")}finally{n===ue&&(H=!1,m(!1))}}async function Q(e,t){if(!h||!r||!B||G)return;const s=r,n=++ie,a=B.title,c=B.cropRect||void 0;G=!0,m(!1);try{const o=await h.rpc("relay.interactSpace",{accountId:s,action:e,title:a,cropRect:c,rx:t?.rx,ry:t?.ry,deltaY:t?.deltaY,actId:t?.actId,label:t?.label,wantSnapshot:t?.wantSnapshot??(he==="snapshot"||e==="snapshot")},26e3);if(n!==ie||r!==s||b!=="spaces")return;B=o,o.messages&&o.messages.length>0&&O.set(s,{accountId:s,title:o.title,url:o.url,isGenerating:!!o.isGenerating,hasPendingApproval:!1,messages:o.messages})}catch(o){n===ie&&v(o instanceof Error?o.message:"同步网页操作失败")}finally{n===ie&&(G=!1,m(!1))}}async function _e(e,t){if(!h||!r)return;const s=r;A=!1,b="account_chat",v(`正在切换到「${t||"会话"}」…`,1400),m(!1);try{const n=await h.rpc("relay.selectThread",{accountId:s,href:e||void 0,label:t||void 0},22e3);O.set(s,n),j="",r===s&&b==="account_chat"&&m(!0)}catch(n){v(n instanceof Error?n.message:"切换旁聊失败")}}async function me(e,t,s=!0,n){if(h){H=!0,(b==="spaces"||b==="account_settings")&&m(!1);try{const a=await h.rpc("relay.navigateSection",{accountId:e,section:t,url:n?.url,clickLabel:n?.clickLabel},22e3),c=n?.targetBucket??(t==="settings"||b==="account_settings"?"settings":"spaces");qe.set(`${e}:${c}`,a)}catch(a){s||v(a instanceof Error?a.message:"读取页面失败")}finally{H=!1,m(!1)}}}function q(e){if(M=!1,A=!1,ee=!1,V=null,e==="groups"){b="groups",_=null,m(!1),W(!0);return}if(e==="spaces"){te(),xe(),b="spaces",m(!1),r&&(re!==!1?R(r,"openSpaces"):be(r,!1));return}if(e==="account_settings"){te(),b="account_settings",m(!1),r&&me(r,"settings",!1,{targetBucket:"settings"});return}if(e==="relay_settings"){b="relay_settings",m(!1);return}if(te(),b="account_chat",j="",m(!0),r){const t=r;h?.rpc("relay.navigateSection",{accountId:t,section:"chat"}).catch(()=>{}),U(t,!0)}}function rt(e){e.querySelectorAll("[data-relay-option]").forEach(t=>{t.dataset.optBound!=="1"&&(t.dataset.optBound="1",t.addEventListener("click",()=>{const s=(t.dataset.relayOption||"").trim();if(!s||!r||!h)return;t.disabled=!0,t.classList.add("picked");const n=r;(async()=>{try{await h.rpc("relay.clickOption",{accountId:n,label:s}),v(`已选择：${s}`),window.setTimeout(()=>r===n&&void U(n,!0),850)}catch(a){t.disabled=!1,t.classList.remove("picked"),v(a instanceof Error?a.message:"选项点击失败",2400)}})()}))}),e.querySelectorAll("[data-relay-open-space-title]").forEach(t=>{t.dataset.spBound!=="1"&&(t.dataset.spBound="1",t.addEventListener("click",()=>{const s=(t.dataset.relayOpenSpaceHref||"").trim(),n=(t.dataset.relayOpenSpaceTitle||"Space").trim();r&&(b="spaces",m(),ae(s,n))}))})}function ot(e){e.querySelectorAll(".msg-img").forEach(t=>{t.addEventListener("click",()=>{const s=je(t.getAttribute("src"));s&&(V=s,m(!1))})})}async function Le(e="allow"){if(!(!r||!h))try{const t=await h.rpc("relay.approvePending",{accountId:r,decision:e});v(e==="deny"?t?.denied?"已拒绝本次授权":"已发送拒绝指令":t?.approved?"已允许本次授权":"已发送允许指令"),window.setTimeout(()=>r&&void U(r,!0),900)}catch(t){v(t instanceof Error?t.message:"授权操作失败")}}async function lt(){if(!r||!h)return;const e=r;try{await h.rpc("relay.stopGeneration",{accountId:e}),v("已发送停止指令"),window.setTimeout(()=>r===e&&void U(e,!0),600)}catch(t){v(t instanceof Error?t.message:"停止失败")}}async function Ut(){if(!r||!h)return;const e=r,t=document.getElementById("btn-load-earlier");t&&(t.disabled=!0,t.textContent="正在加载更早历史…");try{const s=await h.rpc("relay.loadEarlierChat",{accountId:e},2e4);O.set(e,s),b==="account_chat"&&r===e&&(j="",Re(e))}catch(s){v(s instanceof Error?s.message:"加载更早历史失败"),t&&(t.disabled=!1,t.textContent="↑ 加载更早历史")}}function ct(){document.getElementById("btn-load-earlier")?.addEventListener("click",()=>void Ut()),document.getElementById("btn-sync-history-empty")?.addEventListener("click",()=>{r&&(v("正在同步当前账号历史记录…",1600),j="",U(r,!1))})}function jt(){ct(),document.getElementById("btn-pair-submit")?.addEventListener("click",()=>{const i=document.getElementById("pair-url-input")?.value||"",d=Je(i,window.location.origin);if(!d){/^wss?:\/\//i.test(i.trim())||i.includes(".workers.dev")?v("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴",4e3):v("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接",3200);return}Qe(d),He(d),v("配对成功，正在连接电脑端…")}),document.querySelectorAll("[data-open-switcher]").forEach(i=>{i.addEventListener("click",()=>{A=!1,M=!M,m(!1)})}),document.getElementById("btn-open-threads")?.addEventListener("click",()=>{M=!1,A=!A,m(!1),A&&r&&ze(r,!1)}),document.getElementById("threads-backdrop")?.addEventListener("click",()=>{A=!1,m(!1)}),document.getElementById("btn-close-threads")?.addEventListener("click",()=>{A=!1,m(!1)}),document.getElementById("btn-drawer-refresh-threads")?.addEventListener("click",()=>{r&&ze(r,!1)}),document.getElementById("btn-open-relay-settings")?.addEventListener("click",()=>{q("relay_settings")}),document.getElementById("btn-back-from-relay")?.addEventListener("click",()=>{q("account_chat")}),document.getElementById("btn-drawer-new-chat")?.addEventListener("click",async i=>{if(!r||!h)return;const d=i.currentTarget?.dataset.newSideLabel||"";A=!1;try{d?(await _e("",d),v("已发起新旁聊")):(await h.rpc("relay.newChat",{accountId:r}),O.delete(r),ke.delete(r),j="",v("已开启新对话"),m(!0),window.setTimeout(()=>r&&void U(r,!0),1200))}catch(u){v(u instanceof Error?u.message:"开启新对话失败")}}),document.querySelectorAll("[data-select-thread-idx]").forEach(i=>{i.addEventListener("click",()=>{_e(i.dataset.threadHref||"",i.dataset.threadLabel||"")})}),document.querySelectorAll("[data-open-muse-nav-label]").forEach(i=>{i.addEventListener("click",async()=>{if(!r)return;const d=i.dataset.openMuseNavHref||"",u=i.dataset.openMuseNavLabel||"";A=!1,/spaces|空间/i.test(d+" "+u)?q("spaces"):/settings|设置/i.test(d+" "+u)?q("account_settings"):(b="spaces",m(!1),await me(r,"openItem",!1,{url:d,clickLabel:u,targetBucket:"spaces"}))})}),document.getElementById("btn-drawer-go-main")?.addEventListener("click",()=>{_e("https://muse.ai/","主对话")}),document.getElementById("btn-drawer-go-spaces")?.addEventListener("click",()=>q("spaces")),document.getElementById("btn-drawer-go-acc-settings")?.addEventListener("click",()=>q("account_settings")),document.querySelectorAll("[data-nav-tab]").forEach(i=>{i.addEventListener("click",()=>{const d=i.dataset.navTab;d&&q(d)})}),document.getElementById("btn-refresh-spaces")?.addEventListener("click",()=>{r&&be(r,!1)}),document.getElementById("btn-spaces-reload")?.addEventListener("click",()=>{r&&be(r,!1)}),document.getElementById("btn-spaces-live-current")?.addEventListener("click",()=>{ae("","")}),document.getElementById("btn-new-space")?.addEventListener("click",i=>{const d=i.currentTarget?.dataset.newSpaceLabel||"新建空间";ae("",d)}),document.getElementById("btn-back-spaces-list")?.addEventListener("click",()=>{xe(),m(!1)}),document.getElementById("btn-refresh-space-detail")?.addEventListener("click",()=>{B&&Q("refresh")}),document.getElementById("btn-refresh-space-empty")?.addEventListener("click",()=>{B&&ae(B.url||"",B.title||"")}),document.getElementById("btn-toggle-space-view")?.addEventListener("click",()=>{B&&(he==="snapshot"?(he="native",m(!1)):(he="snapshot",B.snapshotDataUrl?m(!1):Q("snapshot",{wantSnapshot:!0})))}),document.getElementById("btn-mirror-back")?.addEventListener("click",()=>{r&&R(r,"back")}),document.getElementById("btn-mirror-refresh")?.addEventListener("click",()=>{r&&R(r,"reload")});const e=document.getElementById("mobile-mirror-stage");if(e){let i=0,d=0,u=!1,f=0;const $=(w,y)=>{const x=(document.getElementById("mobile-mirror-img")||e).getBoundingClientRect();return x.width<20||x.height<20?null:{rx:Math.max(0,Math.min(1,(w-x.left)/x.width)),ry:Math.max(0,Math.min(1,(y-x.top)/x.height)),rect:x}},L=(w,y)=>{const I=e.getBoundingClientRect(),x=document.createElement("span");x.className="space-tap-dot",x.style.left=`${w-I.left}px`,x.style.top=`${y-I.top}px`,e.appendChild(x),window.setTimeout(()=>x.remove(),420)};e.addEventListener("touchstart",w=>{if(w.touches.length!==1)return;u=!0,i=w.touches[0].clientX,d=w.touches[0].clientY;const y=document.getElementById("mobile-mirror-img");y&&(y.style.transition="none")},{passive:!0}),e.addEventListener("touchmove",w=>{if(!u||w.touches.length!==1)return;w.preventDefault();const y=w.touches[0].clientY-d,I=w.touches[0].clientX-i;if(Math.abs(y)>8&&Math.abs(y)>=Math.abs(I)){const x=document.getElementById("mobile-mirror-img");if(x){const N=Math.max(-68,Math.min(68,Math.round(y*.35)));x.style.transform=`translateY(${N}px)`}}},{passive:!1}),e.addEventListener("touchend",w=>{if(!u||!r)return;u=!1,f=Date.now();const y=document.getElementById("mobile-mirror-img"),I=w.changedTouches[0];if(!I){y&&(y.style.transition="transform 160ms ease",y.style.transform="");return}const x=I.clientX-i,N=I.clientY-d,J=$(I.clientX,I.clientY);if(!J){y&&(y.style.transition="transform 160ms ease",y.style.transform="");return}if(Math.abs(N)>=20&&Math.abs(N)>=Math.abs(x)){const k=Math.round(-N*1.8);y&&(y.style.transition="transform 180ms ease",y.style.transform=""),R(r,"scroll",{rx:J.rx,ry:J.ry,deltaY:k})}else y&&(y.style.transition="transform 120ms ease",y.style.transform=""),Math.hypot(x,N)<18&&(L(I.clientX,I.clientY),R(r,"tap",{rx:J.rx,ry:J.ry}))}),e.addEventListener("click",w=>{if(Date.now()-f<500||!r)return;const y=$(w.clientX,w.clientY);y&&(L(w.clientX,w.clientY),R(r,"tap",{rx:y.rx,ry:y.ry}))});let C=null,E=0;e.addEventListener("wheel",w=>{if(w.preventDefault(),!r)return;E+=w.deltaY;const y=$(w.clientX,w.clientY)||{rx:.5,ry:.5};C&&window.clearTimeout(C),C=window.setTimeout(()=>{const I=Math.round(E);E=0,r&&Math.abs(I)>=10&&R(r,"scroll",{rx:y.rx,ry:y.ry,deltaY:I})},120)},{passive:!1})}const t=document.getElementById("space-live-iframe");t&&B&&B.spaceHtml&&(t.srcdoc=Bt(B)),document.getElementById("btn-space-snap-refresh")?.addEventListener("click",()=>{Q("snapshot",{wantSnapshot:!0})}),document.getElementById("btn-space-scroll-up")?.addEventListener("click",()=>{Q("scroll",{deltaY:-440,wantSnapshot:!0})}),document.getElementById("btn-space-scroll-down")?.addEventListener("click",()=>{Q("scroll",{deltaY:440,wantSnapshot:!0})}),document.getElementById("space-mirror-stage")?.addEventListener("click",i=>{if(G)return;const d=i.currentTarget,u=document.getElementById("space-mirror-img");if(!d||!u)return;const f=u.getBoundingClientRect();if(f.width<20||f.height<20)return;const $=Math.max(0,Math.min(1,(i.clientX-f.left)/f.width)),L=Math.max(0,Math.min(1,(i.clientY-f.top)/f.height)),C=document.createElement("span");C.className="space-tap-dot",C.style.left=`${$*100}%`,C.style.top=`${L*100}%`,d.appendChild(C),window.setTimeout(()=>C.remove(),480),Q("tap",{rx:$,ry:L,wantSnapshot:!0})}),document.getElementById("btn-space-open-chat")?.addEventListener("click",()=>{b="account_chat",j="",m(!0),r&&U(r,!0)}),document.getElementById("btn-spaces-focus-desktop")?.addEventListener("click",async()=>{if(!(!r||!h))try{await h.rpc("relay.navigateSection",{accountId:r,section:"focusDesktop"}),v("已在电脑端切到该账号前台")}catch(i){v(i instanceof Error?i.message:"切到电脑端前台失败")}}),document.querySelectorAll("[data-open-space-label]").forEach(i=>{i.addEventListener("click",()=>{ae(i.dataset.openSpaceHref||"",i.dataset.openSpaceLabel||"")})}),document.querySelectorAll("[data-space-action]").forEach(i=>{i.addEventListener("click",()=>{ae("",i.dataset.spaceAction||"")})}),document.getElementById("btn-set-refresh-quota")?.addEventListener("click",async()=>{v("正在同步全部账号额度…",1400);try{await h?.rpc("relay.refreshQuota",{})}catch{}Z="",await W(!1),m(!1)}),document.getElementById("btn-set-reload-web")?.addEventListener("click",async()=>{if(!(!r||!h)){v("正在刷新该账号的 Muse 网页…",1500);try{await h.rpc("relay.navigateSection",{accountId:r,section:"reload"}),v("网页已刷新")}catch(i){v(i instanceof Error?i.message:"刷新网页失败")}}}),document.getElementById("btn-set-open-muse-settings")?.addEventListener("click",()=>{r&&(v("正在同步该账号的 Muse 网页设置…",1500),me(r,"settings",!1,{targetBucket:"settings"}))}),document.getElementById("btn-set-focus-desktop")?.addEventListener("click",async()=>{if(!(!r||!h))try{await h.rpc("relay.navigateSection",{accountId:r,section:"focusDesktop"}),v("已在电脑端切到该账号前台")}catch(i){v(i instanceof Error?i.message:"切到电脑端前台失败")}}),document.getElementById("btn-set-go-chat")?.addEventListener("click",()=>q("account_chat")),document.querySelectorAll("[data-open-settings-label]").forEach(i=>{i.addEventListener("click",async()=>{if(!r)return;const d=i.dataset.openSettingsHref||"",u=i.dataset.openSettingsLabel||"";v(`正在同步「${u}」…`,1400),await me(r,"openItem",!1,{url:d,clickLabel:u,targetBucket:"settings"})})}),document.getElementById("switcher-backdrop")?.addEventListener("click",()=>{M=!1,m(!1)}),document.getElementById("btn-close-sheet")?.addEventListener("click",()=>{M=!1,m(!1)}),document.querySelectorAll("[data-switch-account]").forEach(i=>{i.addEventListener("click",()=>{const d=i.dataset.switchAccount;d&&Ae(d)})}),document.getElementById("btn-sw-refresh")?.addEventListener("click",async()=>{v("正在同步全部账号状态…",1200);try{await h?.rpc("relay.refreshQuota",{})}catch{}Z="",await W(!1),m(!1)}),document.getElementById("btn-sw-best")?.addEventListener("click",async()=>{if(h){M=!1,m(!1);try{const i=await h.rpc("relay.switchBest",{handoff:!1});i?.accountId&&(v(`已切至最充裕号：${i.alias||""}`),Ae(i.accountId))}catch(i){v(i instanceof Error?i.message:"切换失败"),m(!1)}}}),document.getElementById("btn-sw-acc-settings")?.addEventListener("click",()=>q("account_settings")),document.getElementById("btn-sw-relay-conn")?.addEventListener("click",()=>q("relay_settings")),document.getElementById("btn-refresh-snapshot")?.addEventListener("click",async()=>{v("正在同步电脑端状态…",1200),Z="",await W(!1),m(!1)}),document.querySelectorAll("[data-open-group]").forEach(i=>{i.addEventListener("click",()=>{const d=i.dataset.openGroup;d&&(_=d,b="group_chat",ge="",m(!0),$e(d,!1))})}),document.getElementById("btn-back-groups")?.addEventListener("click",()=>{_=null,b="groups",m(!1),W(!0)}),document.getElementById("btn-refresh-chat")?.addEventListener("click",()=>{r&&(j="",U(r,!1))}),document.getElementById("btn-refresh-group")?.addEventListener("click",()=>{_&&(ge="",$e(_,!1))}),document.getElementById("btn-new-chat")?.addEventListener("click",async()=>{if(!(!r||!h))try{await h.rpc("relay.newChat",{accountId:r}),O.delete(r),ke.delete(r),j="",v("已开启新对话"),m(!0),window.setTimeout(()=>r&&void U(r,!0),1200)}catch(i){v(i instanceof Error?i.message:"开启新对话失败")}}),document.getElementById("btn-handoff-chat")?.addEventListener("click",async()=>{if(!(!r||!h)){v("正在提取上下文并切换最充裕号…");try{const i=await h.rpc("relay.switchBest",{currentAccountId:r,handoff:!0});i?.accountId&&(v(`已续聊切换至 ${i.alias||"最充裕号"}`),Ae(i.accountId))}catch(i){v(i instanceof Error?i.message:"跨号续聊失败")}}}),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Le("allow")),document.getElementById("btn-deny-pending")?.addEventListener("click",()=>void Le("deny")),document.getElementById("btn-stop-generation")?.addEventListener("click",()=>void lt());const s=document.getElementById("chat-messages-scroll");s&&(ot(s),rt(s)),document.getElementById("btn-close-lightbox")?.addEventListener("click",()=>{V=null,m(!1)}),document.getElementById("img-lightbox")?.addEventListener("click",i=>{i.target===i.currentTarget&&(V=null,m(!1))}),document.getElementById("btn-pick-photo")?.addEventListener("click",()=>{document.getElementById("chat-photo-input")?.click()}),document.getElementById("chat-photo-input")?.addEventListener("change",async i=>{const d=i.target,u=Array.from(d.files||[]).slice(0,2);d.value="";for(const f of u){if(D.length>=2)break;const $=await wt(f);$&&D.push($)}m(!1)}),document.querySelectorAll("[data-remove-photo]").forEach(i=>{i.addEventListener("click",()=>{const d=Number(i.dataset.removePhoto);Number.isInteger(d)&&d>=0&&d<D.length&&(D.splice(d,1),m(!1))})}),document.getElementById("btn-toggle-prompts")?.addEventListener("click",()=>{ee=!ee,m(!1)}),document.querySelectorAll("[data-quick-prompt]").forEach(i=>{i.addEventListener("click",()=>{const d=document.getElementById("chat-input");if(!d)return;d.value=i.dataset.quickPrompt||"",K(d),ee=!1,m(!1);const u=document.getElementById("chat-input");u&&(u.value=i.dataset.quickPrompt||"",K(u),u.focus())})}),document.querySelectorAll("[data-mention]").forEach(i=>{i.addEventListener("click",()=>{const d=document.getElementById("group-input");if(!d)return;const u=i.dataset.mention||"";d.value=d.value?`${d.value.trimEnd()} ${u}`:u,K(d),d.focus()})});const n=document.getElementById("chat-input");n?.addEventListener("input",()=>K(n));const a=document.getElementById("group-input");a?.addEventListener("input",()=>K(a));const c=document.getElementById("app"),o=i=>{c?.classList.toggle("kb-open",i)};n?.addEventListener("focus",()=>o(!0)),n?.addEventListener("blur",()=>window.setTimeout(()=>o(!1),120)),a?.addEventListener("focus",()=>o(!0)),a?.addEventListener("blur",()=>window.setTimeout(()=>o(!1),120));const p=async()=>{const i=document.getElementById("chat-input");if(!i||!r||!h||z)return;const d=i.value.trim(),u=D.slice(0,2);if(!d&&u.length===0)return;const f=r;z=!0,i.value="",D=[],K(i),ke.set(f,{text:d||"[图片]",atMs:Date.now()}),m(!0);const $=document.getElementById("btn-send-chat");$&&($.disabled=!0);try{await h.rpc("relay.sendChat",u.length>0?{accountId:f,text:d,attachments:u}:{accountId:f,text:d},35e3),window.setTimeout(()=>r===f&&void U(f,!0),900)}catch(L){v(L instanceof Error?L.message:"发送失败")}finally{z=!1;const L=document.getElementById("btn-send-chat");L&&(L.disabled=!1)}};document.getElementById("btn-send-chat")?.addEventListener("click",()=>void p()),n?.addEventListener("keydown",i=>{i.key==="Enter"&&!i.shiftKey&&!i.isComposing&&(i.preventDefault(),p())});const g=async()=>{const i=document.getElementById("group-input");if(!i||!_||!h||z)return;const d=i.value.trim();if(!d)return;const u=_;z=!0,i.value="",K(i);const f=document.getElementById("btn-send-group");f&&(f.disabled=!0);try{await h.rpc("relay.sendGroup",{groupId:u,text:d},35e3),await $e(u,!0)}catch($){v($ instanceof Error?$.message:"群聊发送失败")}finally{z=!1;const $=document.getElementById("btn-send-group");$&&($.disabled=!1)}};document.getElementById("btn-send-group")?.addEventListener("click",()=>void g()),a?.addEventListener("keydown",i=>{i.key==="Enter"&&!i.shiftKey&&!i.isComposing&&(i.preventDefault(),g())}),document.getElementById("btn-copy-pair-url")?.addEventListener("click",async()=>{if(!h)return;const i=mt(h.config);try{await navigator.clipboard.writeText(i),v("已复制完整配对链接，可在 Safari 直接打开")}catch{v("请直接复制浏览器地址栏链接即可",2800)}}),document.getElementById("btn-reconnect")?.addEventListener("click",()=>{h&&(He(h.config),v("正在重新连接…"))}),document.getElementById("btn-unpair")?.addEventListener("click",()=>{h?.destroy(),h=null,S=null,O.clear(),ye.clear(),Ie.clear(),xe(),qe.clear(),fe.clear(),r=null,_=null,M=!1,A=!1,D=[],V=null,ft(),v("已解除配对"),m(!1)})}window.addEventListener("message",e=>{const t=document.getElementById("space-live-iframe");if(!t||!t.contentWindow||e.source!==t.contentWindow)return;const s=e.data;!s||s.type!=="__muse_phone_space_act__"||!Ee||s.nonce!==Ee||b!=="spaces"||!B||G||Q("clickAct",{actId:typeof s.actId=="string"?s.actId:"",label:typeof s.label=="string"?s.label:"",wantSnapshot:!1})});if("serviceWorker"in navigator&&window.location.protocol!=="file:"){let e=!1;navigator.serviceWorker.addEventListener("controllerchange",()=>{e||(e=!0,window.location.reload())}),window.addEventListener("load",()=>{navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).then(t=>{t.update().catch(()=>{}),document.addEventListener("visibilitychange",()=>{document.hidden||t.update().catch(()=>{})})}).catch(()=>{})})}const Ht=gt(),Ve=Ht||pt();Ve?He(Ve):m(!1);
