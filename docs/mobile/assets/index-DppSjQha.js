(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))n(i);new MutationObserver(i=>{for(const c of i)if(c.type==="childList")for(const r of c.addedNodes)r.tagName==="LINK"&&r.rel==="modulepreload"&&n(r)}).observe(document,{childList:!0,subtree:!0});function s(i){const c={};return i.integrity&&(c.integrity=i.integrity),i.referrerPolicy&&(c.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?c.credentials="include":i.crossOrigin==="anonymous"?c.credentials="omit":c.credentials="same-origin",c}function n(i){if(i.ep)return;i.ep=!0;const c=s(i);fetch(i.href,c)}})();const Pe="muse_mobile_relay_conn_v1";function vt(e){const t=e.length%4===0?"":"=".repeat(4-e.length%4),s=(e+t).replace(/-/g,"+").replace(/_/g,"/"),n=atob(s),i=new Uint8Array(n.length);for(let c=0;c<n.length;c++)i[c]=n.charCodeAt(c);return i}function ze(e){let t="";for(let s=0;s<e.length;s++)t+=String.fromCharCode(e[s]);return btoa(t)}function Ke(e){const t=atob(e),s=new Uint8Array(t.length);for(let n=0;n<t.length;n++)s[n]=t.charCodeAt(n);return s}function st(e,t){const s=(e||"").trim();if(!s)return null;let n="",i=t||"";if(s.includes("#")){const u=s.indexOf("#"),g=s.slice(0,u);if(n=s.slice(u+1),/^https?:\/\//i.test(g))try{i=new URL(g).origin}catch{}}else if(s.includes("?")){const u=s.indexOf("?"),g=s.slice(0,u);if(n=s.slice(u+1),/^https?:\/\//i.test(g))try{i=new URL(g).origin}catch{}}else if(s.includes("="))n=s;else return null;const c=new URLSearchParams(n),r=(c.get("relay")||"").trim(),p=(c.get("room")||"").trim(),m=(c.get("key")||"").trim();if(r&&p&&m&&/^(?:https?|wss?):\/\//i.test(r))return{mode:"relay",relayUrl:r.replace(/\/+$/,""),roomId:p,e2eeKey:m};const a=(c.get("pair")||c.get("token")||"").trim(),d=(c.get("host")||i||"").trim().replace(/\/+$/,"");return a&&d&&/^https?:\/\//i.test(d)?{mode:"lan",hostUrl:d,token:a}:null}function bt(){try{const e=localStorage.getItem(Pe);if(!e)return null;const t=JSON.parse(e);if(t&&t.mode==="lan"&&t.hostUrl&&t.token||t&&t.mode==="relay"&&t.relayUrl&&t.roomId&&t.e2eeKey)return t}catch{}return null}function yt(e){return e.mode==="relay"?`#relay=${encodeURIComponent(e.relayUrl)}&room=${encodeURIComponent(e.roomId)}&key=${encodeURIComponent(e.e2eeKey)}`:typeof window<"u"&&window.location.origin===e.hostUrl?`#pair=${encodeURIComponent(e.token)}`:`#host=${encodeURIComponent(e.hostUrl)}&pair=${encodeURIComponent(e.token)}`}function wt(e){return`${typeof window<"u"?`${window.location.origin}${window.location.pathname}`:"https://museswitcher.org/mobile/"}${yt(e)}`}function nt(e){try{window.location.hash&&window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}`)}catch{}}function at(e){try{localStorage.setItem(Pe,JSON.stringify(e))}catch{}nt()}function kt(){try{localStorage.removeItem(Pe)}catch{}try{window.history.replaceState(null,"",window.location.pathname+window.location.search)}catch{}}function $t(){const e=window.location.hash||"";if(!e||e.length<4)return null;const t=st(window.location.href,window.location.origin);return t&&at(t),t}class Et{constructor(t,s){this.ws=null,this.cryptoKey=null,this.pending=new Map,this.reconnectTimer=null,this.pingTimer=null,this.lastRxAt=0,this.onWakeBound=null,this.destroyed=!1,this.status={connected:!1,hostOnline:!1,latencyMs:null,error:null},this.cfg=t,this.onStatusChange=s}get config(){return this.cfg}emitStatus(t){this.status={...this.status,...t},this.onStatusChange(this.status)}async connect(){if(this.cfg.mode==="lan"){this.emitStatus({connected:!0,hostOnline:!0,error:null});return}if(!this.cryptoKey){let t;try{t=vt(this.cfg.e2eeKey)}catch{this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效，请重新扫码配对"});return}if(t.length!==32){this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效（需 32 字节）"});return}const s=t.buffer.slice(t.byteOffset,t.byteOffset+t.byteLength);this.cryptoKey=await crypto.subtle.importKey("raw",s,"AES-GCM",!1,["encrypt","decrypt"])}this.attachWakeListeners(),this.openWebSocket()}attachWakeListeners(){this.onWakeBound||typeof window>"u"||(this.onWakeBound=()=>{if(this.destroyed||this.cfg.mode!=="relay"||typeof document<"u"&&document.visibilityState==="hidden")return;const t=this.lastRxAt>0&&Date.now()-this.lastRxAt>2e4;if(!this.ws||this.ws.readyState!==WebSocket.OPEN||t)this.forceReconnect();else try{this.ws.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}},window.addEventListener("online",this.onWakeBound),window.addEventListener("focus",this.onWakeBound),typeof document<"u"&&document.addEventListener("visibilitychange",this.onWakeBound))}forceReconnect(){if(this.destroyed||this.cfg.mode!=="relay")return;this.reconnectTimer&&(window.clearTimeout(this.reconnectTimer),this.reconnectTimer=null),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null);const t=this.ws;if(this.ws=null,t){t.onclose=null,t.onerror=null,t.onmessage=null;try{t.close()}catch{}}this.openWebSocket()}openWebSocket(){if(this.destroyed||this.cfg.mode!=="relay"||this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const s=`${this.cfg.relayUrl.replace(/^http:\/\//i,"ws://").replace(/^https:\/\//i,"wss://")}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;try{const n=new WebSocket(s);this.ws=n,this.lastRxAt=Date.now(),n.onopen=()=>{this.ws===n&&(this.lastRxAt=Date.now(),this.emitStatus({connected:!0,error:null}),this.pingTimer&&window.clearInterval(this.pingTimer),this.pingTimer=window.setInterval(()=>{if(!(this.ws!==n||n.readyState!==WebSocket.OPEN)){if(Date.now()-this.lastRxAt>34e3){this.forceReconnect();return}try{n.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}}},15e3))},n.onmessage=i=>{this.ws===n&&(this.lastRxAt=Date.now(),this.handleWsMessage(String(i.data||"")))},n.onerror=()=>{this.ws===n&&this.emitStatus({error:"中继连接异常，正在重试…"})},n.onclose=()=>{this.ws===n&&(this.ws=null,this.emitStatus({connected:!1,hostOnline:!1}),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null),this.destroyed||(this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.reconnectTimer=window.setTimeout(()=>this.openWebSocket(),2200)))}}catch(n){this.emitStatus({connected:!1,hostOnline:!1,error:n instanceof Error?n.message:"无法建立 WebSocket 连接"})}}async handleWsMessage(t){let s;try{s=JSON.parse(t)}catch{return}if(s.type==="presence"||s.type==="pong"){this.emitStatus({connected:!0,hostOnline:!!s.hostOnline,error:s.hostOnline?null:"电脑端 Muse Switcher 暂未在线"});return}if(s.type==="error"){const n=typeof s.id=="string"?s.id:"",i=s.message==="host_offline"?"电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联":String(s.message||"中继返回错误");if(n&&this.pending.has(n)){const c=this.pending.get(n);window.clearTimeout(c.timer),this.pending.delete(n),c.reject(new Error(i))}else this.emitStatus({hostOnline:s.message!=="host_offline",error:i});return}if(s.type==="e2ee"&&typeof s.iv=="string"&&typeof s.ct=="string"&&this.cryptoKey)try{const n=Ke(s.iv),i=Ke(s.ct),c=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),r=i.buffer.slice(i.byteOffset,i.byteOffset+i.byteLength),p=await crypto.subtle.decrypt({name:"AES-GCM",iv:c},this.cryptoKey,r),m=new TextDecoder().decode(p),a=JSON.parse(m);if(a.dir&&a.dir!=="h2c"||a.roomId&&this.cfg.mode==="relay"&&a.roomId!==this.cfg.roomId)return;if(a.id&&this.pending.has(a.id)){const d=this.pending.get(a.id);window.clearTimeout(d.timer),this.pending.delete(a.id),a.ok?d.resolve(a.data):d.reject(new Error(a.error||"桌面端执行失败"))}}catch{}}async rpc(t,s={},n=25e3){const i=performance.now();if(this.cfg.mode==="lan"){const d=new AbortController,u=window.setTimeout(()=>d.abort(),n);try{const g=await fetch(`${this.cfg.hostUrl}/api/rpc`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${this.cfg.token}`},body:JSON.stringify({method:t,params:s}),signal:d.signal});if(window.clearTimeout(u),g.status===401)throw new Error("配对令牌已失效，请在电脑端重新扫码配对");const $=await g.json(),L=Math.round(performance.now()-i);if(!$.ok)throw new Error($.error||`请求失败 (${g.status})`);return this.emitStatus({connected:!0,hostOnline:!0,latencyMs:L,error:null}),$.data}catch(g){window.clearTimeout(u);const $=g instanceof Error&&g.name==="AbortError"?"请求超时，请检查手机与电脑是否在同一网络":g instanceof Error?g.message:"连接电脑失败";throw this.emitStatus({connected:!1,hostOnline:!1,error:$}),new Error($)}}if(this.cryptoKey||await this.connect(),!this.ws||this.ws.readyState!==WebSocket.OPEN)throw this.openWebSocket(),new Error("正在连接公网加密中继，请稍候重试…");const c=`m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`,r=new TextEncoder().encode(JSON.stringify({id:c,method:t,params:s,ts:Date.now(),dir:"c2h",roomId:this.cfg.roomId})),p=crypto.getRandomValues(new Uint8Array(12)),m=await crypto.subtle.encrypt({name:"AES-GCM",iv:p},this.cryptoKey,r),a={v:1,type:"e2ee",id:c,iv:ze(p),ct:ze(new Uint8Array(m))};return new Promise((d,u)=>{const g=window.setTimeout(()=>{this.pending.delete(c),u(new Error("远程响应超时，请确认电脑端在线"))},n);this.pending.set(c,{resolve:$=>{this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Math.round(performance.now()-i),error:null}),d($)},reject:u,timer:g}),this.ws.send(JSON.stringify(a))})}destroy(){this.destroyed=!0,this.onWakeBound&&typeof window<"u"&&(window.removeEventListener("online",this.onWakeBound),window.removeEventListener("focus",this.onWakeBound),typeof document<"u"&&document.removeEventListener("visibilitychange",this.onWakeBound),this.onWakeBound=null),this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.pingTimer&&window.clearInterval(this.pingTimer);for(const t of this.pending.values())window.clearTimeout(t.timer),t.reject(new Error("连接已关闭"));this.pending.clear();try{this.ws?.close()}catch{}this.ws=null}}const it="muse_mobile_last_account_v1",rt="https://github.com/lucaisgrowing/muse-switcher",xt='<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.94c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>';let h=null,T={connected:!1,hostOnline:!1,latencyMs:null,error:null},S=null,b="account_chat",o=null,_=null,M=!1,A=!1,qe=!1,H=!1,te=!1,O=new Map,ke=new Map,Ae=new Map,$e=new Map,oe=null,he=!1,ue=!1,ae=0,ce=null,B=null,me="native",G=!1,pe=0,re=0,Be="";function Le(){pe+=1,re+=1,B=null,H=!1,G=!1}let We=new Map,Ee=new Map,fe=new Map,X=!1,Ie=null,je=null,He=null,j="",ve="",ee="",D=[],Q=null;function l(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function Me(e){const t=String(e||"").trim();return/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(t)?t:""}function De(e){const t=String(e||"").trim();return/^https?:\/\/[^\s"'<>]+$/i.test(t)?t:Me(t)}function Je(e){const t=String(e||"").trim();return!t||/[<>;{}()\\]|url\s*\(|expression\s*\(/i.test(t)?"":t.slice(0,64)}function Xe(e,t){const s=String(e||"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"");try{const i=new DOMParser().parseFromString(s,"text/html");return i.querySelectorAll("script, iframe, object, embed, applet, frame, frameset, meta[http-equiv], base").forEach(c=>c.remove()),i.querySelectorAll("*").forEach(c=>{for(const r of Array.from(c.attributes)){const p=r.name.toLowerCase(),m=r.value.trim();(p.startsWith("on")||p==="srcdoc"||(p==="href"||p==="src"||p==="action"||p==="formaction"||p==="xlink:href")&&/^(?:javascript|vbscript|data:text\/html):/i.test(m.replace(/[\s\u0000-\u001f]+/g,"")))&&c.removeAttribute(r.name)}}),t?`<!doctype html>
${i.documentElement.outerHTML}`:i.body.innerHTML}catch{return l(s)}}function St(){const e=new Uint8Array(12);return typeof crypto<"u"&&crypto.getRandomValues&&crypto.getRandomValues(e),Array.from(e,t=>t.toString(16).padStart(2,"0")).join("")||String(Date.now())}function ot(e){const t=String(e||"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"").trim(),s=[],n=c=>{const r=s.length;return s.push(c),`\0HOLD${r}\0`};let i=l(t);return i=i.replace(/```([\s\S]*?)```/g,(c,r)=>n(`<pre><code>${r.trim()}</code></pre>`)),i=i.replace(/`([^`\n]+)`/g,(c,r)=>n(`<code>${r}</code>`)),i=i.replace(/\[([^\]]{1,120})\]\((https?:\/\/[^\s<>"')]+)\)/g,(c,r,p)=>n(`<a href="${p}" target="_blank" rel="noopener noreferrer">${r}</a>`)),i=i.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>"),i=i.replace(/(https?:\/\/[^\s<>"')]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'),i.replace(/\u0000HOLD(\d+)\u0000/g,(c,r)=>s[Number(r)]??"")}function lt(e,t){if(!e)return"";const s=String(t||"").trim().slice(0,220);return`<div class="approval-banner">
    <div class="approval-info">
      <div class="approval-title">⚠️ 该账号有待确认的工具授权</div>
      ${s?`<div class="approval-detail">${l(s)}</div>`:""}
    </div>
    <div class="approval-actions">
      <button class="btn sm" id="btn-deny-pending">拒绝</button>
      <button class="btn sm primary" id="btn-approve-pending">允许</button>
    </div>
  </div>`}async function Bt(e){return new Promise(t=>{const s=new FileReader;s.onerror=()=>t(null),s.onload=()=>{const n=new Image;n.onerror=()=>t(null),n.onload=()=>{try{const c=Math.min(1,1200/Math.max(n.width||1,n.height||1)),r=Math.max(1,Math.round((n.width||1)*c)),p=Math.max(1,Math.round((n.height||1)*c)),m=document.createElement("canvas");m.width=r,m.height=p;const a=m.getContext("2d");if(!a){t(null);return}a.drawImage(n,0,0,r,p);const d=m.toDataURL("image/jpeg",.8);if(!d||!d.startsWith("data:image/")){t(null);return}t({id:`mob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,7)}`,name:(e.name||"photo.jpg").replace(/\.[^.]+$/,"")+".jpg",mimeType:"image/jpeg",dataUrl:d})}catch{t(null)}},n.src=String(s.result||"")},s.readAsDataURL(e)})}function v(e,t=2200){Ie=e,Qe(),je&&window.clearTimeout(je),je=window.setTimeout(()=>{Ie=null,Qe()},t)}function Qe(){let e=document.getElementById("muse-mobile-toast");if(!Ie){e?.remove();return}e||(e=document.createElement("div"),e.id="muse-mobile-toast",e.className="toast",document.body.appendChild(e)),e.textContent=Ie}function ne(e){return(e||"M").trim().slice(0,1).toUpperCase()}function Lt(e){try{localStorage.setItem(it,e)}catch{}}function It(){try{return localStorage.getItem(it)}catch{return null}}function Ge(){return[...S?.accounts??[]].sort((t,s)=>+!!s.pinned-+!!t.pinned)}function se(){const e=Ge();if(e.length===0){o=null;return}if(o&&e.some(s=>s.id===o))return;const t=It();if(t&&e.some(s=>s.id===t)){o=t;return}if(S?.activeAccountId&&e.some(s=>s.id===S.activeAccountId)){o=S.activeAccountId;return}o=e[0].id}function le(){return h?T.connected&&T.hostOnline?"ok":T.connected?"warn":"err":""}function be(e){return e.botState==="needs_auth"?"warn":e.botState==="working"?"working":e.authState==="authenticated"?"ok":e.authState==="logged_out"?"err":""}function _e(e){const t=e.quotaDetail;if(t){const n=t.planUsedPercent??e.quotaPercent??0;return n>=99&&t.extraLabel?{pct:t.extraUsedPercent??0,label:`基础满 · 额外 ${t.extraUsedPercent??0}%`,isExtra:!0}:{pct:n,label:`${t.planLabel||"基础"} ${n}%`,isExtra:!1}}const s=e.quotaPercent??0;return{pct:s,label:e.quotaText||(e.quotaPercent!=null?`已用 ${s}%`:"在线"),isExtra:!1}}function J(e){e.style.height="auto",e.style.height=`${Math.min(118,Math.max(32,e.scrollHeight))}px`}function ct(e){const t=O.get(e.id),s=Ee.get(e.id),n=[...t?.messages??[]];s&&Date.now()-s.atMs<45e3&&(n.some(g=>g.role==="user"&&g.content.trim()===s.text.trim())||n.push({role:"user",content:s.text}));const i=!!(t?.isGenerating||e.botState==="working"),c=!!(t?.hasPendingApproval||e.botState==="needs_auth"),r=String(t?.approvalDetail||"").trim(),p=n.reduce((u,g)=>u+(g.images?.length||0)*1e3+(g.videos?.length||0)*100+(g.audios?.length||0)*30+(g.cards?.length||0)*10+(g.options?.length||0)*3+(g.links?.length||0),0),m=`${e.id}|${i?1:0}|${c?1:0}|${r.slice(0,40)}|${n.length}|${p}|${n[n.length-1]?.content.slice(-80)||""}|${t?1:0}`;if(!t&&n.length===0)return{fp:m,isWorking:i,needsApproval:c,approvalDetail:r,html:`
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
          </div>`+n.map((u,g)=>{const L=(g>0?n[g-1].role:null)!==u.role,C=Array.isArray(u.images)&&u.images.length>0?`<div class="msg-imgs">${u.images.map(w=>De(w)).filter(Boolean).map(w=>`<img class="msg-img" src="${l(w)}" alt="" loading="lazy" />`).join("")}</div>`:"",E=Array.isArray(u.videos)&&u.videos.length>0?`<div class="msg-videos">${u.videos.map(w=>{const R=De(w.poster),K=w.url&&/^https?:\/\/[^\s"'<>]+$/i.test(w.url)?w.url:"";return K?`<div class="msg-video-card"><video class="msg-video" controls playsinline preload="metadata"${R?` poster="${l(R)}"`:""} src="${l(K)}"></video></div>`:`<div class="msg-video-card">${R?`<img class="msg-img" src="${l(R)}" alt="" loading="lazy" />`:""}<div class="msg-video-badge">🎬 视频已生成 · 可在电脑端查看或下载原片</div></div>`}).join("")}</div>`:"",k=Array.isArray(u.audios)&&u.audios.length>0?`<div class="msg-audios">${u.audios.map(w=>{const R=w.url&&(/^https?:\/\/[^\s"'<>]+$/i.test(w.url)||/^data:audio\/[a-z0-9.+-]+;base64,/i.test(w.url))?w.url:"",K=w.durationSec&&w.durationSec>0?`${w.durationSec}"`:"";return R?`<div class="msg-audio-card"><audio class="msg-audio" controls preload="metadata" src="${l(R)}"></audio></div>`:`<div class="msg-audio-card fallback"><span class="msg-audio-wave">${Ve}</span><span>语音消息${K?` · ${K}`:""} · 可在电脑端收听</span></div>`}).join("")}</div>`:"",y=Array.isArray(u.links)&&u.links.length>0?`<div class="msg-links">${u.links.filter(w=>w&&typeof w.url=="string"&&/^https?:\/\/[^\s"'<>]+$/i.test(w.url)).map(w=>`<a class="msg-link-chip" href="${l(w.url)}" target="_blank" rel="noopener noreferrer">🔗 ${l(w.label||w.url)}</a>`).join("")}</div>`:"",I=Array.isArray(u.cards)&&u.cards.length>0?`<div class="msg-cards">${u.cards.map(w=>{const R=w.kind==="space",K=l(w.badge||(R?"Space":"FILE")),ft=w.href&&/^https?:\/\/[^\s"'<>]+$/i.test(w.href)?w.href:"",Ye=w.subtitle?`<div class="msg-card-sub">${l(w.subtitle)}</div>`:"";return R?`<button type="button" class="msg-rich-card is-space" data-relay-open-space-href="${l(ft)}" data-relay-open-space-title="${l(w.title)}"><span class="msg-card-badge space">${K}</span><span class="msg-card-body"><span class="msg-card-title">${l(w.title)}</span>${Ye}</span><span class="msg-card-arrow">›</span></button>`:`<div class="msg-rich-card is-file"><span class="msg-card-badge file">${K}</span><span class="msg-card-body"><span class="msg-card-title">${l(w.title)}</span>${Ye}</span></div>`}).join("")}</div>`:"",x=u.role==="assistant"&&Array.isArray(u.options)&&u.options.length>0?`<div class="msg-options">${u.options.map(w=>`<button type="button" class="msg-option-pill" data-relay-option="${l(w)}">${l(w)}</button>`).join("")}</div>`:"",Y=u.content?ot(u.content):"",z=u.role==="user"?"user":"assistant",Ue=L?z==="assistant"?`<div class="msg-sender">
                    <span class="msg-mini-av">${e.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(ne(e.alias))}</span>
                    <span>${l(e.alias)}</span>
                  </div>`:'<div class="msg-sender user-side"><span>我</span></div>':"";return`
            <div class="msg-row ${z}">
              ${Ue}
              <div class="bubble">${Y}${C}${E}${k}${I}${y}${x}</div>
            </div>
          `}).join("");return{fp:m,isWorking:i,needsApproval:c,approvalDetail:r,html:a+(i?`<div class="msg-row assistant">
        <div class="bubble" style="display:inline-flex;align-items:center;gap:9px;color:var(--text-muted)">
          <span class="typing-dots"><i></i><i></i><i></i></span>
          <span style="font-size:13.5px">Muse 正在思考回复…</span>
          <button class="btn-stop-gen" id="btn-stop-generation" type="button">■ 停止</button>
        </div>
      </div>`:"")}}function dt(e){const t=e?.messages??[],s=t[t.length-1],n=`${e?.id||""}|${t.length}|${s?.status||""}|${s?.content.slice(-80)||""}`;if(t.length===0)return{fp:n,html:'<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>'};const i=t.map(c=>{const r=c.role==="user",p=c.status==="streaming"||c.status==="pending"?'<span class="badge working"><span class="pulse-dot"></span>回复中</span>':c.status==="error"||c.status==="needs_auth"?`<span class="badge err">${c.status==="needs_auth"?"待授权":"失败"}</span>`:"";return`
        <div class="msg-row ${r?"user":"assistant"}">
          ${r?"":`<div class="msg-sender">${l(c.senderName)} ${p}</div>`}
          <div class="bubble">${ot(c.content||c.error||(c.status==="pending"?"等待响应…":""))}</div>
        </div>
      `}).join("");return{fp:n,html:i}}function P(){const e=h?T.hostOnline?`${h.config.mode==="relay"?"E2EE":"LAN"}${T.latencyMs!=null?` · ${T.latencyMs}ms`:""}`:T.error?"重连中":"连接中":"手机互联";return`
    <div class="brand-bar">
      <div class="brand-bar-left">
        <img class="brand-mini-ico" src="./icon-192.png" alt="" />
        <span class="brand-title">Muse Switcher</span>
      </div>
      <div class="brand-bar-right">
        ${h?`<button class="brand-status-pill ${b==="relay_settings"?"active":""}" id="btn-open-relay-settings" title="Relay 手机互联连接设置" aria-label="Relay 连接设置">
                <span class="conn-dot ${le()}"></span>
                <span id="brand-status-text">${l(e)}</span>
              </button>`:`<span class="brand-status-pill">
                <span class="conn-dot ${le()}"></span>
                <span>${l(e)}</span>
              </span>`}
        <a class="brand-gh-link" href="${rt}" target="_blank" rel="noopener noreferrer" title="Muse Switcher GitHub" aria-label="GitHub 开源仓库">
          ${xt}
        </a>
      </div>
    </div>
  `}function F(){if(!h)return"";const e=S?.groups.length??0,t=b==="account_chat",s=b==="spaces",n=b==="groups"||b==="group_chat",i=b==="account_settings";return`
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
  `}function Mt(){if(!A)return"";const e=o?S?.accounts.find(i=>i.id===o):null,t=o?ke.get(o):null,s=t?.threads??[],n=t?.newSideChatLabel?`+ ${t.newSideChatLabel.replace(/^\+\s*/,"")}`:"+ 新对话";return`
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
        ${qe&&s.length===0?'<div class="empty-state" style="padding:24px 12px">正在从电脑端同步旁聊列表…</div>':s.length===0?`<div class="empty-state" style="padding:20px 12px">
                  <div>当前账号暂无旁聊，点右上角可新建或刷新</div>
                </div>`:s.map((i,c)=>`
                  <button class="thread-item ${i.active?"active":""}" data-select-thread-idx="${c}" data-thread-href="${l(i.href||"")}" data-thread-label="${l(i.title)}">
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
  `}function Tt(){return`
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
  `}function V(){if(!M)return"";const e=Ge();return`
    <div class="switcher-backdrop" id="switcher-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="切换 Muse 账号">
      <div class="sheet-grabber-wrap" id="btn-close-sheet">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span class="conn-dot ${le()}"></span>
          <span>切换 Muse 账号 (${e.length})</span>
        </div>
        <button class="icon-btn" id="btn-sw-refresh" style="width:30px;height:30px" title="同步状态与额度" aria-label="同步状态">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
      ${e.length>0?`<div class="avatar-rail">
              ${e.map(t=>`
                    <button class="avatar-rail-btn ${b==="account_chat"&&o===t.id?"active":""}" data-switch-account="${l(t.id)}">
                      <div class="sw-av-wrap">
                        <div class="avatar lg">${t.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(ne(t.alias))}</div>
                        <span class="sw-status-dot ${be(t)}"></span>
                      </div>
                      <span class="avatar-rail-name">${l(t.alias)}</span>
                    </button>
                  `).join("")}
            </div>`:""}
      <div class="switcher-list">
        ${e.length===0?'<div class="empty-state" style="padding:20px 10px">暂无账号，请先在电脑端添加</div>':e.map(t=>{const s=b==="account_chat"&&o===t.id,n=_e(t),i=t.botState==="needs_auth"?'<span class="badge warn">待授权</span>':t.botState==="working"?'<span class="badge working"><span class="pulse-dot"></span>工作中</span>':"";return`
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
        <button class="sw-foot-btn ${b==="account_settings"?"active":""}" id="btn-sw-acc-settings">⚙️ 账号设置</button>
        <button class="sw-foot-btn ${b==="relay_settings"?"active":""}" id="btn-sw-relay-conn">🔗 Relay 连接</button>
      </div>
    </div>
  `}function ut(){const e=Ge(),t=e.find(i=>i.id===o)||e[0]||null,s=e.some(i=>i.botState==="needs_auth"),n=e.length;return`
    <button class="composer-av-btn" data-open-switcher="1" aria-expanded="${M?"true":"false"}" aria-label="切换 Muse 账号">
      <div class="composer-av-circle">
        ${t?.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(ne(t?.alias||"M"))}
      </div>
      ${s?'<span class="composer-av-badge warn">!</span>':n>1?`<span class="composer-av-badge">${n}</span>`:""}
    </button>
  `}function Ct(e){const t=e?S?.accounts.find(m=>m.id===e):null;if(!t)return`
      <header class="app-header">
        ${P()}
        <div class="header-main-row">
          <div class="header-left">
            <span class="conn-dot ${le()}"></span>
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
      ${V()}
    `;const s=ct(t);j=s.fp;const n=S?.quickPrompts??[],i=_e(t),r=!!ke.get(t.id)?.threads?.some(m=>m.unread),p=s.isWorking?"Muse 正在回复…":T.error?T.error:i.label;return`
    <header class="app-header">
      ${P()}
      <div class="header-main-row">
        <button class="icon-btn hamburger-btn" id="btn-open-threads" title="旁聊与会话列表" aria-label="旁聊列表">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="16" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          ${r?'<span class="unread-dot"></span>':""}
        </button>
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(ne(t.alias))}</div>
            <span class="sw-status-dot ${be(t)}"></span>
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
      ${lt(s.needsApproval,s.approvalDetail)}
    </div>
    <div class="chat-messages" id="chat-messages-scroll">${s.html}</div>
    ${te&&n.length?`<div class="quick-chips">
            ${n.map(m=>`<button class="chip" data-quick-prompt="${l(m.content)}">${l(m.label)}</button>`).join("")}
          </div>`:""}
    ${D.length>0?`<div class="pending-photos-bar">
            ${D.map((m,a)=>`<div class="pending-photo-item">
                  <img src="${l(m.dataUrl)}" alt="" />
                  <button type="button" class="pending-photo-del" data-remove-photo="${a}" aria-label="移除图片">✕</button>
                </div>`).join("")}
          </div>`:""}
    <div class="composer-bar">
      ${ut()}
      <div class="composer-pill">
        <input type="file" id="chat-photo-input" accept="image/*" multiple hidden />
        <button class="composer-inline-btn voice-wave-btn ${we==="chat-input"?"listening":""}" id="btn-voice-chat" type="button" title="语音转文字输入" aria-label="语音输入">
          ${Ve}
        </button>
        <button class="composer-inline-btn" id="btn-pick-photo" type="button" title="发送图片" aria-label="发送图片">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
        </button>
        ${n.length?`<button class="composer-inline-btn ${te?"active":""}" id="btn-toggle-prompts" title="快捷指令" aria-label="快捷指令">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>
              </button>`:""}
        <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${l(t.alias)} 发消息…"></textarea>
        <button id="btn-send-chat" class="send-btn" ${X?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${Q?`<div class="img-lightbox" id="img-lightbox">
            <button type="button" class="img-lightbox-close" id="btn-close-lightbox" aria-label="关闭预览">✕</button>
            <img src="${l(Q)}" alt="" />
          </div>`:""}
    ${F()}
    ${Mt()}
    ${V()}
  `}function At(e){Be=St();const s=`<script>
(function(){
var __nonce = ${JSON.stringify(Be)};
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
</style>`;if(e.spaceIsFullDoc&&e.spaceHtml){let E=Xe(e.spaceHtml,!0);const k='<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />';return/<head[^>]*>/i.test(E)?E=E.replace(/<head([^>]*)>/i,`<head$1>${k}${n}`):E=`${k}${n}${E}`,/<\/body>/i.test(E)?E=E.replace(/<\/body>/i,`${s}</body>`):E+=s,E}const i=(e.spaceCss||"").replace(/<\/style/gi,"<\\/style"),c=Xe(e.spaceHtml||"",!1),r=(e.spaceLinks??[]).filter(E=>/^https?:\/\//i.test(E)).slice(0,16).map(E=>`<link rel="stylesheet" href="${l(E)}" />`).join(`
`),p=/^https?:\/\//i.test(e.spaceBaseUrl||"")?e.spaceBaseUrl:/^https?:\/\//i.test(e.url||"")?e.url:"https://muse.ai/",m=e.spaceHtmlClass?` class="${l(e.spaceHtmlClass)}"`:"",a=e.spaceHtmlTheme?` data-theme="${l(e.spaceHtmlTheme)}"`:"",d=e.spaceHtmlStyle?` style="${l(e.spaceHtmlStyle)}"`:"",u=Je(e.spaceBg),g=Je(e.spaceColor),L=!u||u==="rgba(0, 0, 0, 0)"||u==="transparent"?"":`background:${u};`,C=g?`color:${g};`:"";return`<!doctype html>
<html${m}${a}${d}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />
<base href="${l(p)}" target="_blank" />
${r}
<style>${i}</style>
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
</html>`}function _t(){const e=o?S?.accounts.find(r=>r.id===o):null;if(oe!==!1&&o){const r=$e.get(o),p=Me(r?.snapshotDataUrl),m=!!p;return`
      <header class="app-header">
        ${P()}
        <div class="header-main-row">
          <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
            <div class="sw-av-wrap">
              <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(ne(e?.alias||"M"))}</div>
              ${e?`<span class="sw-status-dot ${be(e)}"></span>`:""}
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
        ${m?`<div id="mobile-mirror-stage" style="position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none">
                <img id="mobile-mirror-img" src="${l(p)}" alt="Muse 空间" draggable="false" style="max-width:100%;max-height:100%;width:auto;height:auto;display:block;pointer-events:none;background:#fff" />
              </div>`:`<div class="empty-state" style="padding:36px 20px">
                <div style="font-size:14px;font-weight:600;margin-bottom:6px">正在加载 ${l(e?.alias||"Muse")} 手机空间…</div>
                <div style="font-size:12px;color:var(--text-muted)">首次打开会同步该账号的 Muse 手机网页，约需 2–3 秒</div>
              </div>`}
        <div id="mobile-mirror-busy" class="space-mirror-progress" style="display:${he?"block":"none"}">
          <div class="space-mirror-progress-bar"></div>
        </div>
      </div>
      ${F()}
      ${V()}
    `}if(B&&B.accountId===o){const r=B,p=r.tabs??[],m=r.items??[],a=r.actions??[],d=r.messages??[],u=(r.spaceHtml||"").trim(),g=/<(?:img|svg|table|canvas|h1|h2|h3|article|section|button)/i.test(u),$=typeof r.visibleTextLen=="number"?r.visibleTextLen:u.replace(/<[^>]+>/g,"").trim().length,L=u.length>=40&&($>=10||g||!!r.spaceIsFullDoc),C=Me(r.snapshotDataUrl),E=!!C,k=r.diag?`来源: ${r.diag.source||"main"} · 子帧: ${r.diag.childFrames??0}/${r.diag.iframeCount??0}`:"";return`
      <header class="app-header">
        ${P()}
        <div class="header-main-row">
          <div class="header-left">
            <button class="icon-btn" id="btn-back-spaces-list" aria-label="返回空间列表">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <div style="min-width:0">
              <div class="header-title">${l(r.title)}</div>
              <div class="header-sub">${l(e?.alias||"Muse")} · 空间</div>
            </div>
          </div>
          <div class="header-actions">
            ${r.hasComposer||d.length>0?'<button class="btn sm primary" id="btn-space-open-chat">💬 对话</button>':""}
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
                  <img class="space-mirror-img" id="space-mirror-img" src="${l(C)}" alt="${l(r.title)}" draggable="false" />
                </div>
                ${G||H?'<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>':""}
              </div>`:`<main class="main-scroll">
                ${p.length>0?`<div class="sub-tabs">
                        ${p.map(y=>`<button class="sub-tab ${y.active?"active":""}" data-open-space-href="${l(y.href||"")}" data-open-space-label="${l(y.label)}">${l(y.label)}</button>`).join("")}
                      </div>`:""}
                ${a.length>0?`<div class="action-pills">
                        ${a.slice(0,6).map(y=>`<button class="chip" data-space-action="${l(y.label)}">${l(y.label)}</button>`).join("")}
                      </div>`:""}
                ${m.length>0?`<div class="spaces-list" style="margin-bottom:12px">
                        ${m.map(y=>`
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
                  <h2>${l(r.title)}</h2>
                  <p style="margin-bottom:10px">空间内容正在电脑端加载，点击下方重新同步，或先在电脑端打开该空间。</p>
                  ${k?`<p style="font-size:11px;color:var(--text-muted);margin-bottom:10px">${l(k)}</p>`:""}
                  <div style="display:flex;gap:8px">
                    <button class="btn primary sm" id="btn-refresh-space-empty" style="flex:1">↻ 重新同步</button>
                    <button class="btn sm" id="btn-spaces-focus-desktop" style="flex:1">🖥️ 电脑端显示</button>
                  </div>
                </div>
              </main>`}
      ${F()}
      ${V()}
    `}const t=o?Ae.get(o):null,s=o?ke.get(o)?.spaces??[]:[],n=t?.items&&t.items.length>0?t.items.filter(r=>!r.isToggle&&r.title&&r.title.length>=2).slice(0,24).map((r,p)=>({id:r.href||`sp_item_${p}`,title:r.title,preview:r.subtitle||"",href:r.href||""})):[],i=(t?.spaces&&t.spaces.length>0?t.spaces:s.length>0?s:n)??[],c=t?.newSpaceLabel||"";return`
    <header class="app-header">
      ${P()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(ne(e?.alias||"M"))}</div>
            ${e?`<span class="sw-status-dot ${be(e)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">空间 · ${l(e?.alias||"Muse")}</span>
              <svg class="header-chevron ${M?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub">${i.length>0?`共 ${i.length} 个空间 · 点击同步网页`:"同步当前账号的 Muse 空间"}</div>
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
      ${H&&i.length===0?`<div class="skeleton-wrap">
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
            </div>`:i.length>0?`<div class="spaces-list">
                ${i.map(r=>`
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
    ${V()}
  `}function Ut(){const e=S?.groups??[];return`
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
    ${V()}
  `}function jt(e){const t=fe.get(e)||S?.groups.find(i=>i.id===e),s=dt(t);ve=s.fp;const n=t?.members??[];return`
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
      ${n.map(i=>`<button class="chip" data-mention="@${l(i.name)} ">@${l(i.name)}</button>`).join("")}
    </div>
    <div class="composer-bar">
      ${ut()}
      <div class="composer-pill">
        <button class="composer-inline-btn voice-wave-btn ${we==="group-input"?"listening":""}" id="btn-voice-group" type="button" title="语音转文字输入" aria-label="语音输入">
          ${Ve}
        </button>
        <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
        <button id="btn-send-group" class="send-btn" ${X?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${F()}
    ${V()}
  `}function Ht(){const e=o?S?.accounts.find(p=>p.id===o):null,t=e?.quotaDetail,s=e?_e(e):null,n=We.get(`${o||""}:settings`),i=n?.tabs??[],c=n?.items??[],r=n?.actions??[];return`
    <header class="app-header">
      ${P()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(ne(e?.alias||"M"))}</div>
            ${e?`<span class="sw-status-dot ${be(e)}"></span>`:""}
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
        ${i.length>0?`<div class="sub-tabs">
                ${i.map(p=>`<button class="sub-tab ${p.active?"active":""}" data-open-settings-href="${l(p.href||"")}" data-open-settings-label="${l(p.label)}">${l(p.label)}</button>`).join("")}
              </div>`:""}
        ${r.length>0?`<div class="action-pills">
                ${r.slice(0,6).map(p=>`<button class="chip" data-open-settings-label="${l(p.label)}">${l(p.label)}</button>`).join("")}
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
    ${V()}
  `}function Ot(){const e=h?.config;return`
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
        <p style="margin-bottom:0">• <strong>iPhone Safari</strong>：点底部「分享」→「添加到主屏幕」，即可全屏秒开并记住配对。<br/>• <strong>开源项目</strong>：<a href="${rt}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600">github.com/lucaisgrowing/muse-switcher</a></p>
      </div>
    </main>
    ${F()}
    ${V()}
  `}function Fe(e){if(b!=="account_chat"||o!==e)return!1;const t=S?.accounts.find(p=>p.id===e),s=document.getElementById("chat-messages-scroll");if(!t||!s)return!1;const n=ct(t);if(n.fp===j)return!0;const i=s.scrollHeight-s.scrollTop-s.clientHeight<120;j=n.fp,s.innerHTML=n.html,gt(),i&&(s.scrollTop=s.scrollHeight);const c=document.getElementById("chat-header-sub");if(c){const p=_e(t);c.textContent=n.isWorking?"Muse 正在回复…":`${p.label}${T.latencyMs!=null?` · ${T.latencyMs}ms`:""}`}const r=document.getElementById("approval-banner-slot");return r&&(r.innerHTML=lt(n.needsApproval,n.approvalDetail),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Ce("allow")),document.getElementById("btn-deny-pending")?.addEventListener("click",()=>void Ce("deny"))),document.getElementById("btn-stop-generation")?.addEventListener("click",()=>void mt()),document.getElementById("btn-voice-chat")?.addEventListener("click",p=>{Te("chat-input",p.currentTarget)}),document.getElementById("btn-voice-group")?.addEventListener("click",p=>{Te("group-input",p.currentTarget)}),ht(s),pt(s),!0}function Rt(e){if(b!=="group_chat"||_!==e)return!1;const t=document.getElementById("chat-messages-scroll");if(!t)return!1;const s=fe.get(e)||S?.groups.find(c=>c.id===e),n=dt(s);if(n.fp===ve)return!0;const i=t.scrollHeight-t.scrollTop-t.clientHeight<120;return ve=n.fp,t.innerHTML=n.html,i&&(t.scrollTop=t.scrollHeight),!0}let Ze="";function f(e=!1){const t=document.getElementById("app");if(!t)return;const n=document.activeElement?.id||"",i=["chat-input","group-input","pair-url-input"],c=new Map;for(const m of i){const a=document.getElementById(m);a&&a.value&&c.set(m,a.value)}let r="";if(h?b==="group_chat"&&_?r=jt(_):b==="groups"?r=Ut():b==="spaces"?(se(),r=_t()):b==="account_settings"?(se(),r=Ht()):b==="relay_settings"?r=Ot():(se(),r=Ct(o)):r=Tt(),r===Ze){if(e){const m=document.getElementById("chat-messages-scroll");m&&(m.scrollTop=m.scrollHeight)}return}Ze=r,t.innerHTML=r;for(const[m,a]of c){const d=document.getElementById(m);d&&(d.value=a,d instanceof HTMLTextAreaElement&&J(d),m===n&&d.focus())}const p=document.getElementById("chat-messages-scroll");p&&e&&(p.scrollTop=p.scrollHeight),Nt()}async function W(e=!0){if(h)try{const t=o,s=await h.rpc("relay.snapshot"),n=JSON.stringify({a:s.accounts.map(c=>[c.id,c.alias,c.authState,c.botState,c.quotaPercent,c.quotaText]),g:s.groups.map(c=>[c.id,c.messageCount])});S=s,se();const i=!t&&!!o;i||!M&&n!==ee&&b!=="account_chat"?(ee=n,f(i)):n!==ee&&(ee=n,o&&!Fe(o)&&!M&&f(!1)),b==="account_chat"&&o&&(!O.has(o)||o!==t)&&U(o,!0)}catch(t){e||v(t instanceof Error?t.message:"刷新失败")}}async function U(e,t=!0){if(h)try{const s=O.has(e),n=await h.rpc("relay.getChat",{accountId:e});if(O.set(e,n),b==="account_chat"&&o===e){if(!Fe(e))f(!s);else if(!s){const i=document.getElementById("chat-messages-scroll");i&&(i.scrollTop=i.scrollHeight)}}}catch(s){t||v(s instanceof Error?s.message:"读取对话失败")}}async function xe(e,t=!0){if(h)try{const s=fe.has(e),n=await h.rpc("relay.getGroup",{groupId:e});fe.set(e,n),b==="group_chat"&&_===e&&(Rt(e)||f(!s))}catch(s){t||v(s instanceof Error?s.message:"读取群聊失败")}}function qt(){He&&window.clearInterval(He);let e=0;He=window.setInterval(()=>{!h||document.hidden||(e+=1,b==="account_chat"&&o?(U(o,!0),e%4===0&&W(!0)):b==="spaces"&&o&&oe!==!1&&!he&&!ue?e%2===0&&N(o,"refresh",void 0,!0):b==="group_chat"&&_?xe(_,!0):W(!0))},2400)}async function Ne(e){nt(),h?.destroy(),h=new Et(e,t=>{T=t;const s=document.getElementById("brand-status-text"),n=document.getElementById("btn-open-relay-settings");if(s&&n){const i=t.hostOnline?`${e.mode==="relay"?"E2EE":"LAN"}${t.latencyMs!=null?` · ${t.latencyMs}ms`:""}`:t.error?"重连中":"连接中";s.textContent=i;const c=n.querySelector(".conn-dot");c&&(c.className=`conn-dot ${le()}`)}else{const i=document.querySelector(".conn-dot");i&&(i.className=`conn-dot ${le()}`)}}),f(!1),await h.connect(),e.mode==="relay"?window.setTimeout(()=>void W(!0),450):await W(!1),qt()}function Oe(e){if(o=e,Lt(e),M=!1,A=!1,te=!1,D=[],Q=null,Le(),b==="spaces"){f(!1),oe!==!1?N(e,"openSpaces"):ye(e,!1);return}if(b==="account_settings"){f(!1),ge(e,"settings",!1,{targetBucket:"settings"});return}b="account_chat",j="",f(!0),U(e,!1)}async function N(e,t,s,n=!1){if(!h||n&&(he||ue))return;ce&&(window.clearTimeout(ce),ce=null);const i=++ae,c=r=>{he=r;const p=document.getElementById("mobile-mirror-busy");p&&(p.style.display=r?"block":"none")};ue=!0,n||c(!0);try{const r=$e.get(e),p=t==="openSpaces"||t==="reload"?18e3:11e3,m=await h.rpc("relay.mobileMirror",{accountId:e,action:t,rx:s?.rx,ry:s?.ry,deltaY:s?.deltaY,lastHash:t==="refresh"?r?.frameHash:void 0},p);if(oe=!0,n&&i<ae)return;if(m.unchanged&&r){$e.set(e,{...r,title:m.title||r.title,url:m.url||r.url});return}const a=!!r?.snapshotDataUrl,d=m.snapshotDataUrl?m:{...m,snapshotDataUrl:r?.snapshotDataUrl,frameHash:m.frameHash||r?.frameHash};if($e.set(e,d),!n&&i===ae&&c(!1),b==="spaces"&&o===e){const u=document.getElementById("mobile-mirror-img"),g=Me(d.snapshotDataUrl);u&&a&&g?(u.style.transition="",u.style.transform="",u.src=g):f(!1)}(t==="tap"||t==="openSpaces"||t==="back")&&(ce=window.setTimeout(()=>{ce=null,b==="spaces"&&o===e&&!he&&!ue&&N(e,"refresh",void 0,!0)},950))}catch(r){const p=r instanceof Error?r.message:String(r);/未知 Relay 指令|unknown/i.test(p)?(oe=!1,b==="spaces"&&o===e&&(i===ae&&c(!1),f(!1),ye(e,!1))):!n&&i===ae&&v(p||"空间同步超时，请重试")}finally{i===ae&&(ue=!1,n||c(!1))}}async function et(e,t=!0){if(h){qe=!0,A&&f(!1);try{const s=await h.rpc("relay.listThreads",{accountId:e},18e3);ke.set(e,s),Array.isArray(s.spaces)&&s.spaces.length>0&&Ae.set(e,{accountId:e,title:"空间",url:s.url,spaces:s.spaces,navTabs:s.navTabs,newSpaceLabel:s.newSpaceLabel})}catch(s){t||v(s instanceof Error?s.message:"同步旁聊列表失败")}finally{qe=!1,(A||b==="account_chat")&&f(!1)}}}async function ye(e,t=!0){if(h){H=!0,b==="spaces"&&f(!1);try{const s=await h.rpc("relay.listSpaces",{accountId:e},2e4);Ae.set(e,s)}catch(s){t||v(s instanceof Error?s.message:"同步空间列表失败")}finally{H=!1,b==="spaces"&&f(!1)}}}async function ie(e,t){if(!h||!o)return;const s=o,n=++pe;re+=1,G=!1,H=!0,me="native",v(t?`正在打开「${t}」…`:"正在同步当前空间…",1600),B&&f(!1);try{const i=await h.rpc("relay.openSpace",{accountId:s,href:e||void 0,label:t||void 0,wantSnapshot:!1},3e4);if(n!==pe||o!==s||b!=="spaces")return;B=i,i.messages&&i.messages.length>0&&O.set(s,{accountId:s,title:i.title,url:i.url,isGenerating:!!i.isGenerating,hasPendingApproval:!1,messages:i.messages})}catch(i){n===pe&&v(i instanceof Error?i.message:"打开空间失败")}finally{n===pe&&(H=!1,f(!1))}}async function Z(e,t){if(!h||!o||!B||G)return;const s=o,n=++re,i=B.title,c=B.cropRect||void 0;G=!0,f(!1);try{const r=await h.rpc("relay.interactSpace",{accountId:s,action:e,title:i,cropRect:c,rx:t?.rx,ry:t?.ry,deltaY:t?.deltaY,actId:t?.actId,label:t?.label,wantSnapshot:t?.wantSnapshot??(me==="snapshot"||e==="snapshot")},26e3);if(n!==re||o!==s||b!=="spaces")return;B=r,r.messages&&r.messages.length>0&&O.set(s,{accountId:s,title:r.title,url:r.url,isGenerating:!!r.isGenerating,hasPendingApproval:!1,messages:r.messages})}catch(r){n===re&&v(r instanceof Error?r.message:"同步网页操作失败")}finally{n===re&&(G=!1,f(!1))}}async function Re(e,t){if(!h||!o)return;const s=o;A=!1,b="account_chat",v(`正在切换到「${t||"会话"}」…`,1400),f(!1);try{const n=await h.rpc("relay.selectThread",{accountId:s,href:e||void 0,label:t||void 0},22e3);O.set(s,n),j="",o===s&&b==="account_chat"&&f(!0)}catch(n){v(n instanceof Error?n.message:"切换旁聊失败")}}async function ge(e,t,s=!0,n){if(h){H=!0,(b==="spaces"||b==="account_settings")&&f(!1);try{const i=await h.rpc("relay.navigateSection",{accountId:e,section:t,url:n?.url,clickLabel:n?.clickLabel},22e3),c=n?.targetBucket??(t==="settings"||b==="account_settings"?"settings":"spaces");We.set(`${e}:${c}`,i)}catch(i){s||v(i instanceof Error?i.message:"读取页面失败")}finally{H=!1,f(!1)}}}function q(e){if(M=!1,A=!1,te=!1,Q=null,e==="groups"){b="groups",_=null,f(!1),W(!0);return}if(e==="spaces"){se(),Le(),b="spaces",f(!1),o&&(oe!==!1?N(o,"openSpaces"):ye(o,!1));return}if(e==="account_settings"){se(),b="account_settings",f(!1),o&&ge(o,"settings",!1,{targetBucket:"settings"});return}if(e==="relay_settings"){b="relay_settings",f(!1);return}if(se(),b="account_chat",j="",f(!0),o){const t=o;h?.rpc("relay.navigateSection",{accountId:t,section:"chat"}).catch(()=>{}),U(t,!0)}}const Ve='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><circle cx="8.2" cy="12" r="0.9" fill="currentColor" stroke="none"/><path d="M11 9.6a3.4 3.4 0 0 1 0 4.8"/><path d="M13.8 7.6a6.2 6.2 0 0 1 0 8.8"/></svg>';let Se=null,we=null;function de(){if(Se){try{Se.stop()}catch{}Se=null}we=null,document.querySelectorAll(".voice-wave-btn.listening").forEach(e=>e.classList.remove("listening"))}function Te(e,t){if(we===e){de();return}de();const s=window.SpeechRecognition||window.webkitSpeechRecognition;if(!s){v("当前浏览器暂不支持网页语音识别，可直接点键盘上的语音键输入",2600);return}const n=document.getElementById(e);if(!n)return;const i=n.value;try{const c=new s;c.lang=navigator.language||"zh-CN",c.interimResults=!0,c.continuous=!1,Se=c,we=e,t.classList.add("listening"),v("正在聆听，请说话…",1800),c.onresult=r=>{let p="";for(let a=0;a<r.results.length;a++)p+=r.results[a][0]?.transcript||"";const m=document.getElementById(e);m&&p&&(m.value=i?`${i}${i.endsWith(" ")?"":" "}${p}`:p,m.style.height="auto",m.style.height=`${Math.min(m.scrollHeight,118)}px`)},c.onerror=r=>{de(),r?.error&&r.error!=="aborted"&&r.error!=="no-speech"&&v("语音识别未授权或失败，请检查麦克风权限",2400)},c.onend=()=>{de()},c.start()}catch{de(),v("无法启动语音输入，请检查浏览器麦克风权限",2400)}}function pt(e){e.querySelectorAll("[data-relay-option]").forEach(t=>{t.dataset.optBound!=="1"&&(t.dataset.optBound="1",t.addEventListener("click",()=>{const s=(t.dataset.relayOption||"").trim();if(!s||!o||!h)return;t.disabled=!0,t.classList.add("picked");const n=o;(async()=>{try{await h.rpc("relay.clickOption",{accountId:n,label:s}),v(`已选择：${s}`),window.setTimeout(()=>o===n&&void U(n,!0),850)}catch(i){t.disabled=!1,t.classList.remove("picked"),v(i instanceof Error?i.message:"选项点击失败",2400)}})()}))}),e.querySelectorAll("[data-relay-open-space-title]").forEach(t=>{t.dataset.spBound!=="1"&&(t.dataset.spBound="1",t.addEventListener("click",()=>{const s=(t.dataset.relayOpenSpaceHref||"").trim(),n=(t.dataset.relayOpenSpaceTitle||"Space").trim();o&&(b="spaces",f(),ie(s,n))}))})}function ht(e){e.querySelectorAll(".msg-img").forEach(t=>{t.addEventListener("click",()=>{const s=De(t.getAttribute("src"));s&&(Q=s,f(!1))})})}async function Ce(e="allow"){if(!(!o||!h))try{const t=await h.rpc("relay.approvePending",{accountId:o,decision:e});v(e==="deny"?t?.denied?"已拒绝本次授权":"已发送拒绝指令":t?.approved?"已允许本次授权":"已发送允许指令"),window.setTimeout(()=>o&&void U(o,!0),900)}catch(t){v(t instanceof Error?t.message:"授权操作失败")}}async function mt(){if(!o||!h)return;const e=o;try{await h.rpc("relay.stopGeneration",{accountId:e}),v("已发送停止指令"),window.setTimeout(()=>o===e&&void U(e,!0),600)}catch(t){v(t instanceof Error?t.message:"停止失败")}}async function Dt(){if(!o||!h)return;const e=o,t=document.getElementById("btn-load-earlier");t&&(t.disabled=!0,t.textContent="正在加载更早历史…");try{const s=await h.rpc("relay.loadEarlierChat",{accountId:e},2e4);O.set(e,s),b==="account_chat"&&o===e&&(j="",Fe(e))}catch(s){v(s instanceof Error?s.message:"加载更早历史失败"),t&&(t.disabled=!1,t.textContent="↑ 加载更早历史")}}function gt(){document.getElementById("btn-load-earlier")?.addEventListener("click",()=>void Dt()),document.getElementById("btn-sync-history-empty")?.addEventListener("click",()=>{o&&(v("正在同步当前账号历史记录…",1600),j="",U(o,!1))})}function Nt(){gt(),document.getElementById("btn-pair-submit")?.addEventListener("click",()=>{const a=document.getElementById("pair-url-input")?.value||"",d=st(a,window.location.origin);if(!d){/^wss?:\/\//i.test(a.trim())||a.includes(".workers.dev")?v("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴",4e3):v("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接",3200);return}at(d),Ne(d),v("配对成功，正在连接电脑端…")}),document.querySelectorAll("[data-open-switcher]").forEach(a=>{a.addEventListener("click",()=>{A=!1,M=!M,f(!1)})}),document.getElementById("btn-open-threads")?.addEventListener("click",()=>{M=!1,A=!A,f(!1),A&&o&&et(o,!1)}),document.getElementById("threads-backdrop")?.addEventListener("click",()=>{A=!1,f(!1)}),document.getElementById("btn-close-threads")?.addEventListener("click",()=>{A=!1,f(!1)}),document.getElementById("btn-drawer-refresh-threads")?.addEventListener("click",()=>{o&&et(o,!1)}),document.getElementById("btn-open-relay-settings")?.addEventListener("click",()=>{q("relay_settings")}),document.getElementById("btn-back-from-relay")?.addEventListener("click",()=>{q("account_chat")}),document.getElementById("btn-drawer-new-chat")?.addEventListener("click",async a=>{if(!o||!h)return;const d=a.currentTarget?.dataset.newSideLabel||"";A=!1;try{d?(await Re("",d),v("已发起新旁聊")):(await h.rpc("relay.newChat",{accountId:o}),O.delete(o),Ee.delete(o),j="",v("已开启新对话"),f(!0),window.setTimeout(()=>o&&void U(o,!0),1200))}catch(u){v(u instanceof Error?u.message:"开启新对话失败")}}),document.querySelectorAll("[data-select-thread-idx]").forEach(a=>{a.addEventListener("click",()=>{Re(a.dataset.threadHref||"",a.dataset.threadLabel||"")})}),document.querySelectorAll("[data-open-muse-nav-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!o)return;const d=a.dataset.openMuseNavHref||"",u=a.dataset.openMuseNavLabel||"";A=!1,/spaces|空间/i.test(d+" "+u)?q("spaces"):/settings|设置/i.test(d+" "+u)?q("account_settings"):(b="spaces",f(!1),await ge(o,"openItem",!1,{url:d,clickLabel:u,targetBucket:"spaces"}))})}),document.getElementById("btn-drawer-go-main")?.addEventListener("click",()=>{Re("https://muse.ai/","主对话")}),document.getElementById("btn-drawer-go-spaces")?.addEventListener("click",()=>q("spaces")),document.getElementById("btn-drawer-go-acc-settings")?.addEventListener("click",()=>q("account_settings")),document.querySelectorAll("[data-nav-tab]").forEach(a=>{a.addEventListener("click",()=>{const d=a.dataset.navTab;d&&q(d)})}),document.getElementById("btn-refresh-spaces")?.addEventListener("click",()=>{o&&ye(o,!1)}),document.getElementById("btn-spaces-reload")?.addEventListener("click",()=>{o&&ye(o,!1)}),document.getElementById("btn-spaces-live-current")?.addEventListener("click",()=>{ie("","")}),document.getElementById("btn-new-space")?.addEventListener("click",a=>{const d=a.currentTarget?.dataset.newSpaceLabel||"新建空间";ie("",d)}),document.getElementById("btn-back-spaces-list")?.addEventListener("click",()=>{Le(),f(!1)}),document.getElementById("btn-refresh-space-detail")?.addEventListener("click",()=>{B&&Z("refresh")}),document.getElementById("btn-refresh-space-empty")?.addEventListener("click",()=>{B&&ie(B.url||"",B.title||"")}),document.getElementById("btn-toggle-space-view")?.addEventListener("click",()=>{B&&(me==="snapshot"?(me="native",f(!1)):(me="snapshot",B.snapshotDataUrl?f(!1):Z("snapshot",{wantSnapshot:!0})))}),document.getElementById("btn-mirror-back")?.addEventListener("click",()=>{o&&N(o,"back")}),document.getElementById("btn-mirror-refresh")?.addEventListener("click",()=>{o&&N(o,"reload")});const e=document.getElementById("mobile-mirror-stage");if(e){let a=0,d=0,u=!1,g=0;const $=(k,y)=>{const x=(document.getElementById("mobile-mirror-img")||e).getBoundingClientRect();return x.width<20||x.height<20?null:{rx:Math.max(0,Math.min(1,(k-x.left)/x.width)),ry:Math.max(0,Math.min(1,(y-x.top)/x.height)),rect:x}},L=(k,y)=>{const I=e.getBoundingClientRect(),x=document.createElement("span");x.className="space-tap-dot",x.style.left=`${k-I.left}px`,x.style.top=`${y-I.top}px`,e.appendChild(x),window.setTimeout(()=>x.remove(),420)};e.addEventListener("touchstart",k=>{if(k.touches.length!==1)return;u=!0,a=k.touches[0].clientX,d=k.touches[0].clientY;const y=document.getElementById("mobile-mirror-img");y&&(y.style.transition="none")},{passive:!0}),e.addEventListener("touchmove",k=>{if(!u||k.touches.length!==1)return;k.preventDefault();const y=k.touches[0].clientY-d,I=k.touches[0].clientX-a;if(Math.abs(y)>8&&Math.abs(y)>=Math.abs(I)){const x=document.getElementById("mobile-mirror-img");if(x){const Y=Math.max(-68,Math.min(68,Math.round(y*.35)));x.style.transform=`translateY(${Y}px)`}}},{passive:!1}),e.addEventListener("touchend",k=>{if(!u||!o)return;u=!1,g=Date.now();const y=document.getElementById("mobile-mirror-img"),I=k.changedTouches[0];if(!I){y&&(y.style.transition="transform 160ms ease",y.style.transform="");return}const x=I.clientX-a,Y=I.clientY-d,z=$(I.clientX,I.clientY);if(!z){y&&(y.style.transition="transform 160ms ease",y.style.transform="");return}if(Math.abs(Y)>=20&&Math.abs(Y)>=Math.abs(x)){const Ue=Math.round(-Y*1.8);y&&(y.style.transition="transform 180ms ease",y.style.transform=""),N(o,"scroll",{rx:z.rx,ry:z.ry,deltaY:Ue})}else y&&(y.style.transition="transform 120ms ease",y.style.transform=""),Math.hypot(x,Y)<18&&(L(I.clientX,I.clientY),N(o,"tap",{rx:z.rx,ry:z.ry}))}),e.addEventListener("click",k=>{if(Date.now()-g<500||!o)return;const y=$(k.clientX,k.clientY);y&&(L(k.clientX,k.clientY),N(o,"tap",{rx:y.rx,ry:y.ry}))});let C=null,E=0;e.addEventListener("wheel",k=>{if(k.preventDefault(),!o)return;E+=k.deltaY;const y=$(k.clientX,k.clientY)||{rx:.5,ry:.5};C&&window.clearTimeout(C),C=window.setTimeout(()=>{const I=Math.round(E);E=0,o&&Math.abs(I)>=10&&N(o,"scroll",{rx:y.rx,ry:y.ry,deltaY:I})},120)},{passive:!1})}const t=document.getElementById("space-live-iframe");t&&B&&B.spaceHtml&&(t.srcdoc=At(B)),document.getElementById("btn-space-snap-refresh")?.addEventListener("click",()=>{Z("snapshot",{wantSnapshot:!0})}),document.getElementById("btn-space-scroll-up")?.addEventListener("click",()=>{Z("scroll",{deltaY:-440,wantSnapshot:!0})}),document.getElementById("btn-space-scroll-down")?.addEventListener("click",()=>{Z("scroll",{deltaY:440,wantSnapshot:!0})}),document.getElementById("space-mirror-stage")?.addEventListener("click",a=>{if(G)return;const d=a.currentTarget,u=document.getElementById("space-mirror-img");if(!d||!u)return;const g=u.getBoundingClientRect();if(g.width<20||g.height<20)return;const $=Math.max(0,Math.min(1,(a.clientX-g.left)/g.width)),L=Math.max(0,Math.min(1,(a.clientY-g.top)/g.height)),C=document.createElement("span");C.className="space-tap-dot",C.style.left=`${$*100}%`,C.style.top=`${L*100}%`,d.appendChild(C),window.setTimeout(()=>C.remove(),480),Z("tap",{rx:$,ry:L,wantSnapshot:!0})}),document.getElementById("btn-space-open-chat")?.addEventListener("click",()=>{b="account_chat",j="",f(!0),o&&U(o,!0)}),document.getElementById("btn-spaces-focus-desktop")?.addEventListener("click",async()=>{if(!(!o||!h))try{await h.rpc("relay.navigateSection",{accountId:o,section:"focusDesktop"}),v("已在电脑端切到该账号前台")}catch(a){v(a instanceof Error?a.message:"切到电脑端前台失败")}}),document.querySelectorAll("[data-open-space-label]").forEach(a=>{a.addEventListener("click",()=>{ie(a.dataset.openSpaceHref||"",a.dataset.openSpaceLabel||"")})}),document.querySelectorAll("[data-space-action]").forEach(a=>{a.addEventListener("click",()=>{ie("",a.dataset.spaceAction||"")})}),document.getElementById("btn-set-refresh-quota")?.addEventListener("click",async()=>{v("正在同步全部账号额度…",1400);try{await h?.rpc("relay.refreshQuota",{})}catch{}ee="",await W(!1),f(!1)}),document.getElementById("btn-set-reload-web")?.addEventListener("click",async()=>{if(!(!o||!h)){v("正在刷新该账号的 Muse 网页…",1500);try{await h.rpc("relay.navigateSection",{accountId:o,section:"reload"}),v("网页已刷新")}catch(a){v(a instanceof Error?a.message:"刷新网页失败")}}}),document.getElementById("btn-set-open-muse-settings")?.addEventListener("click",()=>{o&&(v("正在同步该账号的 Muse 网页设置…",1500),ge(o,"settings",!1,{targetBucket:"settings"}))}),document.getElementById("btn-set-focus-desktop")?.addEventListener("click",async()=>{if(!(!o||!h))try{await h.rpc("relay.navigateSection",{accountId:o,section:"focusDesktop"}),v("已在电脑端切到该账号前台")}catch(a){v(a instanceof Error?a.message:"切到电脑端前台失败")}}),document.getElementById("btn-set-go-chat")?.addEventListener("click",()=>q("account_chat")),document.querySelectorAll("[data-open-settings-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!o)return;const d=a.dataset.openSettingsHref||"",u=a.dataset.openSettingsLabel||"";v(`正在同步「${u}」…`,1400),await ge(o,"openItem",!1,{url:d,clickLabel:u,targetBucket:"settings"})})}),document.getElementById("switcher-backdrop")?.addEventListener("click",()=>{M=!1,f(!1)}),document.getElementById("btn-close-sheet")?.addEventListener("click",()=>{M=!1,f(!1)}),document.querySelectorAll("[data-switch-account]").forEach(a=>{a.addEventListener("click",()=>{const d=a.dataset.switchAccount;d&&Oe(d)})}),document.getElementById("btn-sw-refresh")?.addEventListener("click",async()=>{v("正在同步全部账号状态…",1200);try{await h?.rpc("relay.refreshQuota",{})}catch{}ee="",await W(!1),f(!1)}),document.getElementById("btn-sw-best")?.addEventListener("click",async()=>{if(h){M=!1,f(!1);try{const a=await h.rpc("relay.switchBest",{handoff:!1});a?.accountId&&(v(`已切至最充裕号：${a.alias||""}`),Oe(a.accountId))}catch(a){v(a instanceof Error?a.message:"切换失败"),f(!1)}}}),document.getElementById("btn-sw-acc-settings")?.addEventListener("click",()=>q("account_settings")),document.getElementById("btn-sw-relay-conn")?.addEventListener("click",()=>q("relay_settings")),document.getElementById("btn-refresh-snapshot")?.addEventListener("click",async()=>{v("正在同步电脑端状态…",1200),ee="",await W(!1),f(!1)}),document.querySelectorAll("[data-open-group]").forEach(a=>{a.addEventListener("click",()=>{const d=a.dataset.openGroup;d&&(_=d,b="group_chat",ve="",f(!0),xe(d,!1))})}),document.getElementById("btn-back-groups")?.addEventListener("click",()=>{_=null,b="groups",f(!1),W(!0)}),document.getElementById("btn-refresh-chat")?.addEventListener("click",()=>{o&&(j="",U(o,!1))}),document.getElementById("btn-refresh-group")?.addEventListener("click",()=>{_&&(ve="",xe(_,!1))}),document.getElementById("btn-new-chat")?.addEventListener("click",async()=>{if(!(!o||!h))try{await h.rpc("relay.newChat",{accountId:o}),O.delete(o),Ee.delete(o),j="",v("已开启新对话"),f(!0),window.setTimeout(()=>o&&void U(o,!0),1200)}catch(a){v(a instanceof Error?a.message:"开启新对话失败")}}),document.getElementById("btn-handoff-chat")?.addEventListener("click",async()=>{if(!(!o||!h)){v("正在提取上下文并切换最充裕号…");try{const a=await h.rpc("relay.switchBest",{currentAccountId:o,handoff:!0});a?.accountId&&(v(`已续聊切换至 ${a.alias||"最充裕号"}`),Oe(a.accountId))}catch(a){v(a instanceof Error?a.message:"跨号续聊失败")}}}),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Ce("allow")),document.getElementById("btn-deny-pending")?.addEventListener("click",()=>void Ce("deny")),document.getElementById("btn-stop-generation")?.addEventListener("click",()=>void mt()),document.getElementById("btn-voice-chat")?.addEventListener("click",a=>{Te("chat-input",a.currentTarget)}),document.getElementById("btn-voice-group")?.addEventListener("click",a=>{Te("group-input",a.currentTarget)});const s=document.getElementById("chat-messages-scroll");s&&(ht(s),pt(s)),document.getElementById("btn-close-lightbox")?.addEventListener("click",()=>{Q=null,f(!1)}),document.getElementById("img-lightbox")?.addEventListener("click",a=>{a.target===a.currentTarget&&(Q=null,f(!1))}),document.getElementById("btn-pick-photo")?.addEventListener("click",()=>{document.getElementById("chat-photo-input")?.click()}),document.getElementById("chat-photo-input")?.addEventListener("change",async a=>{const d=a.target,u=Array.from(d.files||[]).slice(0,2);d.value="";for(const g of u){if(D.length>=2)break;const $=await Bt(g);$&&D.push($)}f(!1)}),document.querySelectorAll("[data-remove-photo]").forEach(a=>{a.addEventListener("click",()=>{const d=Number(a.dataset.removePhoto);Number.isInteger(d)&&d>=0&&d<D.length&&(D.splice(d,1),f(!1))})}),document.getElementById("btn-toggle-prompts")?.addEventListener("click",()=>{te=!te,f(!1)}),document.querySelectorAll("[data-quick-prompt]").forEach(a=>{a.addEventListener("click",()=>{const d=document.getElementById("chat-input");if(!d)return;d.value=a.dataset.quickPrompt||"",J(d),te=!1,f(!1);const u=document.getElementById("chat-input");u&&(u.value=a.dataset.quickPrompt||"",J(u),u.focus())})}),document.querySelectorAll("[data-mention]").forEach(a=>{a.addEventListener("click",()=>{const d=document.getElementById("group-input");if(!d)return;const u=a.dataset.mention||"";d.value=d.value?`${d.value.trimEnd()} ${u}`:u,J(d),d.focus()})});const n=document.getElementById("chat-input");n?.addEventListener("input",()=>J(n));const i=document.getElementById("group-input");i?.addEventListener("input",()=>J(i));const c=document.getElementById("app"),r=a=>{c?.classList.toggle("kb-open",a)};n?.addEventListener("focus",()=>r(!0)),n?.addEventListener("blur",()=>window.setTimeout(()=>r(!1),120)),i?.addEventListener("focus",()=>r(!0)),i?.addEventListener("blur",()=>window.setTimeout(()=>r(!1),120));const p=async()=>{const a=document.getElementById("chat-input");if(!a||!o||!h||X)return;const d=a.value.trim(),u=D.slice(0,2);if(!d&&u.length===0)return;const g=o;X=!0,a.value="",D=[],J(a),Ee.set(g,{text:d||"[图片]",atMs:Date.now()}),f(!0);const $=document.getElementById("btn-send-chat");$&&($.disabled=!0);try{await h.rpc("relay.sendChat",u.length>0?{accountId:g,text:d,attachments:u}:{accountId:g,text:d},35e3),window.setTimeout(()=>o===g&&void U(g,!0),900)}catch(L){v(L instanceof Error?L.message:"发送失败")}finally{X=!1;const L=document.getElementById("btn-send-chat");L&&(L.disabled=!1)}};document.getElementById("btn-send-chat")?.addEventListener("click",()=>void p()),n?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),p())});const m=async()=>{const a=document.getElementById("group-input");if(!a||!_||!h||X)return;const d=a.value.trim();if(!d)return;const u=_;X=!0,a.value="",J(a);const g=document.getElementById("btn-send-group");g&&(g.disabled=!0);try{await h.rpc("relay.sendGroup",{groupId:u,text:d},35e3),await xe(u,!0)}catch($){v($ instanceof Error?$.message:"群聊发送失败")}finally{X=!1;const $=document.getElementById("btn-send-group");$&&($.disabled=!1)}};document.getElementById("btn-send-group")?.addEventListener("click",()=>void m()),i?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),m())}),document.getElementById("btn-copy-pair-url")?.addEventListener("click",async()=>{if(!h)return;const a=wt(h.config);try{await navigator.clipboard.writeText(a),v("已复制完整配对链接，可在 Safari 直接打开")}catch{v("请直接复制浏览器地址栏链接即可",2800)}}),document.getElementById("btn-reconnect")?.addEventListener("click",()=>{h&&(Ne(h.config),v("正在重新连接…"))}),document.getElementById("btn-unpair")?.addEventListener("click",()=>{h?.destroy(),h=null,S=null,O.clear(),ke.clear(),Ae.clear(),Le(),We.clear(),fe.clear(),o=null,_=null,M=!1,A=!1,D=[],Q=null,kt(),v("已解除配对"),f(!1)})}window.addEventListener("message",e=>{const t=document.getElementById("space-live-iframe");if(!t||!t.contentWindow||e.source!==t.contentWindow)return;const s=e.data;!s||s.type!=="__muse_phone_space_act__"||!Be||s.nonce!==Be||b!=="spaces"||!B||G||Z("clickAct",{actId:typeof s.actId=="string"?s.actId:"",label:typeof s.label=="string"?s.label:"",wantSnapshot:!1})});if("serviceWorker"in navigator&&window.location.protocol!=="file:"){let e=!1;navigator.serviceWorker.addEventListener("controllerchange",()=>{e||(e=!0,window.location.reload())}),window.addEventListener("load",()=>{navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).then(t=>{t.update().catch(()=>{}),document.addEventListener("visibilitychange",()=>{document.hidden||t.update().catch(()=>{})})}).catch(()=>{})})}const Pt=$t(),tt=Pt||bt();tt?Ne(tt):f(!1);
