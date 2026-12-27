(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))n(i);new MutationObserver(i=>{for(const l of i)if(l.type==="childList")for(const r of l.addedNodes)r.tagName==="LINK"&&r.rel==="modulepreload"&&n(r)}).observe(document,{childList:!0,subtree:!0});function s(i){const l={};return i.integrity&&(l.integrity=i.integrity),i.referrerPolicy&&(l.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?l.credentials="include":i.crossOrigin==="anonymous"?l.credentials="omit":l.credentials="same-origin",l}function n(i){if(i.ep)return;i.ep=!0;const l=s(i);fetch(i.href,l)}})();const Ne="muse_mobile_relay_conn_v1";function vt(e){const t=e.length%4===0?"":"=".repeat(4-e.length%4),s=(e+t).replace(/-/g,"+").replace(/_/g,"/"),n=atob(s),i=new Uint8Array(n.length);for(let l=0;l<n.length;l++)i[l]=n.charCodeAt(l);return i}function Ye(e){let t="";for(let s=0;s<e.length;s++)t+=String.fromCharCode(e[s]);return btoa(t)}function ze(e){const t=atob(e),s=new Uint8Array(t.length);for(let n=0;n<t.length;n++)s[n]=t.charCodeAt(n);return s}function st(e,t){const s=(e||"").trim();if(!s)return null;let n="",i=t||"";if(s.includes("#")){const d=s.indexOf("#"),v=s.slice(0,d);if(n=s.slice(d+1),/^https?:\/\//i.test(v))try{i=new URL(v).origin}catch{}}else if(s.includes("?")){const d=s.indexOf("?"),v=s.slice(0,d);if(n=s.slice(d+1),/^https?:\/\//i.test(v))try{i=new URL(v).origin}catch{}}else if(s.includes("="))n=s;else return null;const l=new URLSearchParams(n),r=(l.get("relay")||"").trim(),p=(l.get("room")||"").trim(),h=(l.get("key")||"").trim();if(r&&p&&h&&/^(?:https?|wss?):\/\//i.test(r))return{mode:"relay",relayUrl:r.replace(/\/+$/,""),roomId:p,e2eeKey:h};const a=(l.get("pair")||l.get("token")||"").trim(),u=(l.get("host")||i||"").trim().replace(/\/+$/,"");return a&&u&&/^https?:\/\//i.test(u)?{mode:"lan",hostUrl:u,token:a}:null}function bt(){try{const e=localStorage.getItem(Ne);if(!e)return null;const t=JSON.parse(e);if(t&&t.mode==="lan"&&t.hostUrl&&t.token||t&&t.mode==="relay"&&t.relayUrl&&t.roomId&&t.e2eeKey)return t}catch{}return null}function yt(e){return e.mode==="relay"?`#relay=${encodeURIComponent(e.relayUrl)}&room=${encodeURIComponent(e.roomId)}&key=${encodeURIComponent(e.e2eeKey)}`:typeof window<"u"&&window.location.origin===e.hostUrl?`#pair=${encodeURIComponent(e.token)}`:`#host=${encodeURIComponent(e.hostUrl)}&pair=${encodeURIComponent(e.token)}`}function wt(e){return`${typeof window<"u"?`${window.location.origin}${window.location.pathname}`:"https://museswitcher.org/mobile/"}${yt(e)}`}function nt(e){try{window.location.hash&&window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}`)}catch{}}function at(e){try{localStorage.setItem(Ne,JSON.stringify(e))}catch{}nt()}function $t(){try{localStorage.removeItem(Ne)}catch{}try{window.history.replaceState(null,"",window.location.pathname+window.location.search)}catch{}}function kt(){const e=window.location.hash||"";if(!e||e.length<4)return null;const t=st(window.location.href,window.location.origin);return t&&at(t),t}class Et{constructor(t,s){this.ws=null,this.cryptoKey=null,this.pending=new Map,this.reconnectTimer=null,this.pingTimer=null,this.lastRxAt=0,this.onWakeBound=null,this.destroyed=!1,this.status={connected:!1,hostOnline:!1,latencyMs:null,error:null},this.cfg=t,this.onStatusChange=s}get config(){return this.cfg}emitStatus(t){this.status={...this.status,...t},this.onStatusChange(this.status)}async connect(){if(this.cfg.mode==="lan"){this.emitStatus({connected:!0,hostOnline:!0,error:null});return}if(!this.cryptoKey){let t;try{t=vt(this.cfg.e2eeKey)}catch{this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效，请重新扫码配对"});return}if(t.length!==32){this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效（需 32 字节）"});return}const s=t.buffer.slice(t.byteOffset,t.byteOffset+t.byteLength);this.cryptoKey=await crypto.subtle.importKey("raw",s,"AES-GCM",!1,["encrypt","decrypt"])}this.attachWakeListeners(),this.openWebSocket()}attachWakeListeners(){this.onWakeBound||typeof window>"u"||(this.onWakeBound=()=>{if(this.destroyed||this.cfg.mode!=="relay"||typeof document<"u"&&document.visibilityState==="hidden")return;const t=this.lastRxAt>0&&Date.now()-this.lastRxAt>2e4;if(!this.ws||this.ws.readyState!==WebSocket.OPEN||t)this.forceReconnect();else try{this.ws.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}},window.addEventListener("online",this.onWakeBound),window.addEventListener("focus",this.onWakeBound),typeof document<"u"&&document.addEventListener("visibilitychange",this.onWakeBound))}forceReconnect(){if(this.destroyed||this.cfg.mode!=="relay")return;this.reconnectTimer&&(window.clearTimeout(this.reconnectTimer),this.reconnectTimer=null),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null);const t=this.ws;if(this.ws=null,t){t.onclose=null,t.onerror=null,t.onmessage=null;try{t.close()}catch{}}this.openWebSocket()}openWebSocket(){if(this.destroyed||this.cfg.mode!=="relay"||this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const s=`${this.cfg.relayUrl.replace(/^http:\/\//i,"ws://").replace(/^https:\/\//i,"wss://")}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;try{const n=new WebSocket(s);this.ws=n,this.lastRxAt=Date.now(),n.onopen=()=>{this.ws===n&&(this.lastRxAt=Date.now(),this.emitStatus({connected:!0,error:null}),this.pingTimer&&window.clearInterval(this.pingTimer),this.pingTimer=window.setInterval(()=>{if(!(this.ws!==n||n.readyState!==WebSocket.OPEN)){if(Date.now()-this.lastRxAt>34e3){this.forceReconnect();return}try{n.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}}},15e3))},n.onmessage=i=>{this.ws===n&&(this.lastRxAt=Date.now(),this.handleWsMessage(String(i.data||"")))},n.onerror=()=>{this.ws===n&&this.emitStatus({error:"中继连接异常，正在重试…"})},n.onclose=()=>{this.ws===n&&(this.ws=null,this.emitStatus({connected:!1,hostOnline:!1}),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null),this.destroyed||(this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.reconnectTimer=window.setTimeout(()=>this.openWebSocket(),2200)))}}catch(n){this.emitStatus({connected:!1,hostOnline:!1,error:n instanceof Error?n.message:"无法建立 WebSocket 连接"})}}async handleWsMessage(t){let s;try{s=JSON.parse(t)}catch{return}if(s.type==="presence"||s.type==="pong"){this.emitStatus({connected:!0,hostOnline:!!s.hostOnline,error:s.hostOnline?null:"电脑端 Muse Switcher 暂未在线"});return}if(s.type==="error"){const n=typeof s.id=="string"?s.id:"",i=s.message==="host_offline"?"电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联":String(s.message||"中继返回错误");if(n&&this.pending.has(n)){const l=this.pending.get(n);window.clearTimeout(l.timer),this.pending.delete(n),l.reject(new Error(i))}else this.emitStatus({hostOnline:s.message!=="host_offline",error:i});return}if(s.type==="e2ee"&&typeof s.iv=="string"&&typeof s.ct=="string"&&this.cryptoKey)try{const n=ze(s.iv),i=ze(s.ct),l=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),r=i.buffer.slice(i.byteOffset,i.byteOffset+i.byteLength),p=await crypto.subtle.decrypt({name:"AES-GCM",iv:l},this.cryptoKey,r),h=new TextDecoder().decode(p),a=JSON.parse(h);if(a.dir&&a.dir!=="h2c"||a.roomId&&this.cfg.mode==="relay"&&a.roomId!==this.cfg.roomId)return;if(a.id&&this.pending.has(a.id)){const u=this.pending.get(a.id);window.clearTimeout(u.timer),this.pending.delete(a.id),a.ok?u.resolve(a.data):u.reject(new Error(a.error||"桌面端执行失败"))}}catch{}}async rpc(t,s={},n=25e3){const i=performance.now();if(this.cfg.mode==="lan"){const u=new AbortController,d=window.setTimeout(()=>u.abort(),n);try{const v=await fetch(`${this.cfg.hostUrl}/api/rpc`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${this.cfg.token}`},body:JSON.stringify({method:t,params:s}),signal:u.signal});if(window.clearTimeout(d),v.status===401)throw new Error("配对令牌已失效，请在电脑端重新扫码配对");const k=await v.json(),L=Math.round(performance.now()-i);if(!k.ok)throw new Error(k.error||`请求失败 (${v.status})`);return this.emitStatus({connected:!0,hostOnline:!0,latencyMs:L,error:null}),k.data}catch(v){window.clearTimeout(d);const k=v instanceof Error&&v.name==="AbortError"?"请求超时，请检查手机与电脑是否在同一网络":v instanceof Error?v.message:"连接电脑失败";throw this.emitStatus({connected:!1,hostOnline:!1,error:k}),new Error(k)}}if(this.cryptoKey||await this.connect(),!this.ws||this.ws.readyState!==WebSocket.OPEN)throw this.openWebSocket(),new Error("正在连接公网加密中继，请稍候重试…");const l=`m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`,r=new TextEncoder().encode(JSON.stringify({id:l,method:t,params:s,ts:Date.now(),dir:"c2h",roomId:this.cfg.roomId})),p=crypto.getRandomValues(new Uint8Array(12)),h=await crypto.subtle.encrypt({name:"AES-GCM",iv:p},this.cryptoKey,r),a={v:1,type:"e2ee",id:l,iv:Ye(p),ct:Ye(new Uint8Array(h))};return new Promise((u,d)=>{const v=window.setTimeout(()=>{this.pending.delete(l),d(new Error("远程响应超时，请确认电脑端在线"))},n);this.pending.set(l,{resolve:k=>{this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Math.round(performance.now()-i),error:null}),u(k)},reject:d,timer:v}),this.ws.send(JSON.stringify(a))})}destroy(){this.destroyed=!0,this.onWakeBound&&typeof window<"u"&&(window.removeEventListener("online",this.onWakeBound),window.removeEventListener("focus",this.onWakeBound),typeof document<"u"&&document.removeEventListener("visibilitychange",this.onWakeBound),this.onWakeBound=null),this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.pingTimer&&window.clearInterval(this.pingTimer);for(const t of this.pending.values())window.clearTimeout(t.timer),t.reject(new Error("连接已关闭"));this.pending.clear();try{this.ws?.close()}catch{}this.ws=null}}const it="muse_mobile_last_account_v1",rt="https://github.com/lucaisgrowing/muse-switcher",xt='<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.94c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>';let m=null,T={connected:!1,hostOnline:!1,latencyMs:null,error:null},S=null,b="account_chat",o=null,_=null,M=!1,A=!1,qe=!1,H=!1,ne=!1,O=new Map,ke=new Map,Ce=new Map,Ee=new Map,ce=null,me=!1,pe=!1,re=0,ue=null,B=null,ge="native",F=!1,he=0,le=0,Be="";function Le(){he+=1,le+=1,B=null,H=!1,F=!1}let Pe=new Map,xe=new Map,ve=new Map,Z=!1,Ie=null,Ue=null,je=null,j="",be="",te="",D=[],Q=null;function c(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function Me(e){const t=String(e||"").trim();return/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(t)?t:""}function Re(e){const t=String(e||"").trim();return/^https?:\/\/[^\s"'<>]+$/i.test(t)?t:Me(t)}function Ke(e){const t=String(e||"").trim();return!t||/[<>;{}()\\]|url\s*\(|expression\s*\(/i.test(t)?"":t.slice(0,64)}function Je(e,t){const s=String(e||"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"");try{const i=new DOMParser().parseFromString(s,"text/html");return i.querySelectorAll("script, iframe, object, embed, applet, frame, frameset, meta[http-equiv], base").forEach(l=>l.remove()),i.querySelectorAll("*").forEach(l=>{for(const r of Array.from(l.attributes)){const p=r.name.toLowerCase(),h=r.value.trim();(p.startsWith("on")||p==="srcdoc"||(p==="href"||p==="src"||p==="action"||p==="formaction"||p==="xlink:href")&&/^(?:javascript|vbscript|data:text\/html):/i.test(h.replace(/[\s\u0000-\u001f]+/g,"")))&&l.removeAttribute(r.name)}}),t?`<!doctype html>
${i.documentElement.outerHTML}`:i.body.innerHTML}catch{return c(s)}}function St(){const e=new Uint8Array(12);return typeof crypto<"u"&&crypto.getRandomValues&&crypto.getRandomValues(e),Array.from(e,t=>t.toString(16).padStart(2,"0")).join("")||String(Date.now())}function ot(e){const t=String(e||"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"").trim(),s=[],n=l=>{const r=s.length;return s.push(l),`\0HOLD${r}\0`};let i=c(t);return i=i.replace(/```([\s\S]*?)```/g,(l,r)=>n(`<pre><code>${r.trim()}</code></pre>`)),i=i.replace(/`([^`\n]+)`/g,(l,r)=>n(`<code>${r}</code>`)),i=i.replace(/\[([^\]]{1,120})\]\((https?:\/\/[^\s<>"')]+)\)/g,(l,r,p)=>n(`<a href="${p}" target="_blank" rel="noopener noreferrer">${r}</a>`)),i=i.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>"),i=i.replace(/(https?:\/\/[^\s<>"')]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'),i.replace(/\u0000HOLD(\d+)\u0000/g,(l,r)=>s[Number(r)]??"")}function lt(e,t){if(!e)return"";const s=String(t||"").trim().slice(0,220);return`<div class="approval-banner">
    <div class="approval-info">
      <div class="approval-title">⚠️ 该账号有待确认的工具授权</div>
      ${s?`<div class="approval-detail">${c(s)}</div>`:""}
    </div>
    <div class="approval-actions">
      <button class="btn sm" id="btn-deny-pending">拒绝</button>
      <button class="btn sm primary" id="btn-approve-pending">允许</button>
    </div>
  </div>`}async function Bt(e){return new Promise(t=>{const s=new FileReader;s.onerror=()=>t(null),s.onload=()=>{const n=new Image;n.onerror=()=>t(null),n.onload=()=>{try{const l=Math.min(1,1200/Math.max(n.width||1,n.height||1)),r=Math.max(1,Math.round((n.width||1)*l)),p=Math.max(1,Math.round((n.height||1)*l)),h=document.createElement("canvas");h.width=r,h.height=p;const a=h.getContext("2d");if(!a){t(null);return}a.drawImage(n,0,0,r,p);const u=h.toDataURL("image/jpeg",.8);if(!u||!u.startsWith("data:image/")){t(null);return}t({id:`mob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,7)}`,name:(e.name||"photo.jpg").replace(/\.[^.]+$/,"")+".jpg",mimeType:"image/jpeg",dataUrl:u})}catch{t(null)}},n.src=String(s.result||"")},s.readAsDataURL(e)})}function f(e,t=2200){Ie=e,Xe(),Ue&&window.clearTimeout(Ue),Ue=window.setTimeout(()=>{Ie=null,Xe()},t)}function Xe(){let e=document.getElementById("muse-mobile-toast");if(!Ie){e?.remove();return}e||(e=document.createElement("div"),e.id="muse-mobile-toast",e.className="toast",document.body.appendChild(e)),e.textContent=Ie}function ie(e){return(e||"M").trim().slice(0,1).toUpperCase()}function Lt(e){try{localStorage.setItem(it,e)}catch{}}function It(){try{return localStorage.getItem(it)}catch{return null}}function We(){return[...S?.accounts??[]].sort((t,s)=>+!!s.pinned-+!!t.pinned)}function ae(){const e=We();if(e.length===0){o=null;return}if(o&&e.some(s=>s.id===o))return;const t=It();if(t&&e.some(s=>s.id===t)){o=t;return}if(S?.activeAccountId&&e.some(s=>s.id===S.activeAccountId)){o=S.activeAccountId;return}o=e[0].id}function de(){return m?T.connected&&T.hostOnline?"ok":T.connected?"warn":"err":""}function ye(e){return e.botState==="needs_auth"?"warn":e.botState==="working"?"working":e.authState==="authenticated"?"ok":e.authState==="logged_out"?"err":""}function Ae(e){const t=e.quotaDetail;if(t){const n=t.planUsedPercent??e.quotaPercent??0;return n>=99&&t.extraLabel?{pct:t.extraUsedPercent??0,label:`基础满 · 额外 ${t.extraUsedPercent??0}%`,isExtra:!0}:{pct:n,label:`${t.planLabel||"基础"} ${n}%`,isExtra:!1}}const s=e.quotaPercent??0;return{pct:s,label:e.quotaText||(e.quotaPercent!=null?`已用 ${s}%`:"在线"),isExtra:!1}}function X(e){e.style.height="auto",e.style.height=`${Math.min(118,Math.max(32,e.scrollHeight))}px`}function ct(e){const t=O.get(e.id),s=xe.get(e.id),n=[...t?.messages??[]];s&&Date.now()-s.atMs<45e3&&(n.some(v=>v.role==="user"&&v.content.trim()===s.text.trim())||n.push({role:"user",content:s.text}));const i=!!(t?.isGenerating||e.botState==="working"),l=!!(t?.hasPendingApproval||e.botState==="needs_auth"),r=String(t?.approvalDetail||"").trim(),p=n.map(d=>`${d.images?.length||0}:${d.videos?.length||0}:${d.audios?.length||0}/${d.audios?.filter(v=>!!v.url).length||0}:${d.cards?.length||0}:${d.options?.length||0}:${d.links?.length||0}`).join(","),h=`${e.id}|${i?1:0}|${l?1:0}|${r.slice(0,40)}|${n.length}|${p}|${n[n.length-1]?.content.slice(-80)||""}|${t?1:0}`;if(!t&&n.length===0)return{fp:h,isWorking:i,needsApproval:l,approvalDetail:r,html:`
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
          </div>`+n.map((d,v)=>{const L=(v>0?n[v-1].role:null)!==d.role,C=Array.isArray(d.images)&&d.images.length>0?`<div class="msg-imgs">${d.images.map(w=>Re(w)).filter(Boolean).map(w=>`<img class="msg-img" src="${c(w)}" alt="" loading="lazy" />`).join("")}</div>`:"",E=Array.isArray(d.videos)&&d.videos.length>0?`<div class="msg-videos">${d.videos.map(w=>{const q=Re(w.poster),J=w.url&&/^https?:\/\/[^\s"'<>]+$/i.test(w.url)?w.url:"";return J?`<div class="msg-video-card"><video class="msg-video" controls playsinline preload="metadata"${q?` poster="${c(q)}"`:""} src="${c(J)}"></video></div>`:`<div class="msg-video-card">${q?`<img class="msg-img" src="${c(q)}" alt="" loading="lazy" />`:""}<div class="msg-video-badge">🎬 视频已生成 · 可在电脑端查看或下载原片</div></div>`}).join("")}</div>`:"",$=Array.isArray(d.audios)&&d.audios.length>0?`<div class="msg-audios">${d.audios.map(w=>{const q=w.url&&(/^https?:\/\/[^\s"'<>]+$/i.test(w.url)||/^data:audio\/[a-z0-9.+-]+(?:;[a-z0-9.=_-]+)*;base64,[A-Za-z0-9+/=]+$/i.test(w.url))?w.url:"",J=w.durationSec&&w.durationSec>0?`${w.durationSec}"`:"";return q?`<div class="msg-audio-card"><audio class="msg-audio" controls preload="metadata" src="${c(q)}"></audio></div>`:`<div class="msg-audio-card fallback"><span class="msg-audio-wave">${Fe}</span><span>语音消息${J?` · ${J}`:""} · 可在电脑端收听</span></div>`}).join("")}</div>`:"",y=Array.isArray(d.links)&&d.links.length>0?`<div class="msg-links">${d.links.filter(w=>w&&typeof w.url=="string"&&/^https?:\/\/[^\s"'<>]+$/i.test(w.url)).map(w=>`<a class="msg-link-chip" href="${c(w.url)}" target="_blank" rel="noopener noreferrer">🔗 ${c(w.label||w.url)}</a>`).join("")}</div>`:"",I=Array.isArray(d.cards)&&d.cards.length>0?`<div class="msg-cards">${d.cards.map(w=>{const q=w.kind==="space",J=c(w.badge||(q?"Space":"FILE")),ft=w.href&&/^https?:\/\/[^\s"'<>]+$/i.test(w.href)?w.href:"",Ve=w.subtitle?`<div class="msg-card-sub">${c(w.subtitle)}</div>`:"";return q?`<button type="button" class="msg-rich-card is-space" data-relay-open-space-href="${c(ft)}" data-relay-open-space-title="${c(w.title)}"><span class="msg-card-badge space">${J}</span><span class="msg-card-body"><span class="msg-card-title">${c(w.title)}</span>${Ve}</span><span class="msg-card-arrow">›</span></button>`:`<div class="msg-rich-card is-file"><span class="msg-card-badge file">${J}</span><span class="msg-card-body"><span class="msg-card-title">${c(w.title)}</span>${Ve}</span></div>`}).join("")}</div>`:"",x=d.role==="assistant"&&Array.isArray(d.options)&&d.options.length>0?`<div class="msg-options">${d.options.map(w=>`<button type="button" class="msg-option-pill" data-relay-option="${c(w)}">${c(w)}</button>`).join("")}</div>`:"",z=d.content?ot(d.content):"",K=d.role==="user"?"user":"assistant",_e=L?K==="assistant"?`<div class="msg-sender">
                    <span class="msg-mini-av">${e.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(ie(e.alias))}</span>
                    <span>${c(e.alias)}</span>
                  </div>`:'<div class="msg-sender user-side"><span>我</span></div>':"";return`
            <div class="msg-row ${K}">
              ${_e}
              <div class="bubble">${z}${C}${E}${$}${I}${y}${x}</div>
            </div>
          `}).join("");return{fp:h,isWorking:i,needsApproval:l,approvalDetail:r,html:a+(i?`<div class="msg-row assistant">
        <div class="bubble" style="display:inline-flex;align-items:center;gap:9px;color:var(--text-muted)">
          <span class="typing-dots"><i></i><i></i><i></i></span>
          <span style="font-size:13.5px">Muse 正在思考回复…</span>
          <button class="btn-stop-gen" id="btn-stop-generation" type="button">■ 停止</button>
        </div>
      </div>`:"")}}function dt(e){const t=e?.messages??[],s=t[t.length-1],n=`${e?.id||""}|${t.length}|${s?.status||""}|${s?.content.slice(-80)||""}`;if(t.length===0)return{fp:n,html:'<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>'};const i=t.map(l=>{const r=l.role==="user",p=l.status==="streaming"||l.status==="pending"?'<span class="badge working"><span class="pulse-dot"></span>回复中</span>':l.status==="error"||l.status==="needs_auth"?`<span class="badge err">${l.status==="needs_auth"?"待授权":"失败"}</span>`:"";return`
        <div class="msg-row ${r?"user":"assistant"}">
          ${r?"":`<div class="msg-sender">${c(l.senderName)} ${p}</div>`}
          <div class="bubble">${ot(l.content||l.error||(l.status==="pending"?"等待响应…":""))}</div>
        </div>
      `}).join("");return{fp:n,html:i}}function P(){const e=m?T.hostOnline?`${m.config.mode==="relay"?"E2EE":"LAN"}${T.latencyMs!=null?` · ${T.latencyMs}ms`:""}`:T.error?"重连中":"连接中":"手机互联";return`
    <div class="brand-bar">
      <div class="brand-bar-left">
        <img class="brand-mini-ico" src="./icon-192.png" alt="" />
        <span class="brand-title">Muse Switcher</span>
      </div>
      <div class="brand-bar-right">
        ${m?`<button class="brand-status-pill ${b==="relay_settings"?"active":""}" id="btn-open-relay-settings" title="Relay 手机互联连接设置" aria-label="Relay 连接设置">
                <span class="conn-dot ${de()}"></span>
                <span id="brand-status-text">${c(e)}</span>
              </button>`:`<span class="brand-status-pill">
                <span class="conn-dot ${de()}"></span>
                <span>${c(e)}</span>
              </span>`}
        <a class="brand-gh-link" href="${rt}" target="_blank" rel="noopener noreferrer" title="Muse Switcher GitHub" aria-label="GitHub 开源仓库">
          ${xt}
        </a>
      </div>
    </div>
  `}function V(){if(!m)return"";const e=S?.groups.length??0,t=b==="account_chat",s=b==="spaces",n=b==="groups"||b==="group_chat",i=b==="account_settings";return`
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
        ${qe&&s.length===0?'<div class="empty-state" style="padding:24px 12px">正在从电脑端同步旁聊列表…</div>':s.length===0?`<div class="empty-state" style="padding:20px 12px">
                  <div>当前账号暂无旁聊，点右上角可新建或刷新</div>
                </div>`:s.map((i,l)=>`
                  <button class="thread-item ${i.active?"active":""}" data-select-thread-idx="${l}" data-thread-href="${c(i.href||"")}" data-thread-label="${c(i.title)}">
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
  `}function Y(){if(!M)return"";const e=We();return`
    <div class="switcher-backdrop" id="switcher-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="切换 Muse 账号">
      <div class="sheet-grabber-wrap" id="btn-close-sheet">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span class="conn-dot ${de()}"></span>
          <span>切换 Muse 账号 (${e.length})</span>
        </div>
        <button class="icon-btn" id="btn-sw-refresh" style="width:30px;height:30px" title="同步状态与额度" aria-label="同步状态">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
      ${e.length>0?`<div class="avatar-rail">
              ${e.map(t=>`
                    <button class="avatar-rail-btn ${b==="account_chat"&&o===t.id?"active":""}" data-switch-account="${c(t.id)}">
                      <div class="sw-av-wrap">
                        <div class="avatar lg">${t.avatarUrl?`<img src="${c(t.avatarUrl)}" alt="" />`:c(ie(t.alias))}</div>
                        <span class="sw-status-dot ${ye(t)}"></span>
                      </div>
                      <span class="avatar-rail-name">${c(t.alias)}</span>
                    </button>
                  `).join("")}
            </div>`:""}
      <div class="switcher-list">
        ${e.length===0?'<div class="empty-state" style="padding:20px 10px">暂无账号，请先在电脑端添加</div>':e.map(t=>{const s=b==="account_chat"&&o===t.id,n=Ae(t),i=t.botState==="needs_auth"?'<span class="badge warn">待授权</span>':t.botState==="working"?'<span class="badge working"><span class="pulse-dot"></span>工作中</span>':"";return`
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
        <button class="sw-foot-btn ${b==="account_settings"?"active":""}" id="btn-sw-acc-settings">⚙️ 账号设置</button>
        <button class="sw-foot-btn ${b==="relay_settings"?"active":""}" id="btn-sw-relay-conn">🔗 Relay 连接</button>
      </div>
    </div>
  `}function ut(){const e=We(),t=e.find(i=>i.id===o)||e[0]||null,s=e.some(i=>i.botState==="needs_auth"),n=e.length;return`
    <button class="composer-av-btn" data-open-switcher="1" aria-expanded="${M?"true":"false"}" aria-label="切换 Muse 账号">
      <div class="composer-av-circle">
        ${t?.avatarUrl?`<img src="${c(t.avatarUrl)}" alt="" />`:c(ie(t?.alias||"M"))}
      </div>
      ${s?'<span class="composer-av-badge warn">!</span>':n>1?`<span class="composer-av-badge">${n}</span>`:""}
    </button>
  `}function Ct(e){const t=e?S?.accounts.find(h=>h.id===e):null;if(!t)return`
      <header class="app-header">
        ${P()}
        <div class="header-main-row">
          <div class="header-left">
            <span class="conn-dot ${de()}"></span>
            <div>
              <div class="header-title">正在同步账号</div>
              <div class="header-sub">${c(T.error||"正在连接电脑端…")}</div>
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
      ${V()}
      ${Y()}
    `;const s=ct(t);j=s.fp;const n=S?.quickPrompts??[],i=Ae(t),r=!!ke.get(t.id)?.threads?.some(h=>h.unread),p=s.isWorking?"Muse 正在回复…":T.error?T.error:i.label;return`
    <header class="app-header">
      ${P()}
      <div class="header-main-row">
        <button class="icon-btn hamburger-btn" id="btn-open-threads" title="旁聊与会话列表" aria-label="旁聊列表">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="16" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          ${r?'<span class="unread-dot"></span>':""}
        </button>
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t.avatarUrl?`<img src="${c(t.avatarUrl)}" alt="" />`:c(ie(t.alias))}</div>
            <span class="sw-status-dot ${ye(t)}"></span>
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${c(t.alias)}</span>
              <svg class="header-chevron ${M?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub" id="chat-header-sub">${c(p)}</div>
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
    ${ne&&n.length?`<div class="quick-chips">
            ${n.map(h=>`<button class="chip" data-quick-prompt="${c(h.content)}">${c(h.label)}</button>`).join("")}
          </div>`:""}
    ${D.length>0?`<div class="pending-photos-bar">
            ${D.map((h,a)=>`<div class="pending-photo-item">
                  <img src="${c(h.dataUrl)}" alt="" />
                  <button type="button" class="pending-photo-del" data-remove-photo="${a}" aria-label="移除图片">✕</button>
                </div>`).join("")}
          </div>`:""}
    <div class="composer-bar">
      ${ut()}
      <div class="composer-pill">
        <input type="file" id="chat-photo-input" accept="image/*" multiple hidden />
        <button class="composer-inline-btn voice-wave-btn ${$e==="chat-input"?"listening":""}" id="btn-voice-chat" type="button" title="语音转文字输入" aria-label="语音输入">
          ${Fe}
        </button>
        <button class="composer-inline-btn" id="btn-pick-photo" type="button" title="发送图片" aria-label="发送图片">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
        </button>
        ${n.length?`<button class="composer-inline-btn ${ne?"active":""}" id="btn-toggle-prompts" title="快捷指令" aria-label="快捷指令">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>
              </button>`:""}
        <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${c(t.alias)} 发消息…"></textarea>
        <button id="btn-send-chat" class="send-btn" ${Z?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${Q?`<div class="img-lightbox" id="img-lightbox">
            <button type="button" class="img-lightbox-close" id="btn-close-lightbox" aria-label="关闭预览">✕</button>
            <img src="${c(Q)}" alt="" />
          </div>`:""}
    ${V()}
    ${Mt()}
    ${Y()}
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
</style>`;if(e.spaceIsFullDoc&&e.spaceHtml){let E=Je(e.spaceHtml,!0);const $='<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />';return/<head[^>]*>/i.test(E)?E=E.replace(/<head([^>]*)>/i,`<head$1>${$}${n}`):E=`${$}${n}${E}`,/<\/body>/i.test(E)?E=E.replace(/<\/body>/i,`${s}</body>`):E+=s,E}const i=(e.spaceCss||"").replace(/<\/style/gi,"<\\/style"),l=Je(e.spaceHtml||"",!1),r=(e.spaceLinks??[]).filter(E=>/^https?:\/\//i.test(E)).slice(0,16).map(E=>`<link rel="stylesheet" href="${c(E)}" />`).join(`
`),p=/^https?:\/\//i.test(e.spaceBaseUrl||"")?e.spaceBaseUrl:/^https?:\/\//i.test(e.url||"")?e.url:"https://muse.ai/",h=e.spaceHtmlClass?` class="${c(e.spaceHtmlClass)}"`:"",a=e.spaceHtmlTheme?` data-theme="${c(e.spaceHtmlTheme)}"`:"",u=e.spaceHtmlStyle?` style="${c(e.spaceHtmlStyle)}"`:"",d=Ke(e.spaceBg),v=Ke(e.spaceColor),L=!d||d==="rgba(0, 0, 0, 0)"||d==="transparent"?"":`background:${d};`,C=v?`color:${v};`:"";return`<!doctype html>
<html${h}${a}${u}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />
<base href="${c(p)}" target="_blank" />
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
${l}
${s}
</body>
</html>`}function _t(){const e=o?S?.accounts.find(r=>r.id===o):null;if(ce!==!1&&o){const r=Ee.get(o),p=Me(r?.snapshotDataUrl),h=!!p;return`
      <header class="app-header">
        ${P()}
        <div class="header-main-row">
          <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
            <div class="sw-av-wrap">
              <div class="avatar sm">${e?.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(ie(e?.alias||"M"))}</div>
              ${e?`<span class="sw-status-dot ${ye(e)}"></span>`:""}
            </div>
            <div style="min-width:0;text-align:left">
              <div class="header-title-row">
                <span class="header-title">空间 · ${c(e?.alias||"Muse")}</span>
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
        ${h?`<div id="mobile-mirror-stage" style="position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none">
                <img id="mobile-mirror-img" src="${c(p)}" alt="Muse 空间" draggable="false" style="max-width:100%;max-height:100%;width:auto;height:auto;display:block;pointer-events:none;background:#fff" />
              </div>`:`<div class="empty-state" style="padding:36px 20px">
                <div style="font-size:14px;font-weight:600;margin-bottom:6px">正在加载 ${c(e?.alias||"Muse")} 手机空间…</div>
                <div style="font-size:12px;color:var(--text-muted)">首次打开会同步该账号的 Muse 手机网页，约需 2–3 秒</div>
              </div>`}
        <div id="mobile-mirror-busy" class="space-mirror-progress" style="display:${me?"block":"none"}">
          <div class="space-mirror-progress-bar"></div>
        </div>
      </div>
      ${V()}
      ${Y()}
    `}if(B&&B.accountId===o){const r=B,p=r.tabs??[],h=r.items??[],a=r.actions??[],u=r.messages??[],d=(r.spaceHtml||"").trim(),v=/<(?:img|svg|table|canvas|h1|h2|h3|article|section|button)/i.test(d),k=typeof r.visibleTextLen=="number"?r.visibleTextLen:d.replace(/<[^>]+>/g,"").trim().length,L=d.length>=40&&(k>=10||v||!!r.spaceIsFullDoc),C=Me(r.snapshotDataUrl),E=!!C,$=r.diag?`来源: ${r.diag.source||"main"} · 子帧: ${r.diag.childFrames??0}/${r.diag.iframeCount??0}`:"";return`
      <header class="app-header">
        ${P()}
        <div class="header-main-row">
          <div class="header-left">
            <button class="icon-btn" id="btn-back-spaces-list" aria-label="返回空间列表">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <div style="min-width:0">
              <div class="header-title">${c(r.title)}</div>
              <div class="header-sub">${c(e?.alias||"Muse")} · 空间</div>
            </div>
          </div>
          <div class="header-actions">
            ${r.hasComposer||u.length>0?'<button class="btn sm primary" id="btn-space-open-chat">💬 对话</button>':""}
            <button class="icon-btn" id="btn-refresh-space-detail" title="刷新空间" aria-label="刷新空间">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
          </div>
        </div>
      </header>
      ${L?`<div class="space-full-wrap">
              <iframe id="space-live-iframe" class="space-full-iframe" sandbox="allow-scripts"></iframe>
              ${F||H?'<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>':""}
            </div>`:E?`<div class="space-full-wrap" style="overflow-y:auto;-webkit-overflow-scrolling:touch">
                <div class="space-snap-stage" id="space-mirror-stage" style="width:100%">
                  <img class="space-mirror-img" id="space-mirror-img" src="${c(C)}" alt="${c(r.title)}" draggable="false" />
                </div>
                ${F||H?'<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>':""}
              </div>`:`<main class="main-scroll">
                ${p.length>0?`<div class="sub-tabs">
                        ${p.map(y=>`<button class="sub-tab ${y.active?"active":""}" data-open-space-href="${c(y.href||"")}" data-open-space-label="${c(y.label)}">${c(y.label)}</button>`).join("")}
                      </div>`:""}
                ${a.length>0?`<div class="action-pills">
                        ${a.slice(0,6).map(y=>`<button class="chip" data-space-action="${c(y.label)}">${c(y.label)}</button>`).join("")}
                      </div>`:""}
                ${h.length>0?`<div class="spaces-list" style="margin-bottom:12px">
                        ${h.map(y=>`
                          <button class="space-card" data-open-space-href="${c(y.href||"")}" data-open-space-label="${c(y.title)}">
                            <div class="space-card-meta">
                              <div class="space-card-title">${c(y.title)}</div>
                              ${y.subtitle?`<div class="space-card-sub">${c(y.subtitle)}</div>`:""}
                            </div>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>
                          </button>
                        `).join("")}
                      </div>`:""}
                <div class="card">
                  <h2>${c(r.title)}</h2>
                  <p style="margin-bottom:10px">空间内容正在电脑端加载，点击下方重新同步，或先在电脑端打开该空间。</p>
                  ${$?`<p style="font-size:11px;color:var(--text-muted);margin-bottom:10px">${c($)}</p>`:""}
                  <div style="display:flex;gap:8px">
                    <button class="btn primary sm" id="btn-refresh-space-empty" style="flex:1">↻ 重新同步</button>
                    <button class="btn sm" id="btn-spaces-focus-desktop" style="flex:1">🖥️ 电脑端显示</button>
                  </div>
                </div>
              </main>`}
      ${V()}
      ${Y()}
    `}const t=o?Ce.get(o):null,s=o?ke.get(o)?.spaces??[]:[],n=t?.items&&t.items.length>0?t.items.filter(r=>!r.isToggle&&r.title&&r.title.length>=2).slice(0,24).map((r,p)=>({id:r.href||`sp_item_${p}`,title:r.title,preview:r.subtitle||"",href:r.href||""})):[],i=(t?.spaces&&t.spaces.length>0?t.spaces:s.length>0?s:n)??[],l=t?.newSpaceLabel||"";return`
    <header class="app-header">
      ${P()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e?.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(ie(e?.alias||"M"))}</div>
            ${e?`<span class="sw-status-dot ${ye(e)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">空间 · ${c(e?.alias||"Muse")}</span>
              <svg class="header-chevron ${M?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub">${i.length>0?`共 ${i.length} 个空间 · 点击同步网页`:"同步当前账号的 Muse 空间"}</div>
          </div>
        </button>
        <div class="header-actions">
          ${l?`<button class="btn sm" id="btn-new-space" data-new-space-label="${c(l)}">+ 新建</button>`:""}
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
                  <button class="space-card" data-open-space-href="${c(r.href||"")}" data-open-space-label="${c(r.title)}">
                    <div class="thread-ico">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/></svg>
                      ${r.unread?'<span class="unread-dot" style="top:-2px;right:-2px"></span>':""}
                    </div>
                    <div class="space-card-meta">
                      <div class="space-card-title">${c(r.title)}</div>
                      ${r.preview?`<div class="space-card-sub">${c(r.preview)}</div>`:""}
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
    ${V()}
    ${Y()}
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
    ${V()}
    ${Y()}
  `}function jt(e){const t=ve.get(e)||S?.groups.find(i=>i.id===e),s=dt(t);be=s.fp;const n=t?.members??[];return`
    <header class="app-header">
      ${P()}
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
      ${ut()}
      <div class="composer-pill">
        <button class="composer-inline-btn voice-wave-btn ${$e==="group-input"?"listening":""}" id="btn-voice-group" type="button" title="语音转文字输入" aria-label="语音输入">
          ${Fe}
        </button>
        <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
        <button id="btn-send-group" class="send-btn" ${Z?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${V()}
    ${Y()}
  `}function Ht(){const e=o?S?.accounts.find(p=>p.id===o):null,t=e?.quotaDetail,s=e?Ae(e):null,n=Pe.get(`${o||""}:settings`),i=n?.tabs??[],l=n?.items??[],r=n?.actions??[];return`
    <header class="app-header">
      ${P()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e?.avatarUrl?`<img src="${c(e.avatarUrl)}" alt="" />`:c(ie(e?.alias||"M"))}</div>
            ${e?`<span class="sw-status-dot ${ye(e)}"></span>`:""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${c(e?.alias||"Muse")} · 账号设置</span>
              <svg class="header-chevron ${M?"open":""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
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
                ${i.map(p=>`<button class="sub-tab ${p.active?"active":""}" data-open-settings-href="${c(p.href||"")}" data-open-settings-label="${c(p.label)}">${c(p.label)}</button>`).join("")}
              </div>`:""}
        ${r.length>0?`<div class="action-pills">
                ${r.slice(0,6).map(p=>`<button class="chip" data-open-settings-label="${c(p.label)}">${c(p.label)}</button>`).join("")}
              </div>`:""}
        ${H&&!n?`<div class="skeleton-wrap">
                <div class="skel-bubble" style="width:100%;height:54px"></div>
                <div class="skel-bubble" style="width:100%;height:54px"></div>
              </div>`:l.length>0?`<div class="spaces-list">
                  ${l.slice(0,20).map(p=>`
                    <button class="space-card" data-open-settings-href="${c(p.href||"")}" data-open-settings-label="${c(p.title)}">
                      <div class="space-card-meta">
                        <div class="space-card-title">${c(p.title)}</div>
                        ${p.subtitle?`<div class="space-card-sub">${c(p.subtitle)}</div>`:""}
                      </div>
                      ${p.isToggle?`<span class="badge ${p.checked?"ok":""}">${p.checked?"已开启":"已关闭"}</span>`:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>'}
                    </button>
                  `).join("")}
                </div>`:n?.summaryText?`<div class="summary-pre">${c(n.summaryText)}</div>`:'<p style="margin-bottom:0">暂未读取到该账号的网页设置项，请点右上角 ↻ 重试或点上方「电脑端显示」直接查看。</p>'}
      </div>
    </main>
    ${V()}
    ${Y()}
  `}function Ot(){const e=m?.config;return`
    <header class="app-header">
      ${P()}
      <div class="header-main-row">
        <div class="header-left">
          <button class="icon-btn" id="btn-back-from-relay" aria-label="返回">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <div>
            <div class="header-title">Muse Relay 互联设置</div>
            <div class="header-sub">${c(T.hostOnline?"电脑端在线":T.error||"等待连接")}</div>
          </div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>手机互联连接状态</h2>
        <div class="kv-row"><span>连接方式</span><span>${e?.mode==="relay"?"公网端到端加密 Relay":"局域网 / Tailscale 直连"}</span></div>
        <div class="kv-row"><span>目标地址</span><span>${c(e?.mode==="relay"?e.relayUrl:e?.hostUrl||"-")}</span></div>
        <div class="kv-row"><span>电脑端主机</span><span>${c(S?.hostName||"-")} (${c(S?.platform||"-")})</span></div>
        <div class="kv-row"><span>桌面端版本</span><span>${S?.appVersion?`v${c(S.appVersion)}`:"-"}</span></div>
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
    ${V()}
    ${Y()}
  `}function Ge(e){if(b!=="account_chat"||o!==e)return!1;const t=S?.accounts.find(h=>h.id===e),s=document.getElementById("chat-messages-scroll");if(!t||!s)return!1;const n=ct(t);if(n.fp===j||Array.from(s.querySelectorAll("audio, video")).some(h=>!h.paused&&!h.ended))return!0;const l=s.scrollHeight-s.scrollTop-s.clientHeight<120;j=n.fp,s.innerHTML=n.html,gt(),l&&(s.scrollTop=s.scrollHeight);const r=document.getElementById("chat-header-sub");if(r){const h=Ae(t);r.textContent=n.isWorking?"Muse 正在回复…":`${h.label}${T.latencyMs!=null?` · ${T.latencyMs}ms`:""}`}const p=document.getElementById("approval-banner-slot");return p&&(p.innerHTML=lt(n.needsApproval,n.approvalDetail),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Te("allow")),document.getElementById("btn-deny-pending")?.addEventListener("click",()=>void Te("deny"))),document.getElementById("btn-stop-generation")?.addEventListener("click",()=>void mt()),ht(s),pt(s),!0}function qt(e){if(b!=="group_chat"||_!==e)return!1;const t=document.getElementById("chat-messages-scroll");if(!t)return!1;const s=ve.get(e)||S?.groups.find(l=>l.id===e),n=dt(s);if(n.fp===be)return!0;const i=t.scrollHeight-t.scrollTop-t.clientHeight<120;return be=n.fp,t.innerHTML=n.html,i&&(t.scrollTop=t.scrollHeight),!0}let Ze="";function g(e=!1){const t=document.getElementById("app");if(!t)return;const n=document.activeElement?.id||"",i=["chat-input","group-input","pair-url-input"],l=new Map;for(const h of i){const a=document.getElementById(h);a&&a.value&&l.set(h,a.value)}let r="";if(m?b==="group_chat"&&_?r=jt(_):b==="groups"?r=Ut():b==="spaces"?(ae(),r=_t()):b==="account_settings"?(ae(),r=Ht()):b==="relay_settings"?r=Ot():(ae(),r=Ct(o)):r=Tt(),r===Ze){if(e){const h=document.getElementById("chat-messages-scroll");h&&(h.scrollTop=h.scrollHeight)}return}Ze=r,t.innerHTML=r;for(const[h,a]of l){const u=document.getElementById(h);u&&(u.value=a,u instanceof HTMLTextAreaElement&&X(u),h===n&&u.focus())}const p=document.getElementById("chat-messages-scroll");p&&e&&(p.scrollTop=p.scrollHeight),Nt()}async function G(e=!0){if(m)try{const t=o,s=await m.rpc("relay.snapshot"),n=JSON.stringify({a:s.accounts.map(l=>[l.id,l.alias,l.authState,l.botState,l.quotaPercent,l.quotaText]),g:s.groups.map(l=>[l.id,l.messageCount])});S=s,ae();const i=!t&&!!o;i||!M&&n!==te&&b!=="account_chat"?(te=n,g(i)):n!==te&&(te=n,o&&!Ge(o)&&!M&&g(!1)),b==="account_chat"&&o&&(!O.has(o)||o!==t)&&U(o,!0)}catch(t){e||f(t instanceof Error?t.message:"刷新失败")}}async function U(e,t=!0){if(m)try{const s=O.has(e),n=await m.rpc("relay.getChat",{accountId:e});if(O.set(e,n),b==="account_chat"&&o===e){if(!Ge(e))g(!s);else if(!s){const i=document.getElementById("chat-messages-scroll");i&&(i.scrollTop=i.scrollHeight)}}}catch(s){t||f(s instanceof Error?s.message:"读取对话失败")}}async function Se(e,t=!0){if(m)try{const s=ve.has(e),n=await m.rpc("relay.getGroup",{groupId:e});ve.set(e,n),b==="group_chat"&&_===e&&(qt(e)||g(!s))}catch(s){t||f(s instanceof Error?s.message:"读取群聊失败")}}function Rt(){je&&window.clearInterval(je);let e=0;je=window.setInterval(()=>{!m||document.hidden||(e+=1,b==="account_chat"&&o?(U(o,!0),e%4===0&&G(!0)):b==="spaces"&&o&&ce!==!1&&!me&&!pe?e%2===0&&N(o,"refresh",void 0,!0):b==="group_chat"&&_?Se(_,!0):G(!0))},2400)}async function De(e){nt(),m?.destroy(),m=new Et(e,t=>{T=t;const s=document.getElementById("brand-status-text"),n=document.getElementById("btn-open-relay-settings");if(s&&n){const i=t.hostOnline?`${e.mode==="relay"?"E2EE":"LAN"}${t.latencyMs!=null?` · ${t.latencyMs}ms`:""}`:t.error?"重连中":"连接中";s.textContent=i;const l=n.querySelector(".conn-dot");l&&(l.className=`conn-dot ${de()}`)}else{const i=document.querySelector(".conn-dot");i&&(i.className=`conn-dot ${de()}`)}}),g(!1),await m.connect(),e.mode==="relay"?window.setTimeout(()=>void G(!0),450):await G(!1),Rt()}function He(e){if(W(),o=e,Lt(e),M=!1,A=!1,ne=!1,D=[],Q=null,Le(),b==="spaces"){g(!1),ce!==!1?N(e,"openSpaces"):we(e,!1);return}if(b==="account_settings"){g(!1),fe(e,"settings",!1,{targetBucket:"settings"});return}b="account_chat",j="",g(!0),U(e,!1)}async function N(e,t,s,n=!1){if(!m||n&&(me||pe))return;ue&&(window.clearTimeout(ue),ue=null);const i=++re,l=r=>{me=r;const p=document.getElementById("mobile-mirror-busy");p&&(p.style.display=r?"block":"none")};pe=!0,n||l(!0);try{const r=Ee.get(e),p=t==="openSpaces"||t==="reload"?18e3:11e3,h=await m.rpc("relay.mobileMirror",{accountId:e,action:t,rx:s?.rx,ry:s?.ry,deltaY:s?.deltaY,lastHash:t==="refresh"?r?.frameHash:void 0},p);if(ce=!0,n&&i<re)return;if(h.unchanged&&r){Ee.set(e,{...r,title:h.title||r.title,url:h.url||r.url});return}const a=!!r?.snapshotDataUrl,u=h.snapshotDataUrl?h:{...h,snapshotDataUrl:r?.snapshotDataUrl,frameHash:h.frameHash||r?.frameHash};if(Ee.set(e,u),!n&&i===re&&l(!1),b==="spaces"&&o===e){const d=document.getElementById("mobile-mirror-img"),v=Me(u.snapshotDataUrl);d&&a&&v?(d.style.transition="",d.style.transform="",d.src=v):g(!1)}(t==="tap"||t==="openSpaces"||t==="back")&&(ue=window.setTimeout(()=>{ue=null,b==="spaces"&&o===e&&!me&&!pe&&N(e,"refresh",void 0,!0)},950))}catch(r){const p=r instanceof Error?r.message:String(r);/未知 Relay 指令|unknown/i.test(p)?(ce=!1,b==="spaces"&&o===e&&(i===re&&l(!1),g(!1),we(e,!1))):!n&&i===re&&f(p||"空间同步超时，请重试")}finally{i===re&&(pe=!1,n||l(!1))}}async function Qe(e,t=!0){if(m){qe=!0,A&&g(!1);try{const s=await m.rpc("relay.listThreads",{accountId:e},18e3);ke.set(e,s),Array.isArray(s.spaces)&&s.spaces.length>0&&Ce.set(e,{accountId:e,title:"空间",url:s.url,spaces:s.spaces,navTabs:s.navTabs,newSpaceLabel:s.newSpaceLabel})}catch(s){t||f(s instanceof Error?s.message:"同步旁聊列表失败")}finally{qe=!1,(A||b==="account_chat")&&g(!1)}}}async function we(e,t=!0){if(m){H=!0,b==="spaces"&&g(!1);try{const s=await m.rpc("relay.listSpaces",{accountId:e},2e4);Ce.set(e,s)}catch(s){t||f(s instanceof Error?s.message:"同步空间列表失败")}finally{H=!1,b==="spaces"&&g(!1)}}}async function oe(e,t){if(!m||!o)return;const s=o,n=++he;le+=1,F=!1,H=!0,ge="native",f(t?`正在打开「${t}」…`:"正在同步当前空间…",1600),B&&g(!1);try{const i=await m.rpc("relay.openSpace",{accountId:s,href:e||void 0,label:t||void 0,wantSnapshot:!1},3e4);if(n!==he||o!==s||b!=="spaces")return;B=i,i.messages&&i.messages.length>0&&O.set(s,{accountId:s,title:i.title,url:i.url,isGenerating:!!i.isGenerating,hasPendingApproval:!1,messages:i.messages})}catch(i){n===he&&f(i instanceof Error?i.message:"打开空间失败")}finally{n===he&&(H=!1,g(!1))}}async function ee(e,t){if(!m||!o||!B||F)return;const s=o,n=++le,i=B.title,l=B.cropRect||void 0;F=!0,g(!1);try{const r=await m.rpc("relay.interactSpace",{accountId:s,action:e,title:i,cropRect:l,rx:t?.rx,ry:t?.ry,deltaY:t?.deltaY,actId:t?.actId,label:t?.label,wantSnapshot:t?.wantSnapshot??(ge==="snapshot"||e==="snapshot")},26e3);if(n!==le||o!==s||b!=="spaces")return;B=r,r.messages&&r.messages.length>0&&O.set(s,{accountId:s,title:r.title,url:r.url,isGenerating:!!r.isGenerating,hasPendingApproval:!1,messages:r.messages})}catch(r){n===le&&f(r instanceof Error?r.message:"同步网页操作失败")}finally{n===le&&(F=!1,g(!1))}}async function Oe(e,t){if(!m||!o)return;const s=o;A=!1,b="account_chat",f(`正在切换到「${t||"会话"}」…`,1400),g(!1);try{const n=await m.rpc("relay.selectThread",{accountId:s,href:e||void 0,label:t||void 0},22e3);O.set(s,n),j="",o===s&&b==="account_chat"&&g(!0)}catch(n){f(n instanceof Error?n.message:"切换旁聊失败")}}async function fe(e,t,s=!0,n){if(m){H=!0,(b==="spaces"||b==="account_settings")&&g(!1);try{const i=await m.rpc("relay.navigateSection",{accountId:e,section:t,url:n?.url,clickLabel:n?.clickLabel},22e3),l=n?.targetBucket??(t==="settings"||b==="account_settings"?"settings":"spaces");Pe.set(`${e}:${l}`,i)}catch(i){s||f(i instanceof Error?i.message:"读取页面失败")}finally{H=!1,g(!1)}}}function R(e){if(W(),M=!1,A=!1,ne=!1,Q=null,e==="groups"){b="groups",_=null,g(!1),G(!0);return}if(e==="spaces"){ae(),Le(),b="spaces",g(!1),o&&(ce!==!1?N(o,"openSpaces"):we(o,!1));return}if(e==="account_settings"){ae(),b="account_settings",g(!1),o&&fe(o,"settings",!1,{targetBucket:"settings"});return}if(e==="relay_settings"){b="relay_settings",g(!1);return}if(ae(),b="account_chat",j="",g(!0),o){const t=o;m?.rpc("relay.navigateSection",{accountId:t,section:"chat"}).catch(()=>{}),U(t,!0)}}const Fe='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><circle cx="8.2" cy="12" r="0.9" fill="currentColor" stroke="none"/><path d="M11 9.6a3.4 3.4 0 0 1 0 4.8"/><path d="M13.8 7.6a6.2 6.2 0 0 1 0 8.8"/></svg>';let se=null,$e=null;function W(){if(se){const e=se;se=null;try{e.onresult=null,e.onerror=null,e.onend=null,e.stop()}catch{}}$e=null,document.querySelectorAll(".voice-wave-btn.listening").forEach(e=>e.classList.remove("listening"))}function et(e,t){if($e===e){W();return}W();const s=window.SpeechRecognition||window.webkitSpeechRecognition;if(!s){f("当前浏览器暂不支持网页语音识别，可直接点键盘上的语音键输入",2600);return}const n=document.getElementById(e);if(!n)return;const i=n.value;try{const l=new s;l.lang=navigator.language||"zh-CN",l.interimResults=!0,l.continuous=!1,se=l,$e=e,t.classList.add("listening"),f("正在聆听，请说话…",1800),l.onresult=r=>{if(se!==l)return;let p="";for(let a=0;a<r.results.length;a++)p+=r.results[a][0]?.transcript||"";const h=document.getElementById(e);h&&p&&(h.value=i?`${i}${i.endsWith(" ")?"":" "}${p}`:p,h.style.height="auto",h.style.height=`${Math.min(h.scrollHeight,118)}px`)},l.onerror=r=>{se===l&&(W(),r?.error&&r.error!=="aborted"&&r.error!=="no-speech"&&f("语音识别未授权或失败，请检查麦克风权限",2400))},l.onend=()=>{se===l&&W()},l.start()}catch{W(),f("无法启动语音输入，请检查浏览器麦克风权限",2400)}}function pt(e){e.querySelectorAll("[data-relay-option]").forEach(t=>{t.dataset.optBound!=="1"&&(t.dataset.optBound="1",t.addEventListener("click",()=>{const s=(t.dataset.relayOption||"").trim();if(!s||!o||!m)return;const n=Array.from((t.closest(".msg-options")||t.parentElement||document).querySelectorAll("[data-relay-option]"));n.forEach(l=>{l.disabled=!0}),t.classList.add("picked");const i=o;(async()=>{try{await m.rpc("relay.clickOption",{accountId:i,label:s}),f(`已选择：${s}`),window.setTimeout(()=>o===i&&void U(i,!0),850)}catch(l){n.forEach(r=>{r.disabled=!1}),t.classList.remove("picked"),f(l instanceof Error?l.message:"选项点击失败",2400)}})()}))}),e.querySelectorAll("[data-relay-open-space-title]").forEach(t=>{t.dataset.spBound!=="1"&&(t.dataset.spBound="1",t.addEventListener("click",()=>{const s=(t.dataset.relayOpenSpaceHref||"").trim(),n=(t.dataset.relayOpenSpaceTitle||"Space").trim();o&&(b="spaces",g(),oe(s,n))}))})}function ht(e){e.querySelectorAll(".msg-img").forEach(t=>{t.addEventListener("click",()=>{const s=Re(t.getAttribute("src"));s&&(Q=s,g(!1))})})}async function Te(e="allow"){if(!(!o||!m))try{const t=await m.rpc("relay.approvePending",{accountId:o,decision:e});f(e==="deny"?t?.denied?"已拒绝本次授权":"已发送拒绝指令":t?.approved?"已允许本次授权":"已发送允许指令"),window.setTimeout(()=>o&&void U(o,!0),900)}catch(t){f(t instanceof Error?t.message:"授权操作失败")}}async function mt(){if(!o||!m)return;const e=o;try{await m.rpc("relay.stopGeneration",{accountId:e}),f("已发送停止指令"),window.setTimeout(()=>o===e&&void U(e,!0),600)}catch(t){f(t instanceof Error?t.message:"停止失败")}}async function Dt(){if(!o||!m)return;const e=o,t=document.getElementById("btn-load-earlier");t&&(t.disabled=!0,t.textContent="正在加载更早历史…");try{const s=await m.rpc("relay.loadEarlierChat",{accountId:e},2e4);O.set(e,s),b==="account_chat"&&o===e&&(j="",Ge(e))}catch(s){f(s instanceof Error?s.message:"加载更早历史失败"),t&&(t.disabled=!1,t.textContent="↑ 加载更早历史")}}function gt(){document.getElementById("btn-load-earlier")?.addEventListener("click",()=>void Dt()),document.getElementById("btn-sync-history-empty")?.addEventListener("click",()=>{o&&(f("正在同步当前账号历史记录…",1600),j="",U(o,!1))})}function Nt(){gt(),document.getElementById("btn-pair-submit")?.addEventListener("click",()=>{const a=document.getElementById("pair-url-input")?.value||"",u=st(a,window.location.origin);if(!u){/^wss?:\/\//i.test(a.trim())||a.includes(".workers.dev")?f("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴",4e3):f("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接",3200);return}at(u),De(u),f("配对成功，正在连接电脑端…")}),document.querySelectorAll("[data-open-switcher]").forEach(a=>{a.addEventListener("click",()=>{A=!1,M=!M,g(!1)})}),document.getElementById("btn-open-threads")?.addEventListener("click",()=>{M=!1,A=!A,g(!1),A&&o&&Qe(o,!1)}),document.getElementById("threads-backdrop")?.addEventListener("click",()=>{A=!1,g(!1)}),document.getElementById("btn-close-threads")?.addEventListener("click",()=>{A=!1,g(!1)}),document.getElementById("btn-drawer-refresh-threads")?.addEventListener("click",()=>{o&&Qe(o,!1)}),document.getElementById("btn-open-relay-settings")?.addEventListener("click",()=>{R("relay_settings")}),document.getElementById("btn-back-from-relay")?.addEventListener("click",()=>{R("account_chat")}),document.getElementById("btn-drawer-new-chat")?.addEventListener("click",async a=>{if(!o||!m)return;const u=a.currentTarget?.dataset.newSideLabel||"";A=!1;try{u?(await Oe("",u),f("已发起新旁聊")):(await m.rpc("relay.newChat",{accountId:o}),O.delete(o),xe.delete(o),j="",f("已开启新对话"),g(!0),window.setTimeout(()=>o&&void U(o,!0),1200))}catch(d){f(d instanceof Error?d.message:"开启新对话失败")}}),document.querySelectorAll("[data-select-thread-idx]").forEach(a=>{a.addEventListener("click",()=>{Oe(a.dataset.threadHref||"",a.dataset.threadLabel||"")})}),document.querySelectorAll("[data-open-muse-nav-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!o)return;const u=a.dataset.openMuseNavHref||"",d=a.dataset.openMuseNavLabel||"";A=!1,/spaces|空间/i.test(u+" "+d)?R("spaces"):/settings|设置/i.test(u+" "+d)?R("account_settings"):(b="spaces",g(!1),await fe(o,"openItem",!1,{url:u,clickLabel:d,targetBucket:"spaces"}))})}),document.getElementById("btn-drawer-go-main")?.addEventListener("click",()=>{Oe("https://muse.ai/","主对话")}),document.getElementById("btn-drawer-go-spaces")?.addEventListener("click",()=>R("spaces")),document.getElementById("btn-drawer-go-acc-settings")?.addEventListener("click",()=>R("account_settings")),document.querySelectorAll("[data-nav-tab]").forEach(a=>{a.addEventListener("click",()=>{const u=a.dataset.navTab;u&&R(u)})}),document.getElementById("btn-refresh-spaces")?.addEventListener("click",()=>{o&&we(o,!1)}),document.getElementById("btn-spaces-reload")?.addEventListener("click",()=>{o&&we(o,!1)}),document.getElementById("btn-spaces-live-current")?.addEventListener("click",()=>{oe("","")}),document.getElementById("btn-new-space")?.addEventListener("click",a=>{const u=a.currentTarget?.dataset.newSpaceLabel||"新建空间";oe("",u)}),document.getElementById("btn-back-spaces-list")?.addEventListener("click",()=>{Le(),g(!1)}),document.getElementById("btn-refresh-space-detail")?.addEventListener("click",()=>{B&&ee("refresh")}),document.getElementById("btn-refresh-space-empty")?.addEventListener("click",()=>{B&&oe(B.url||"",B.title||"")}),document.getElementById("btn-toggle-space-view")?.addEventListener("click",()=>{B&&(ge==="snapshot"?(ge="native",g(!1)):(ge="snapshot",B.snapshotDataUrl?g(!1):ee("snapshot",{wantSnapshot:!0})))}),document.getElementById("btn-mirror-back")?.addEventListener("click",()=>{o&&N(o,"back")}),document.getElementById("btn-mirror-refresh")?.addEventListener("click",()=>{o&&N(o,"reload")});const e=document.getElementById("mobile-mirror-stage");if(e){let a=0,u=0,d=!1,v=0;const k=($,y)=>{const x=(document.getElementById("mobile-mirror-img")||e).getBoundingClientRect();return x.width<20||x.height<20?null:{rx:Math.max(0,Math.min(1,($-x.left)/x.width)),ry:Math.max(0,Math.min(1,(y-x.top)/x.height)),rect:x}},L=($,y)=>{const I=e.getBoundingClientRect(),x=document.createElement("span");x.className="space-tap-dot",x.style.left=`${$-I.left}px`,x.style.top=`${y-I.top}px`,e.appendChild(x),window.setTimeout(()=>x.remove(),420)};e.addEventListener("touchstart",$=>{if($.touches.length!==1)return;d=!0,a=$.touches[0].clientX,u=$.touches[0].clientY;const y=document.getElementById("mobile-mirror-img");y&&(y.style.transition="none")},{passive:!0}),e.addEventListener("touchmove",$=>{if(!d||$.touches.length!==1)return;$.preventDefault();const y=$.touches[0].clientY-u,I=$.touches[0].clientX-a;if(Math.abs(y)>8&&Math.abs(y)>=Math.abs(I)){const x=document.getElementById("mobile-mirror-img");if(x){const z=Math.max(-68,Math.min(68,Math.round(y*.35)));x.style.transform=`translateY(${z}px)`}}},{passive:!1}),e.addEventListener("touchend",$=>{if(!d||!o)return;d=!1,v=Date.now();const y=document.getElementById("mobile-mirror-img"),I=$.changedTouches[0];if(!I){y&&(y.style.transition="transform 160ms ease",y.style.transform="");return}const x=I.clientX-a,z=I.clientY-u,K=k(I.clientX,I.clientY);if(!K){y&&(y.style.transition="transform 160ms ease",y.style.transform="");return}if(Math.abs(z)>=20&&Math.abs(z)>=Math.abs(x)){const _e=Math.round(-z*1.8);y&&(y.style.transition="transform 180ms ease",y.style.transform=""),N(o,"scroll",{rx:K.rx,ry:K.ry,deltaY:_e})}else y&&(y.style.transition="transform 120ms ease",y.style.transform=""),Math.hypot(x,z)<18&&(L(I.clientX,I.clientY),N(o,"tap",{rx:K.rx,ry:K.ry}))}),e.addEventListener("click",$=>{if(Date.now()-v<500||!o)return;const y=k($.clientX,$.clientY);y&&(L($.clientX,$.clientY),N(o,"tap",{rx:y.rx,ry:y.ry}))});let C=null,E=0;e.addEventListener("wheel",$=>{if($.preventDefault(),!o)return;E+=$.deltaY;const y=k($.clientX,$.clientY)||{rx:.5,ry:.5};C&&window.clearTimeout(C),C=window.setTimeout(()=>{const I=Math.round(E);E=0,o&&Math.abs(I)>=10&&N(o,"scroll",{rx:y.rx,ry:y.ry,deltaY:I})},120)},{passive:!1})}const t=document.getElementById("space-live-iframe");t&&B&&B.spaceHtml&&(t.srcdoc=At(B)),document.getElementById("btn-space-snap-refresh")?.addEventListener("click",()=>{ee("snapshot",{wantSnapshot:!0})}),document.getElementById("btn-space-scroll-up")?.addEventListener("click",()=>{ee("scroll",{deltaY:-440,wantSnapshot:!0})}),document.getElementById("btn-space-scroll-down")?.addEventListener("click",()=>{ee("scroll",{deltaY:440,wantSnapshot:!0})}),document.getElementById("space-mirror-stage")?.addEventListener("click",a=>{if(F)return;const u=a.currentTarget,d=document.getElementById("space-mirror-img");if(!u||!d)return;const v=d.getBoundingClientRect();if(v.width<20||v.height<20)return;const k=Math.max(0,Math.min(1,(a.clientX-v.left)/v.width)),L=Math.max(0,Math.min(1,(a.clientY-v.top)/v.height)),C=document.createElement("span");C.className="space-tap-dot",C.style.left=`${k*100}%`,C.style.top=`${L*100}%`,u.appendChild(C),window.setTimeout(()=>C.remove(),480),ee("tap",{rx:k,ry:L,wantSnapshot:!0})}),document.getElementById("btn-space-open-chat")?.addEventListener("click",()=>{b="account_chat",j="",g(!0),o&&U(o,!0)}),document.getElementById("btn-spaces-focus-desktop")?.addEventListener("click",async()=>{if(!(!o||!m))try{await m.rpc("relay.navigateSection",{accountId:o,section:"focusDesktop"}),f("已在电脑端切到该账号前台")}catch(a){f(a instanceof Error?a.message:"切到电脑端前台失败")}}),document.querySelectorAll("[data-open-space-label]").forEach(a=>{a.addEventListener("click",()=>{oe(a.dataset.openSpaceHref||"",a.dataset.openSpaceLabel||"")})}),document.querySelectorAll("[data-space-action]").forEach(a=>{a.addEventListener("click",()=>{oe("",a.dataset.spaceAction||"")})}),document.getElementById("btn-set-refresh-quota")?.addEventListener("click",async()=>{f("正在同步全部账号额度…",1400);try{await m?.rpc("relay.refreshQuota",{})}catch{}te="",await G(!1),g(!1)}),document.getElementById("btn-set-reload-web")?.addEventListener("click",async()=>{if(!(!o||!m)){f("正在刷新该账号的 Muse 网页…",1500);try{await m.rpc("relay.navigateSection",{accountId:o,section:"reload"}),f("网页已刷新")}catch(a){f(a instanceof Error?a.message:"刷新网页失败")}}}),document.getElementById("btn-set-open-muse-settings")?.addEventListener("click",()=>{o&&(f("正在同步该账号的 Muse 网页设置…",1500),fe(o,"settings",!1,{targetBucket:"settings"}))}),document.getElementById("btn-set-focus-desktop")?.addEventListener("click",async()=>{if(!(!o||!m))try{await m.rpc("relay.navigateSection",{accountId:o,section:"focusDesktop"}),f("已在电脑端切到该账号前台")}catch(a){f(a instanceof Error?a.message:"切到电脑端前台失败")}}),document.getElementById("btn-set-go-chat")?.addEventListener("click",()=>R("account_chat")),document.querySelectorAll("[data-open-settings-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!o)return;const u=a.dataset.openSettingsHref||"",d=a.dataset.openSettingsLabel||"";f(`正在同步「${d}」…`,1400),await fe(o,"openItem",!1,{url:u,clickLabel:d,targetBucket:"settings"})})}),document.getElementById("switcher-backdrop")?.addEventListener("click",()=>{M=!1,g(!1)}),document.getElementById("btn-close-sheet")?.addEventListener("click",()=>{M=!1,g(!1)}),document.querySelectorAll("[data-switch-account]").forEach(a=>{a.addEventListener("click",()=>{const u=a.dataset.switchAccount;u&&He(u)})}),document.getElementById("btn-sw-refresh")?.addEventListener("click",async()=>{f("正在同步全部账号状态…",1200);try{await m?.rpc("relay.refreshQuota",{})}catch{}te="",await G(!1),g(!1)}),document.getElementById("btn-sw-best")?.addEventListener("click",async()=>{if(m){M=!1,g(!1);try{const a=await m.rpc("relay.switchBest",{handoff:!1});a?.accountId&&(f(`已切至最充裕号：${a.alias||""}`),He(a.accountId))}catch(a){f(a instanceof Error?a.message:"切换失败"),g(!1)}}}),document.getElementById("btn-sw-acc-settings")?.addEventListener("click",()=>R("account_settings")),document.getElementById("btn-sw-relay-conn")?.addEventListener("click",()=>R("relay_settings")),document.getElementById("btn-refresh-snapshot")?.addEventListener("click",async()=>{f("正在同步电脑端状态…",1200),te="",await G(!1),g(!1)}),document.querySelectorAll("[data-open-group]").forEach(a=>{a.addEventListener("click",()=>{const u=a.dataset.openGroup;u&&(_=u,b="group_chat",be="",g(!0),Se(u,!1))})}),document.getElementById("btn-back-groups")?.addEventListener("click",()=>{_=null,b="groups",g(!1),G(!0)}),document.getElementById("btn-refresh-chat")?.addEventListener("click",()=>{o&&(j="",U(o,!1))}),document.getElementById("btn-refresh-group")?.addEventListener("click",()=>{_&&(be="",Se(_,!1))}),document.getElementById("btn-new-chat")?.addEventListener("click",async()=>{if(!(!o||!m))try{await m.rpc("relay.newChat",{accountId:o}),O.delete(o),xe.delete(o),j="",f("已开启新对话"),g(!0),window.setTimeout(()=>o&&void U(o,!0),1200)}catch(a){f(a instanceof Error?a.message:"开启新对话失败")}}),document.getElementById("btn-handoff-chat")?.addEventListener("click",async()=>{if(!(!o||!m)){f("正在提取上下文并切换最充裕号…");try{const a=await m.rpc("relay.switchBest",{currentAccountId:o,handoff:!0});a?.accountId&&(f(`已续聊切换至 ${a.alias||"最充裕号"}`),He(a.accountId))}catch(a){f(a instanceof Error?a.message:"跨号续聊失败")}}}),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Te("allow")),document.getElementById("btn-deny-pending")?.addEventListener("click",()=>void Te("deny")),document.getElementById("btn-stop-generation")?.addEventListener("click",()=>void mt()),document.getElementById("btn-voice-chat")?.addEventListener("click",a=>{et("chat-input",a.currentTarget)}),document.getElementById("btn-voice-group")?.addEventListener("click",a=>{et("group-input",a.currentTarget)});const s=document.getElementById("chat-messages-scroll");s&&(ht(s),pt(s)),document.getElementById("btn-close-lightbox")?.addEventListener("click",()=>{Q=null,g(!1)}),document.getElementById("img-lightbox")?.addEventListener("click",a=>{a.target===a.currentTarget&&(Q=null,g(!1))}),document.getElementById("btn-pick-photo")?.addEventListener("click",()=>{document.getElementById("chat-photo-input")?.click()}),document.getElementById("chat-photo-input")?.addEventListener("change",async a=>{const u=a.target,d=Array.from(u.files||[]).slice(0,2);u.value="";for(const v of d){if(D.length>=2)break;const k=await Bt(v);k&&D.push(k)}g(!1)}),document.querySelectorAll("[data-remove-photo]").forEach(a=>{a.addEventListener("click",()=>{const u=Number(a.dataset.removePhoto);Number.isInteger(u)&&u>=0&&u<D.length&&(D.splice(u,1),g(!1))})}),document.getElementById("btn-toggle-prompts")?.addEventListener("click",()=>{ne=!ne,g(!1)}),document.querySelectorAll("[data-quick-prompt]").forEach(a=>{a.addEventListener("click",()=>{const u=document.getElementById("chat-input");if(!u)return;u.value=a.dataset.quickPrompt||"",X(u),ne=!1,g(!1);const d=document.getElementById("chat-input");d&&(d.value=a.dataset.quickPrompt||"",X(d),d.focus())})}),document.querySelectorAll("[data-mention]").forEach(a=>{a.addEventListener("click",()=>{const u=document.getElementById("group-input");if(!u)return;const d=a.dataset.mention||"";u.value=u.value?`${u.value.trimEnd()} ${d}`:d,X(u),u.focus()})});const n=document.getElementById("chat-input");n?.addEventListener("input",()=>X(n));const i=document.getElementById("group-input");i?.addEventListener("input",()=>X(i));const l=document.getElementById("app"),r=a=>{l?.classList.toggle("kb-open",a)};n?.addEventListener("focus",()=>r(!0)),n?.addEventListener("blur",()=>window.setTimeout(()=>r(!1),120)),i?.addEventListener("focus",()=>r(!0)),i?.addEventListener("blur",()=>window.setTimeout(()=>r(!1),120));const p=async()=>{W();const a=document.getElementById("chat-input");if(!a||!o||!m||Z)return;const u=a.value.trim(),d=D.slice(0,2);if(!u&&d.length===0)return;const v=o;Z=!0,a.value="",D=[],X(a),xe.set(v,{text:u||"[图片]",atMs:Date.now()}),g(!0);const k=document.getElementById("btn-send-chat");k&&(k.disabled=!0);try{await m.rpc("relay.sendChat",d.length>0?{accountId:v,text:u,attachments:d}:{accountId:v,text:u},35e3),window.setTimeout(()=>o===v&&void U(v,!0),900)}catch(L){f(L instanceof Error?L.message:"发送失败")}finally{Z=!1;const L=document.getElementById("btn-send-chat");L&&(L.disabled=!1)}};document.getElementById("btn-send-chat")?.addEventListener("click",()=>void p()),n?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),p())});const h=async()=>{W();const a=document.getElementById("group-input");if(!a||!_||!m||Z)return;const u=a.value.trim();if(!u)return;const d=_;Z=!0,a.value="",X(a);const v=document.getElementById("btn-send-group");v&&(v.disabled=!0);try{await m.rpc("relay.sendGroup",{groupId:d,text:u},35e3),await Se(d,!0)}catch(k){f(k instanceof Error?k.message:"群聊发送失败")}finally{Z=!1;const k=document.getElementById("btn-send-group");k&&(k.disabled=!1)}};document.getElementById("btn-send-group")?.addEventListener("click",()=>void h()),i?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),h())}),document.getElementById("btn-copy-pair-url")?.addEventListener("click",async()=>{if(!m)return;const a=wt(m.config);try{await navigator.clipboard.writeText(a),f("已复制完整配对链接，可在 Safari 直接打开")}catch{f("请直接复制浏览器地址栏链接即可",2800)}}),document.getElementById("btn-reconnect")?.addEventListener("click",()=>{m&&(De(m.config),f("正在重新连接…"))}),document.getElementById("btn-unpair")?.addEventListener("click",()=>{m?.destroy(),m=null,S=null,O.clear(),ke.clear(),Ce.clear(),Le(),Pe.clear(),ve.clear(),o=null,_=null,M=!1,A=!1,D=[],Q=null,$t(),f("已解除配对"),g(!1)})}window.addEventListener("message",e=>{const t=document.getElementById("space-live-iframe");if(!t||!t.contentWindow||e.source!==t.contentWindow)return;const s=e.data;!s||s.type!=="__muse_phone_space_act__"||!Be||s.nonce!==Be||b!=="spaces"||!B||F||ee("clickAct",{actId:typeof s.actId=="string"?s.actId:"",label:typeof s.label=="string"?s.label:"",wantSnapshot:!1})});if("serviceWorker"in navigator&&window.location.protocol!=="file:"){let e=!1;navigator.serviceWorker.addEventListener("controllerchange",()=>{e||(e=!0,window.location.reload())}),window.addEventListener("load",()=>{navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).then(t=>{t.update().catch(()=>{}),document.addEventListener("visibilitychange",()=>{document.hidden||t.update().catch(()=>{})})}).catch(()=>{})})}const Pt=kt(),tt=Pt||bt();tt?De(tt):g(!1);
