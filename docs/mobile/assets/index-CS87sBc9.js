(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))n(i);new MutationObserver(i=>{for(const c of i)if(c.type==="childList")for(const r of c.addedNodes)r.tagName==="LINK"&&r.rel==="modulepreload"&&n(r)}).observe(document,{childList:!0,subtree:!0});function s(i){const c={};return i.integrity&&(c.integrity=i.integrity),i.referrerPolicy&&(c.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?c.credentials="include":i.crossOrigin==="anonymous"?c.credentials="omit":c.credentials="same-origin",c}function n(i){if(i.ep)return;i.ep=!0;const c=s(i);fetch(i.href,c)}})();const je="muse_mobile_relay_conn_v1";function rt(e){const t=e.length%4===0?"":"=".repeat(4-e.length%4),s=(e+t).replace(/-/g,"+").replace(/_/g,"/"),n=atob(s),i=new Uint8Array(n.length);for(let c=0;c<n.length;c++)i[c]=n.charCodeAt(c);return i}function qe(e){let t="";for(let s=0;s<e.length;s++)t+=String.fromCharCode(e[s]);return btoa(t)}function Re(e){const t=atob(e),s=new Uint8Array(t.length);for(let n=0;n<t.length;n++)s[n]=t.charCodeAt(n);return s}function Ke(e,t){const s=(e||"").trim();if(!s)return null;let n="",i=t||"";if(s.includes("#")){const u=s.indexOf("#"),f=s.slice(0,u);if(n=s.slice(u+1),/^https?:\/\//i.test(f))try{i=new URL(f).origin}catch{}}else if(s.includes("?")){const u=s.indexOf("?"),f=s.slice(0,u);if(n=s.slice(u+1),/^https?:\/\//i.test(f))try{i=new URL(f).origin}catch{}}else if(s.includes("="))n=s;else return null;const c=new URLSearchParams(n),r=(c.get("relay")||"").trim(),p=(c.get("room")||"").trim(),g=(c.get("key")||"").trim();if(r&&p&&g&&/^(?:https?|wss?):\/\//i.test(r))return{mode:"relay",relayUrl:r.replace(/\/+$/,""),roomId:p,e2eeKey:g};const a=(c.get("pair")||c.get("token")||"").trim(),d=(c.get("host")||i||"").trim().replace(/\/+$/,"");return a&&d&&/^https?:\/\//i.test(d)?{mode:"lan",hostUrl:d,token:a}:null}function ot(){try{const e=localStorage.getItem(je);if(!e)return null;const t=JSON.parse(e);if(t&&t.mode==="lan"&&t.hostUrl&&t.token||t&&t.mode==="relay"&&t.relayUrl&&t.roomId&&t.e2eeKey)return t}catch{}return null}function lt(e){return e.mode==="relay"?`#relay=${encodeURIComponent(e.relayUrl)}&room=${encodeURIComponent(e.roomId)}&key=${encodeURIComponent(e.e2eeKey)}`:typeof window<"u"&&window.location.origin===e.hostUrl?`#pair=${encodeURIComponent(e.token)}`:`#host=${encodeURIComponent(e.hostUrl)}&pair=${encodeURIComponent(e.token)}`}function ct(e){return`${typeof window<"u"?`${window.location.origin}${window.location.pathname}`:"https://museswitcher.org/mobile/"}${lt(e)}`}function ze(e){try{window.location.hash&&window.history.replaceState(null,"",`${window.location.pathname}${window.location.search}`)}catch{}}function Ve(e){try{localStorage.setItem(je,JSON.stringify(e))}catch{}ze()}function dt(){try{localStorage.removeItem(je)}catch{}try{window.history.replaceState(null,"",window.location.pathname+window.location.search)}catch{}}function ut(){const e=window.location.hash||"";if(!e||e.length<4)return null;const t=Ke(window.location.href,window.location.origin);return t&&Ve(t),t}class pt{constructor(t,s){this.ws=null,this.cryptoKey=null,this.pending=new Map,this.reconnectTimer=null,this.pingTimer=null,this.lastRxAt=0,this.onWakeBound=null,this.destroyed=!1,this.status={connected:!1,hostOnline:!1,latencyMs:null,error:null},this.cfg=t,this.onStatusChange=s}get config(){return this.cfg}emitStatus(t){this.status={...this.status,...t},this.onStatusChange(this.status)}async connect(){if(this.cfg.mode==="lan"){this.emitStatus({connected:!0,hostOnline:!0,error:null});return}if(!this.cryptoKey){let t;try{t=rt(this.cfg.e2eeKey)}catch{this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效，请重新扫码配对"});return}if(t.length!==32){this.emitStatus({connected:!1,hostOnline:!1,error:"配对密钥格式无效（需 32 字节）"});return}const s=t.buffer.slice(t.byteOffset,t.byteOffset+t.byteLength);this.cryptoKey=await crypto.subtle.importKey("raw",s,"AES-GCM",!1,["encrypt","decrypt"])}this.attachWakeListeners(),this.openWebSocket()}attachWakeListeners(){this.onWakeBound||typeof window>"u"||(this.onWakeBound=()=>{if(this.destroyed||this.cfg.mode!=="relay"||typeof document<"u"&&document.visibilityState==="hidden")return;const t=this.lastRxAt>0&&Date.now()-this.lastRxAt>2e4;if(!this.ws||this.ws.readyState!==WebSocket.OPEN||t)this.forceReconnect();else try{this.ws.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}},window.addEventListener("online",this.onWakeBound),window.addEventListener("focus",this.onWakeBound),typeof document<"u"&&document.addEventListener("visibilitychange",this.onWakeBound))}forceReconnect(){if(this.destroyed||this.cfg.mode!=="relay")return;this.reconnectTimer&&(window.clearTimeout(this.reconnectTimer),this.reconnectTimer=null),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null);const t=this.ws;if(this.ws=null,t){t.onclose=null,t.onerror=null,t.onmessage=null;try{t.close()}catch{}}this.openWebSocket()}openWebSocket(){if(this.destroyed||this.cfg.mode!=="relay"||this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const s=`${this.cfg.relayUrl.replace(/^http:\/\//i,"ws://").replace(/^https:\/\//i,"wss://")}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;try{const n=new WebSocket(s);this.ws=n,this.lastRxAt=Date.now(),n.onopen=()=>{this.ws===n&&(this.lastRxAt=Date.now(),this.emitStatus({connected:!0,error:null}),this.pingTimer&&window.clearInterval(this.pingTimer),this.pingTimer=window.setInterval(()=>{if(!(this.ws!==n||n.readyState!==WebSocket.OPEN)){if(Date.now()-this.lastRxAt>34e3){this.forceReconnect();return}try{n.send(JSON.stringify({type:"ping",ts:Date.now()}))}catch{this.forceReconnect()}}},15e3))},n.onmessage=i=>{this.ws===n&&(this.lastRxAt=Date.now(),this.handleWsMessage(String(i.data||"")))},n.onerror=()=>{this.ws===n&&this.emitStatus({error:"中继连接异常，正在重试…"})},n.onclose=()=>{this.ws===n&&(this.ws=null,this.emitStatus({connected:!1,hostOnline:!1}),this.pingTimer&&(window.clearInterval(this.pingTimer),this.pingTimer=null),this.destroyed||(this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.reconnectTimer=window.setTimeout(()=>this.openWebSocket(),2200)))}}catch(n){this.emitStatus({connected:!1,hostOnline:!1,error:n instanceof Error?n.message:"无法建立 WebSocket 连接"})}}async handleWsMessage(t){let s;try{s=JSON.parse(t)}catch{return}if(s.type==="presence"||s.type==="pong"){this.emitStatus({connected:!0,hostOnline:!!s.hostOnline,error:s.hostOnline?null:"电脑端 Muse Switcher 暂未在线"});return}if(s.type==="error"){const n=typeof s.id=="string"?s.id:"",i=s.message==="host_offline"?"电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联":String(s.message||"中继返回错误");if(n&&this.pending.has(n)){const c=this.pending.get(n);window.clearTimeout(c.timer),this.pending.delete(n),c.reject(new Error(i))}else this.emitStatus({hostOnline:s.message!=="host_offline",error:i});return}if(s.type==="e2ee"&&typeof s.iv=="string"&&typeof s.ct=="string"&&this.cryptoKey)try{const n=Re(s.iv),i=Re(s.ct),c=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),r=i.buffer.slice(i.byteOffset,i.byteOffset+i.byteLength),p=await crypto.subtle.decrypt({name:"AES-GCM",iv:c},this.cryptoKey,r),g=new TextDecoder().decode(p),a=JSON.parse(g);if(a.dir&&a.dir!=="h2c"||a.roomId&&this.cfg.mode==="relay"&&a.roomId!==this.cfg.roomId)return;if(a.id&&this.pending.has(a.id)){const d=this.pending.get(a.id);window.clearTimeout(d.timer),this.pending.delete(a.id),a.ok?d.resolve(a.data):d.reject(new Error(a.error||"桌面端执行失败"))}}catch{}}async rpc(t,s={},n=25e3){const i=performance.now();if(this.cfg.mode==="lan"){const d=new AbortController,u=window.setTimeout(()=>d.abort(),n);try{const f=await fetch(`${this.cfg.hostUrl}/api/rpc`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${this.cfg.token}`},body:JSON.stringify({method:t,params:s}),signal:d.signal});if(window.clearTimeout(u),f.status===401)throw new Error("配对令牌已失效，请在电脑端重新扫码配对");const k=await f.json(),L=Math.round(performance.now()-i);if(!k.ok)throw new Error(k.error||`请求失败 (${f.status})`);return this.emitStatus({connected:!0,hostOnline:!0,latencyMs:L,error:null}),k.data}catch(f){window.clearTimeout(u);const k=f instanceof Error&&f.name==="AbortError"?"请求超时，请检查手机与电脑是否在同一网络":f instanceof Error?f.message:"连接电脑失败";throw this.emitStatus({connected:!1,hostOnline:!1,error:k}),new Error(k)}}if(this.cryptoKey||await this.connect(),!this.ws||this.ws.readyState!==WebSocket.OPEN)throw this.openWebSocket(),new Error("正在连接公网加密中继，请稍候重试…");const c=`m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,8)}`,r=new TextEncoder().encode(JSON.stringify({id:c,method:t,params:s,ts:Date.now(),dir:"c2h",roomId:this.cfg.roomId})),p=crypto.getRandomValues(new Uint8Array(12)),g=await crypto.subtle.encrypt({name:"AES-GCM",iv:p},this.cryptoKey,r),a={v:1,type:"e2ee",id:c,iv:qe(p),ct:qe(new Uint8Array(g))};return new Promise((d,u)=>{const f=window.setTimeout(()=>{this.pending.delete(c),u(new Error("远程响应超时，请确认电脑端在线"))},n);this.pending.set(c,{resolve:k=>{this.emitStatus({connected:!0,hostOnline:!0,latencyMs:Math.round(performance.now()-i),error:null}),d(k)},reject:u,timer:f}),this.ws.send(JSON.stringify(a))})}destroy(){this.destroyed=!0,this.onWakeBound&&typeof window<"u"&&(window.removeEventListener("online",this.onWakeBound),window.removeEventListener("focus",this.onWakeBound),typeof document<"u"&&document.removeEventListener("visibilitychange",this.onWakeBound),this.onWakeBound=null),this.reconnectTimer&&window.clearTimeout(this.reconnectTimer),this.pingTimer&&window.clearInterval(this.pingTimer);for(const t of this.pending.values())window.clearTimeout(t.timer),t.reject(new Error("连接已关闭"));this.pending.clear();try{this.ws?.close()}catch{}this.ws=null}}const Je="muse_mobile_last_account_v1",Xe="https://github.com/lucaisgrowing/muse-switcher",ht='<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.94c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>';let h=null,T={connected:!1,hostOnline:!1,latencyMs:null,error:null},S=null,v="account_chat",o=null,A=null,M=!1,_=!1,_e=!1,H=!1,Q=!1,O=new Map,ge=new Map,Be=new Map,be=new Map,ne=null,ce=!1,oe=!1,te=0,ie=null,B=null,de="native",G=!1,le=0,se=0,ke="";function $e(){le+=1,se+=1,B=null,H=!1,G=!1}let He=new Map,ye=new Map,pe=new Map,z=!1,Ee=null,Ie=null,Me=null,j="",he="",X="",R=[],V=null;function l(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function xe(e){const t=String(e||"").trim();return/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(t)?t:""}function Ae(e){const t=String(e||"").trim();return/^https?:\/\/[^\s"'<>]+$/i.test(t)?t:xe(t)}function Pe(e){const t=String(e||"").trim();return!t||/[<>;{}()\\]|url\s*\(|expression\s*\(/i.test(t)?"":t.slice(0,64)}function Ne(e,t){const s=String(e||"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"");try{const i=new DOMParser().parseFromString(s,"text/html");return i.querySelectorAll("script, iframe, object, embed, applet, frame, frameset, meta[http-equiv], base").forEach(c=>c.remove()),i.querySelectorAll("*").forEach(c=>{for(const r of Array.from(c.attributes)){const p=r.name.toLowerCase(),g=r.value.trim();(p.startsWith("on")||p==="srcdoc"||(p==="href"||p==="src"||p==="action"||p==="formaction"||p==="xlink:href")&&/^(?:javascript|vbscript|data:text\/html):/i.test(g.replace(/[\s\u0000-\u001f]+/g,"")))&&c.removeAttribute(r.name)}}),t?`<!doctype html>
${i.documentElement.outerHTML}`:i.body.innerHTML}catch{return l(s)}}function mt(){const e=new Uint8Array(12);return typeof crypto<"u"&&crypto.getRandomValues&&crypto.getRandomValues(e),Array.from(e,t=>t.toString(16).padStart(2,"0")).join("")||String(Date.now())}function Qe(e){const t=String(e||"").replace(/\[\[hatch_widget:[^\]]+\]\]/gi,"").trim(),s=[],n=c=>{const r=s.length;return s.push(c),`\0HOLD${r}\0`};let i=l(t);return i=i.replace(/```([\s\S]*?)```/g,(c,r)=>n(`<pre><code>${r.trim()}</code></pre>`)),i=i.replace(/`([^`\n]+)`/g,(c,r)=>n(`<code>${r}</code>`)),i=i.replace(/\[([^\]]{1,120})\]\((https?:\/\/[^\s<>"')]+)\)/g,(c,r,p)=>n(`<a href="${p}" target="_blank" rel="noopener noreferrer">${r}</a>`)),i=i.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>"),i=i.replace(/(https?:\/\/[^\s<>"')]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'),i.replace(/\u0000HOLD(\d+)\u0000/g,(c,r)=>s[Number(r)]??"")}function Ze(e,t){if(!e)return"";const s=String(t||"").trim().slice(0,220);return`<div class="approval-banner">
    <div class="approval-info">
      <div class="approval-title">⚠️ 该账号有待确认的工具授权</div>
      ${s?`<div class="approval-detail">${l(s)}</div>`:""}
    </div>
    <div class="approval-actions">
      <button class="btn sm" id="btn-deny-pending">拒绝</button>
      <button class="btn sm primary" id="btn-approve-pending">允许</button>
    </div>
  </div>`}async function ft(e){return new Promise(t=>{const s=new FileReader;s.onerror=()=>t(null),s.onload=()=>{const n=new Image;n.onerror=()=>t(null),n.onload=()=>{try{const c=Math.min(1,1200/Math.max(n.width||1,n.height||1)),r=Math.max(1,Math.round((n.width||1)*c)),p=Math.max(1,Math.round((n.height||1)*c)),g=document.createElement("canvas");g.width=r,g.height=p;const a=g.getContext("2d");if(!a){t(null);return}a.drawImage(n,0,0,r,p);const d=g.toDataURL("image/jpeg",.8);if(!d||!d.startsWith("data:image/")){t(null);return}t({id:`mob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,7)}`,name:(e.name||"photo.jpg").replace(/\.[^.]+$/,"")+".jpg",mimeType:"image/jpeg",dataUrl:d})}catch{t(null)}},n.src=String(s.result||"")},s.readAsDataURL(e)})}function b(e,t=2200){Ee=e,We(),Ie&&window.clearTimeout(Ie),Ie=window.setTimeout(()=>{Ee=null,We()},t)}function We(){let e=document.getElementById("muse-mobile-toast");if(!Ee){e?.remove();return}e||(e=document.createElement("div"),e.id="muse-mobile-toast",e.className="toast",document.body.appendChild(e)),e.textContent=Ee}function ee(e){return(e||"M").trim().slice(0,1).toUpperCase()}function gt(e){try{localStorage.setItem(Je,e)}catch{}}function vt(){try{return localStorage.getItem(Je)}catch{return null}}function Oe(){return[...S?.accounts??[]].sort((t,s)=>+!!s.pinned-+!!t.pinned)}function Z(){const e=Oe();if(e.length===0){o=null;return}if(o&&e.some(s=>s.id===o))return;const t=vt();if(t&&e.some(s=>s.id===t)){o=t;return}if(S?.activeAccountId&&e.some(s=>s.id===S.activeAccountId)){o=S.activeAccountId;return}o=e[0].id}function ae(){return h?T.connected&&T.hostOnline?"ok":T.connected?"warn":"err":""}function me(e){return e.botState==="needs_auth"?"warn":e.botState==="working"?"working":e.authState==="authenticated"?"ok":e.authState==="logged_out"?"err":""}function Le(e){const t=e.quotaDetail;if(t){const n=t.planUsedPercent??e.quotaPercent??0;return n>=99&&t.extraLabel?{pct:t.extraUsedPercent??0,label:`基础满 · 额外 ${t.extraUsedPercent??0}%`,isExtra:!0}:{pct:n,label:`${t.planLabel||"基础"} ${n}%`,isExtra:!1}}const s=e.quotaPercent??0;return{pct:s,label:e.quotaText||(e.quotaPercent!=null?`已用 ${s}%`:"在线"),isExtra:!1}}function K(e){e.style.height="auto",e.style.height=`${Math.min(118,Math.max(32,e.scrollHeight))}px`}function et(e){const t=O.get(e.id),s=ye.get(e.id),n=[...t?.messages??[]];s&&Date.now()-s.atMs<45e3&&(n.some(f=>f.role==="user"&&f.content.trim()===s.text.trim())||n.push({role:"user",content:s.text}));const i=!!(t?.isGenerating||e.botState==="working"),c=!!(t?.hasPendingApproval||e.botState==="needs_auth"),r=String(t?.approvalDetail||"").trim(),p=n.reduce((u,f)=>u+(f.images?.length||0)*100+(f.videos?.length||0)*10+(f.links?.length||0),0),g=`${e.id}|${i?1:0}|${c?1:0}|${r.slice(0,40)}|${n.length}|${p}|${n[n.length-1]?.content.slice(-80)||""}|${t?1:0}`;if(!t&&n.length===0)return{fp:g,isWorking:i,needsApproval:c,approvalDetail:r,html:`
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
          </div>`+n.map((u,f)=>{const L=(f>0?n[f-1].role:null)!==u.role,C=Array.isArray(u.images)&&u.images.length>0?`<div class="msg-imgs">${u.images.map($=>Ae($)).filter(Boolean).map($=>`<img class="msg-img" src="${l($)}" alt="" loading="lazy" />`).join("")}</div>`:"",E=Array.isArray(u.videos)&&u.videos.length>0?`<div class="msg-videos">${u.videos.map($=>{const D=Ae($.poster),ve=$.url&&/^https?:\/\/[^\s"'<>]+$/i.test($.url)?$.url:"";return ve?`<div class="msg-video-card"><video class="msg-video" controls playsinline preload="metadata"${D?` poster="${l(D)}"`:""} src="${l(ve)}"></video></div>`:`<div class="msg-video-card">${D?`<img class="msg-img" src="${l(D)}" alt="" loading="lazy" />`:""}<div class="msg-video-badge">🎬 视频已生成 · 可在电脑端查看或下载原片</div></div>`}).join("")}</div>`:"",w=Array.isArray(u.links)&&u.links.length>0?`<div class="msg-links">${u.links.filter($=>$&&typeof $.url=="string"&&/^https?:\/\/[^\s"'<>]+$/i.test($.url)).map($=>`<a class="msg-link-chip" href="${l($.url)}" target="_blank" rel="noopener noreferrer">🔗 ${l($.label||$.url)}</a>`).join("")}</div>`:"",y=u.content?Qe(u.content):"",I=u.role==="user"?"user":"assistant",x=L?I==="assistant"?`<div class="msg-sender">
                    <span class="msg-mini-av">${e.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(ee(e.alias))}</span>
                    <span>${l(e.alias)}</span>
                  </div>`:'<div class="msg-sender user-side"><span>我</span></div>':"";return`
            <div class="msg-row ${I}">
              ${x}
              <div class="bubble">${y}${C}${E}${w}</div>
            </div>
          `}).join("");return{fp:g,isWorking:i,needsApproval:c,approvalDetail:r,html:a+(i?`<div class="msg-row assistant">
        <div class="bubble" style="display:inline-flex;align-items:center;gap:9px;color:var(--text-muted)">
          <span class="typing-dots"><i></i><i></i><i></i></span>
          <span style="font-size:13.5px">Muse 正在思考回复…</span>
          <button class="btn-stop-gen" id="btn-stop-generation" type="button">■ 停止</button>
        </div>
      </div>`:"")}}function tt(e){const t=e?.messages??[],s=t[t.length-1],n=`${e?.id||""}|${t.length}|${s?.status||""}|${s?.content.slice(-80)||""}`;if(t.length===0)return{fp:n,html:'<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>'};const i=t.map(c=>{const r=c.role==="user",p=c.status==="streaming"||c.status==="pending"?'<span class="badge working"><span class="pulse-dot"></span>回复中</span>':c.status==="error"||c.status==="needs_auth"?`<span class="badge err">${c.status==="needs_auth"?"待授权":"失败"}</span>`:"";return`
        <div class="msg-row ${r?"user":"assistant"}">
          ${r?"":`<div class="msg-sender">${l(c.senderName)} ${p}</div>`}
          <div class="bubble">${Qe(c.content||c.error||(c.status==="pending"?"等待响应…":""))}</div>
        </div>
      `}).join("");return{fp:n,html:i}}function N(){const e=h?T.hostOnline?`${h.config.mode==="relay"?"E2EE":"LAN"}${T.latencyMs!=null?` · ${T.latencyMs}ms`:""}`:T.error?"重连中":"连接中":"手机互联";return`
    <div class="brand-bar">
      <div class="brand-bar-left">
        <img class="brand-mini-ico" src="./icon-192.png" alt="" />
        <span class="brand-title">Muse Switcher</span>
      </div>
      <div class="brand-bar-right">
        ${h?`<button class="brand-status-pill ${v==="relay_settings"?"active":""}" id="btn-open-relay-settings" title="Relay 手机互联连接设置" aria-label="Relay 连接设置">
                <span class="conn-dot ${ae()}"></span>
                <span id="brand-status-text">${l(e)}</span>
              </button>`:`<span class="brand-status-pill">
                <span class="conn-dot ${ae()}"></span>
                <span>${l(e)}</span>
              </span>`}
        <a class="brand-gh-link" href="${Xe}" target="_blank" rel="noopener noreferrer" title="Muse Switcher GitHub" aria-label="GitHub 开源仓库">
          ${ht}
        </a>
      </div>
    </div>
  `}function Y(){if(!h)return"";const e=S?.groups.length??0,t=v==="account_chat",s=v==="spaces",n=v==="groups"||v==="group_chat",i=v==="account_settings";return`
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
  `}function bt(){if(!_)return"";const e=o?S?.accounts.find(i=>i.id===o):null,t=o?ge.get(o):null,s=t?.threads??[],n=t?.newSideChatLabel?`+ ${t.newSideChatLabel.replace(/^\+\s*/,"")}`:"+ 新对话";return`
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
        ${_e&&s.length===0?'<div class="empty-state" style="padding:24px 12px">正在从电脑端同步旁聊列表…</div>':s.length===0?`<div class="empty-state" style="padding:20px 12px">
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
  `}function yt(){return`
    <header class="app-header">
      ${N()}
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
  `}function F(){if(!M)return"";const e=Oe();return`
    <div class="switcher-backdrop" id="switcher-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="切换 Muse 账号">
      <div class="sheet-grabber-wrap" id="btn-close-sheet">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span class="conn-dot ${ae()}"></span>
          <span>切换 Muse 账号 (${e.length})</span>
        </div>
        <button class="icon-btn" id="btn-sw-refresh" style="width:30px;height:30px" title="同步状态与额度" aria-label="同步状态">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
      ${e.length>0?`<div class="avatar-rail">
              ${e.map(t=>`
                    <button class="avatar-rail-btn ${v==="account_chat"&&o===t.id?"active":""}" data-switch-account="${l(t.id)}">
                      <div class="sw-av-wrap">
                        <div class="avatar lg">${t.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(ee(t.alias))}</div>
                        <span class="sw-status-dot ${me(t)}"></span>
                      </div>
                      <span class="avatar-rail-name">${l(t.alias)}</span>
                    </button>
                  `).join("")}
            </div>`:""}
      <div class="switcher-list">
        ${e.length===0?'<div class="empty-state" style="padding:20px 10px">暂无账号，请先在电脑端添加</div>':e.map(t=>{const s=v==="account_chat"&&o===t.id,n=Le(t),i=t.botState==="needs_auth"?'<span class="badge warn">待授权</span>':t.botState==="working"?'<span class="badge working"><span class="pulse-dot"></span>工作中</span>':"";return`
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
  `}function st(){const e=Oe(),t=e.find(i=>i.id===o)||e[0]||null,s=e.some(i=>i.botState==="needs_auth"),n=e.length;return`
    <button class="composer-av-btn" data-open-switcher="1" aria-expanded="${M?"true":"false"}" aria-label="切换 Muse 账号">
      <div class="composer-av-circle">
        ${t?.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(ee(t?.alias||"M"))}
      </div>
      ${s?'<span class="composer-av-badge warn">!</span>':n>1?`<span class="composer-av-badge">${n}</span>`:""}
    </button>
  `}function wt(e){const t=e?S?.accounts.find(g=>g.id===e):null;if(!t)return`
      <header class="app-header">
        ${N()}
        <div class="header-main-row">
          <div class="header-left">
            <span class="conn-dot ${ae()}"></span>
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
      ${Y()}
      ${F()}
    `;const s=et(t);j=s.fp;const n=S?.quickPrompts??[],i=Le(t),r=!!ge.get(t.id)?.threads?.some(g=>g.unread),p=s.isWorking?"Muse 正在回复…":T.error?T.error:i.label;return`
    <header class="app-header">
      ${N()}
      <div class="header-main-row">
        <button class="icon-btn hamburger-btn" id="btn-open-threads" title="旁聊与会话列表" aria-label="旁聊列表">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="16" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          ${r?'<span class="unread-dot"></span>':""}
        </button>
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${t.avatarUrl?`<img src="${l(t.avatarUrl)}" alt="" />`:l(ee(t.alias))}</div>
            <span class="sw-status-dot ${me(t)}"></span>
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
      ${Ze(s.needsApproval,s.approvalDetail)}
    </div>
    <div class="chat-messages" id="chat-messages-scroll">${s.html}</div>
    ${Q&&n.length?`<div class="quick-chips">
            ${n.map(g=>`<button class="chip" data-quick-prompt="${l(g.content)}">${l(g.label)}</button>`).join("")}
          </div>`:""}
    ${R.length>0?`<div class="pending-photos-bar">
            ${R.map((g,a)=>`<div class="pending-photo-item">
                  <img src="${l(g.dataUrl)}" alt="" />
                  <button type="button" class="pending-photo-del" data-remove-photo="${a}" aria-label="移除图片">✕</button>
                </div>`).join("")}
          </div>`:""}
    <div class="composer-bar">
      ${st()}
      <div class="composer-pill">
        <input type="file" id="chat-photo-input" accept="image/*" multiple hidden />
        <button class="composer-inline-btn" id="btn-pick-photo" type="button" title="发送图片" aria-label="发送图片">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
        </button>
        ${n.length?`<button class="composer-inline-btn ${Q?"active":""}" id="btn-toggle-prompts" title="快捷指令" aria-label="快捷指令">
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
    ${Y()}
    ${bt()}
    ${F()}
  `}function kt(e){ke=mt();const s=`<script>
(function(){
var __nonce = ${JSON.stringify(ke)};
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
</style>`;if(e.spaceIsFullDoc&&e.spaceHtml){let E=Ne(e.spaceHtml,!0);const w='<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />';return/<head[^>]*>/i.test(E)?E=E.replace(/<head([^>]*)>/i,`<head$1>${w}${n}`):E=`${w}${n}${E}`,/<\/body>/i.test(E)?E=E.replace(/<\/body>/i,`${s}</body>`):E+=s,E}const i=(e.spaceCss||"").replace(/<\/style/gi,"<\\/style"),c=Ne(e.spaceHtml||"",!1),r=(e.spaceLinks??[]).filter(E=>/^https?:\/\//i.test(E)).slice(0,16).map(E=>`<link rel="stylesheet" href="${l(E)}" />`).join(`
`),p=/^https?:\/\//i.test(e.spaceBaseUrl||"")?e.spaceBaseUrl:/^https?:\/\//i.test(e.url||"")?e.url:"https://muse.ai/",g=e.spaceHtmlClass?` class="${l(e.spaceHtmlClass)}"`:"",a=e.spaceHtmlTheme?` data-theme="${l(e.spaceHtmlTheme)}"`:"",d=e.spaceHtmlStyle?` style="${l(e.spaceHtmlStyle)}"`:"",u=Pe(e.spaceBg),f=Pe(e.spaceColor),L=!u||u==="rgba(0, 0, 0, 0)"||u==="transparent"?"":`background:${u};`,C=f?`color:${f};`:"";return`<!doctype html>
<html${g}${a}${d}>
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
</html>`}function $t(){const e=o?S?.accounts.find(r=>r.id===o):null;if(ne!==!1&&o){const r=be.get(o),p=xe(r?.snapshotDataUrl),g=!!p;return`
      <header class="app-header">
        ${N()}
        <div class="header-main-row">
          <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
            <div class="sw-av-wrap">
              <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(ee(e?.alias||"M"))}</div>
              ${e?`<span class="sw-status-dot ${me(e)}"></span>`:""}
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
        <div id="mobile-mirror-busy" class="space-mirror-progress" style="display:${ce?"block":"none"}">
          <div class="space-mirror-progress-bar"></div>
        </div>
      </div>
      ${Y()}
      ${F()}
    `}if(B&&B.accountId===o){const r=B,p=r.tabs??[],g=r.items??[],a=r.actions??[],d=r.messages??[],u=(r.spaceHtml||"").trim(),f=/<(?:img|svg|table|canvas|h1|h2|h3|article|section|button)/i.test(u),k=typeof r.visibleTextLen=="number"?r.visibleTextLen:u.replace(/<[^>]+>/g,"").trim().length,L=u.length>=40&&(k>=10||f||!!r.spaceIsFullDoc),C=xe(r.snapshotDataUrl),E=!!C,w=r.diag?`来源: ${r.diag.source||"main"} · 子帧: ${r.diag.childFrames??0}/${r.diag.iframeCount??0}`:"";return`
      <header class="app-header">
        ${N()}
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
                  <h2>${l(r.title)}</h2>
                  <p style="margin-bottom:10px">空间内容正在电脑端加载，点击下方重新同步，或先在电脑端打开该空间。</p>
                  ${w?`<p style="font-size:11px;color:var(--text-muted);margin-bottom:10px">${l(w)}</p>`:""}
                  <div style="display:flex;gap:8px">
                    <button class="btn primary sm" id="btn-refresh-space-empty" style="flex:1">↻ 重新同步</button>
                    <button class="btn sm" id="btn-spaces-focus-desktop" style="flex:1">🖥️ 电脑端显示</button>
                  </div>
                </div>
              </main>`}
      ${Y()}
      ${F()}
    `}const t=o?Be.get(o):null,s=o?ge.get(o)?.spaces??[]:[],n=t?.items&&t.items.length>0?t.items.filter(r=>!r.isToggle&&r.title&&r.title.length>=2).slice(0,24).map((r,p)=>({id:r.href||`sp_item_${p}`,title:r.title,preview:r.subtitle||"",href:r.href||""})):[],i=(t?.spaces&&t.spaces.length>0?t.spaces:s.length>0?s:n)??[],c=t?.newSpaceLabel||"";return`
    <header class="app-header">
      ${N()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(ee(e?.alias||"M"))}</div>
            ${e?`<span class="sw-status-dot ${me(e)}"></span>`:""}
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
    ${Y()}
    ${F()}
  `}function Et(){const e=S?.groups??[];return`
    <header class="app-header">
      ${N()}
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
    ${Y()}
    ${F()}
  `}function xt(e){const t=pe.get(e)||S?.groups.find(i=>i.id===e),s=tt(t);he=s.fp;const n=t?.members??[];return`
    <header class="app-header">
      ${N()}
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
      ${st()}
      <div class="composer-pill">
        <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
        <button id="btn-send-group" class="send-btn" ${z?"disabled":""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${Y()}
    ${F()}
  `}function St(){const e=o?S?.accounts.find(p=>p.id===o):null,t=e?.quotaDetail,s=e?Le(e):null,n=He.get(`${o||""}:settings`),i=n?.tabs??[],c=n?.items??[],r=n?.actions??[];return`
    <header class="app-header">
      ${N()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${e?.avatarUrl?`<img src="${l(e.avatarUrl)}" alt="" />`:l(ee(e?.alias||"M"))}</div>
            ${e?`<span class="sw-status-dot ${me(e)}"></span>`:""}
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
    ${Y()}
    ${F()}
  `}function Bt(){const e=h?.config;return`
    <header class="app-header">
      ${N()}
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
        <p style="margin-bottom:0">• <strong>iPhone Safari</strong>：点底部「分享」→「添加到主屏幕」，即可全屏秒开并记住配对。<br/>• <strong>开源项目</strong>：<a href="${Xe}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600">github.com/lucaisgrowing/muse-switcher</a></p>
      </div>
    </main>
    ${Y()}
    ${F()}
  `}function De(e){if(v!=="account_chat"||o!==e)return!1;const t=S?.accounts.find(p=>p.id===e),s=document.getElementById("chat-messages-scroll");if(!t||!s)return!1;const n=et(t);if(n.fp===j)return!0;const i=s.scrollHeight-s.scrollTop-s.clientHeight<120;j=n.fp,s.innerHTML=n.html,it(),i&&(s.scrollTop=s.scrollHeight);const c=document.getElementById("chat-header-sub");if(c){const p=Le(t);c.textContent=n.isWorking?"Muse 正在回复…":`${p.label}${T.latencyMs!=null?` · ${T.latencyMs}ms`:""}`}const r=document.getElementById("approval-banner-slot");return r&&(r.innerHTML=Ze(n.needsApproval,n.approvalDetail),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Se("allow")),document.getElementById("btn-deny-pending")?.addEventListener("click",()=>void Se("deny"))),document.getElementById("btn-stop-generation")?.addEventListener("click",()=>void at()),nt(s),!0}function Lt(e){if(v!=="group_chat"||A!==e)return!1;const t=document.getElementById("chat-messages-scroll");if(!t)return!1;const s=pe.get(e)||S?.groups.find(c=>c.id===e),n=tt(s);if(n.fp===he)return!0;const i=t.scrollHeight-t.scrollTop-t.clientHeight<120;return he=n.fp,t.innerHTML=n.html,i&&(t.scrollTop=t.scrollHeight),!0}let Ge="";function m(e=!1){const t=document.getElementById("app");if(!t)return;const n=document.activeElement?.id||"",i=["chat-input","group-input","pair-url-input"],c=new Map;for(const g of i){const a=document.getElementById(g);a&&a.value&&c.set(g,a.value)}let r="";if(h?v==="group_chat"&&A?r=xt(A):v==="groups"?r=Et():v==="spaces"?(Z(),r=$t()):v==="account_settings"?(Z(),r=St()):v==="relay_settings"?r=Bt():(Z(),r=wt(o)):r=yt(),r===Ge){if(e){const g=document.getElementById("chat-messages-scroll");g&&(g.scrollTop=g.scrollHeight)}return}Ge=r,t.innerHTML=r;for(const[g,a]of c){const d=document.getElementById(g);d&&(d.value=a,d instanceof HTMLTextAreaElement&&K(d),g===n&&d.focus())}const p=document.getElementById("chat-messages-scroll");p&&e&&(p.scrollTop=p.scrollHeight),Tt()}async function W(e=!0){if(h)try{const t=o,s=await h.rpc("relay.snapshot"),n=JSON.stringify({a:s.accounts.map(c=>[c.id,c.alias,c.authState,c.botState,c.quotaPercent,c.quotaText]),g:s.groups.map(c=>[c.id,c.messageCount])});S=s,Z();const i=!t&&!!o;i||!M&&n!==X&&v!=="account_chat"?(X=n,m(i)):n!==X&&(X=n,o&&!De(o)&&!M&&m(!1)),v==="account_chat"&&o&&(!O.has(o)||o!==t)&&U(o,!0)}catch(t){e||b(t instanceof Error?t.message:"刷新失败")}}async function U(e,t=!0){if(h)try{const s=O.has(e),n=await h.rpc("relay.getChat",{accountId:e});if(O.set(e,n),v==="account_chat"&&o===e){if(!De(e))m(!s);else if(!s){const i=document.getElementById("chat-messages-scroll");i&&(i.scrollTop=i.scrollHeight)}}}catch(s){t||b(s instanceof Error?s.message:"读取对话失败")}}async function we(e,t=!0){if(h)try{const s=pe.has(e),n=await h.rpc("relay.getGroup",{groupId:e});pe.set(e,n),v==="group_chat"&&A===e&&(Lt(e)||m(!s))}catch(s){t||b(s instanceof Error?s.message:"读取群聊失败")}}function It(){Me&&window.clearInterval(Me);let e=0;Me=window.setInterval(()=>{!h||document.hidden||(e+=1,v==="account_chat"&&o?(U(o,!0),e%4===0&&W(!0)):v==="spaces"&&o&&ne!==!1&&!ce&&!oe?e%2===0&&P(o,"refresh",void 0,!0):v==="group_chat"&&A?we(A,!0):W(!0))},2400)}async function Ue(e){ze(),h?.destroy(),h=new pt(e,t=>{T=t;const s=document.getElementById("brand-status-text"),n=document.getElementById("btn-open-relay-settings");if(s&&n){const i=t.hostOnline?`${e.mode==="relay"?"E2EE":"LAN"}${t.latencyMs!=null?` · ${t.latencyMs}ms`:""}`:t.error?"重连中":"连接中";s.textContent=i;const c=n.querySelector(".conn-dot");c&&(c.className=`conn-dot ${ae()}`)}else{const i=document.querySelector(".conn-dot");i&&(i.className=`conn-dot ${ae()}`)}}),m(!1),await h.connect(),e.mode==="relay"?window.setTimeout(()=>void W(!0),450):await W(!1),It()}function Te(e){if(o=e,gt(e),M=!1,_=!1,Q=!1,R=[],V=null,$e(),v==="spaces"){m(!1),ne!==!1?P(e,"openSpaces"):fe(e,!1);return}if(v==="account_settings"){m(!1),ue(e,"settings",!1,{targetBucket:"settings"});return}v="account_chat",j="",m(!0),U(e,!1)}async function P(e,t,s,n=!1){if(!h||n&&(ce||oe))return;ie&&(window.clearTimeout(ie),ie=null);const i=++te,c=r=>{ce=r;const p=document.getElementById("mobile-mirror-busy");p&&(p.style.display=r?"block":"none")};oe=!0,n||c(!0);try{const r=be.get(e),p=t==="openSpaces"||t==="reload"?18e3:11e3,g=await h.rpc("relay.mobileMirror",{accountId:e,action:t,rx:s?.rx,ry:s?.ry,deltaY:s?.deltaY,lastHash:t==="refresh"?r?.frameHash:void 0},p);if(ne=!0,n&&i<te)return;if(g.unchanged&&r){be.set(e,{...r,title:g.title||r.title,url:g.url||r.url});return}const a=!!r?.snapshotDataUrl,d=g.snapshotDataUrl?g:{...g,snapshotDataUrl:r?.snapshotDataUrl,frameHash:g.frameHash||r?.frameHash};if(be.set(e,d),!n&&i===te&&c(!1),v==="spaces"&&o===e){const u=document.getElementById("mobile-mirror-img"),f=xe(d.snapshotDataUrl);u&&a&&f?(u.style.transition="",u.style.transform="",u.src=f):m(!1)}(t==="tap"||t==="openSpaces"||t==="back")&&(ie=window.setTimeout(()=>{ie=null,v==="spaces"&&o===e&&!ce&&!oe&&P(e,"refresh",void 0,!0)},950))}catch(r){const p=r instanceof Error?r.message:String(r);/未知 Relay 指令|unknown/i.test(p)?(ne=!1,v==="spaces"&&o===e&&(i===te&&c(!1),m(!1),fe(e,!1))):!n&&i===te&&b(p||"空间同步超时，请重试")}finally{i===te&&(oe=!1,n||c(!1))}}async function Ye(e,t=!0){if(h){_e=!0,_&&m(!1);try{const s=await h.rpc("relay.listThreads",{accountId:e},18e3);ge.set(e,s),Array.isArray(s.spaces)&&s.spaces.length>0&&Be.set(e,{accountId:e,title:"空间",url:s.url,spaces:s.spaces,navTabs:s.navTabs,newSpaceLabel:s.newSpaceLabel})}catch(s){t||b(s instanceof Error?s.message:"同步旁聊列表失败")}finally{_e=!1,(_||v==="account_chat")&&m(!1)}}}async function fe(e,t=!0){if(h){H=!0,v==="spaces"&&m(!1);try{const s=await h.rpc("relay.listSpaces",{accountId:e},2e4);Be.set(e,s)}catch(s){t||b(s instanceof Error?s.message:"同步空间列表失败")}finally{H=!1,v==="spaces"&&m(!1)}}}async function re(e,t){if(!h||!o)return;const s=o,n=++le;se+=1,G=!1,H=!0,de="native",b(t?`正在打开「${t}」…`:"正在同步当前空间…",1600),B&&m(!1);try{const i=await h.rpc("relay.openSpace",{accountId:s,href:e||void 0,label:t||void 0,wantSnapshot:!1},3e4);if(n!==le||o!==s||v!=="spaces")return;B=i,i.messages&&i.messages.length>0&&O.set(s,{accountId:s,title:i.title,url:i.url,isGenerating:!!i.isGenerating,hasPendingApproval:!1,messages:i.messages})}catch(i){n===le&&b(i instanceof Error?i.message:"打开空间失败")}finally{n===le&&(H=!1,m(!1))}}async function J(e,t){if(!h||!o||!B||G)return;const s=o,n=++se,i=B.title,c=B.cropRect||void 0;G=!0,m(!1);try{const r=await h.rpc("relay.interactSpace",{accountId:s,action:e,title:i,cropRect:c,rx:t?.rx,ry:t?.ry,deltaY:t?.deltaY,actId:t?.actId,label:t?.label,wantSnapshot:t?.wantSnapshot??(de==="snapshot"||e==="snapshot")},26e3);if(n!==se||o!==s||v!=="spaces")return;B=r,r.messages&&r.messages.length>0&&O.set(s,{accountId:s,title:r.title,url:r.url,isGenerating:!!r.isGenerating,hasPendingApproval:!1,messages:r.messages})}catch(r){n===se&&b(r instanceof Error?r.message:"同步网页操作失败")}finally{n===se&&(G=!1,m(!1))}}async function Ce(e,t){if(!h||!o)return;const s=o;_=!1,v="account_chat",b(`正在切换到「${t||"会话"}」…`,1400),m(!1);try{const n=await h.rpc("relay.selectThread",{accountId:s,href:e||void 0,label:t||void 0},22e3);O.set(s,n),j="",o===s&&v==="account_chat"&&m(!0)}catch(n){b(n instanceof Error?n.message:"切换旁聊失败")}}async function ue(e,t,s=!0,n){if(h){H=!0,(v==="spaces"||v==="account_settings")&&m(!1);try{const i=await h.rpc("relay.navigateSection",{accountId:e,section:t,url:n?.url,clickLabel:n?.clickLabel},22e3),c=n?.targetBucket??(t==="settings"||v==="account_settings"?"settings":"spaces");He.set(`${e}:${c}`,i)}catch(i){s||b(i instanceof Error?i.message:"读取页面失败")}finally{H=!1,m(!1)}}}function q(e){if(M=!1,_=!1,Q=!1,V=null,e==="groups"){v="groups",A=null,m(!1),W(!0);return}if(e==="spaces"){Z(),$e(),v="spaces",m(!1),o&&(ne!==!1?P(o,"openSpaces"):fe(o,!1));return}if(e==="account_settings"){Z(),v="account_settings",m(!1),o&&ue(o,"settings",!1,{targetBucket:"settings"});return}if(e==="relay_settings"){v="relay_settings",m(!1);return}if(Z(),v="account_chat",j="",m(!0),o){const t=o;h?.rpc("relay.navigateSection",{accountId:t,section:"chat"}).catch(()=>{}),U(t,!0)}}function nt(e){e.querySelectorAll(".msg-img").forEach(t=>{t.addEventListener("click",()=>{const s=Ae(t.getAttribute("src"));s&&(V=s,m(!1))})})}async function Se(e="allow"){if(!(!o||!h))try{const t=await h.rpc("relay.approvePending",{accountId:o,decision:e});b(e==="deny"?t?.denied?"已拒绝本次授权":"已发送拒绝指令":t?.approved?"已允许本次授权":"已发送允许指令"),window.setTimeout(()=>o&&void U(o,!0),900)}catch(t){b(t instanceof Error?t.message:"授权操作失败")}}async function at(){if(!o||!h)return;const e=o;try{await h.rpc("relay.stopGeneration",{accountId:e}),b("已发送停止指令"),window.setTimeout(()=>o===e&&void U(e,!0),600)}catch(t){b(t instanceof Error?t.message:"停止失败")}}async function Mt(){if(!o||!h)return;const e=o,t=document.getElementById("btn-load-earlier");t&&(t.disabled=!0,t.textContent="正在加载更早历史…");try{const s=await h.rpc("relay.loadEarlierChat",{accountId:e},2e4);O.set(e,s),v==="account_chat"&&o===e&&(j="",De(e))}catch(s){b(s instanceof Error?s.message:"加载更早历史失败"),t&&(t.disabled=!1,t.textContent="↑ 加载更早历史")}}function it(){document.getElementById("btn-load-earlier")?.addEventListener("click",()=>void Mt()),document.getElementById("btn-sync-history-empty")?.addEventListener("click",()=>{o&&(b("正在同步当前账号历史记录…",1600),j="",U(o,!1))})}function Tt(){it(),document.getElementById("btn-pair-submit")?.addEventListener("click",()=>{const a=document.getElementById("pair-url-input")?.value||"",d=Ke(a,window.location.origin);if(!d){/^wss?:\/\//i.test(a.trim())||a.includes(".workers.dev")?b("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴",4e3):b("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接",3200);return}Ve(d),Ue(d),b("配对成功，正在连接电脑端…")}),document.querySelectorAll("[data-open-switcher]").forEach(a=>{a.addEventListener("click",()=>{_=!1,M=!M,m(!1)})}),document.getElementById("btn-open-threads")?.addEventListener("click",()=>{M=!1,_=!_,m(!1),_&&o&&Ye(o,!1)}),document.getElementById("threads-backdrop")?.addEventListener("click",()=>{_=!1,m(!1)}),document.getElementById("btn-close-threads")?.addEventListener("click",()=>{_=!1,m(!1)}),document.getElementById("btn-drawer-refresh-threads")?.addEventListener("click",()=>{o&&Ye(o,!1)}),document.getElementById("btn-open-relay-settings")?.addEventListener("click",()=>{q("relay_settings")}),document.getElementById("btn-back-from-relay")?.addEventListener("click",()=>{q("account_chat")}),document.getElementById("btn-drawer-new-chat")?.addEventListener("click",async a=>{if(!o||!h)return;const d=a.currentTarget?.dataset.newSideLabel||"";_=!1;try{d?(await Ce("",d),b("已发起新旁聊")):(await h.rpc("relay.newChat",{accountId:o}),O.delete(o),ye.delete(o),j="",b("已开启新对话"),m(!0),window.setTimeout(()=>o&&void U(o,!0),1200))}catch(u){b(u instanceof Error?u.message:"开启新对话失败")}}),document.querySelectorAll("[data-select-thread-idx]").forEach(a=>{a.addEventListener("click",()=>{Ce(a.dataset.threadHref||"",a.dataset.threadLabel||"")})}),document.querySelectorAll("[data-open-muse-nav-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!o)return;const d=a.dataset.openMuseNavHref||"",u=a.dataset.openMuseNavLabel||"";_=!1,/spaces|空间/i.test(d+" "+u)?q("spaces"):/settings|设置/i.test(d+" "+u)?q("account_settings"):(v="spaces",m(!1),await ue(o,"openItem",!1,{url:d,clickLabel:u,targetBucket:"spaces"}))})}),document.getElementById("btn-drawer-go-main")?.addEventListener("click",()=>{Ce("https://muse.ai/","主对话")}),document.getElementById("btn-drawer-go-spaces")?.addEventListener("click",()=>q("spaces")),document.getElementById("btn-drawer-go-acc-settings")?.addEventListener("click",()=>q("account_settings")),document.querySelectorAll("[data-nav-tab]").forEach(a=>{a.addEventListener("click",()=>{const d=a.dataset.navTab;d&&q(d)})}),document.getElementById("btn-refresh-spaces")?.addEventListener("click",()=>{o&&fe(o,!1)}),document.getElementById("btn-spaces-reload")?.addEventListener("click",()=>{o&&fe(o,!1)}),document.getElementById("btn-spaces-live-current")?.addEventListener("click",()=>{re("","")}),document.getElementById("btn-new-space")?.addEventListener("click",a=>{const d=a.currentTarget?.dataset.newSpaceLabel||"新建空间";re("",d)}),document.getElementById("btn-back-spaces-list")?.addEventListener("click",()=>{$e(),m(!1)}),document.getElementById("btn-refresh-space-detail")?.addEventListener("click",()=>{B&&J("refresh")}),document.getElementById("btn-refresh-space-empty")?.addEventListener("click",()=>{B&&re(B.url||"",B.title||"")}),document.getElementById("btn-toggle-space-view")?.addEventListener("click",()=>{B&&(de==="snapshot"?(de="native",m(!1)):(de="snapshot",B.snapshotDataUrl?m(!1):J("snapshot",{wantSnapshot:!0})))}),document.getElementById("btn-mirror-back")?.addEventListener("click",()=>{o&&P(o,"back")}),document.getElementById("btn-mirror-refresh")?.addEventListener("click",()=>{o&&P(o,"reload")});const e=document.getElementById("mobile-mirror-stage");if(e){let a=0,d=0,u=!1,f=0;const k=(w,y)=>{const x=(document.getElementById("mobile-mirror-img")||e).getBoundingClientRect();return x.width<20||x.height<20?null:{rx:Math.max(0,Math.min(1,(w-x.left)/x.width)),ry:Math.max(0,Math.min(1,(y-x.top)/x.height)),rect:x}},L=(w,y)=>{const I=e.getBoundingClientRect(),x=document.createElement("span");x.className="space-tap-dot",x.style.left=`${w-I.left}px`,x.style.top=`${y-I.top}px`,e.appendChild(x),window.setTimeout(()=>x.remove(),420)};e.addEventListener("touchstart",w=>{if(w.touches.length!==1)return;u=!0,a=w.touches[0].clientX,d=w.touches[0].clientY;const y=document.getElementById("mobile-mirror-img");y&&(y.style.transition="none")},{passive:!0}),e.addEventListener("touchmove",w=>{if(!u||w.touches.length!==1)return;w.preventDefault();const y=w.touches[0].clientY-d,I=w.touches[0].clientX-a;if(Math.abs(y)>8&&Math.abs(y)>=Math.abs(I)){const x=document.getElementById("mobile-mirror-img");if(x){const $=Math.max(-68,Math.min(68,Math.round(y*.35)));x.style.transform=`translateY(${$}px)`}}},{passive:!1}),e.addEventListener("touchend",w=>{if(!u||!o)return;u=!1,f=Date.now();const y=document.getElementById("mobile-mirror-img"),I=w.changedTouches[0];if(!I){y&&(y.style.transition="transform 160ms ease",y.style.transform="");return}const x=I.clientX-a,$=I.clientY-d,D=k(I.clientX,I.clientY);if(!D){y&&(y.style.transition="transform 160ms ease",y.style.transform="");return}if(Math.abs($)>=20&&Math.abs($)>=Math.abs(x)){const ve=Math.round(-$*1.8);y&&(y.style.transition="transform 180ms ease",y.style.transform=""),P(o,"scroll",{rx:D.rx,ry:D.ry,deltaY:ve})}else y&&(y.style.transition="transform 120ms ease",y.style.transform=""),Math.hypot(x,$)<18&&(L(I.clientX,I.clientY),P(o,"tap",{rx:D.rx,ry:D.ry}))}),e.addEventListener("click",w=>{if(Date.now()-f<500||!o)return;const y=k(w.clientX,w.clientY);y&&(L(w.clientX,w.clientY),P(o,"tap",{rx:y.rx,ry:y.ry}))});let C=null,E=0;e.addEventListener("wheel",w=>{if(w.preventDefault(),!o)return;E+=w.deltaY;const y=k(w.clientX,w.clientY)||{rx:.5,ry:.5};C&&window.clearTimeout(C),C=window.setTimeout(()=>{const I=Math.round(E);E=0,o&&Math.abs(I)>=10&&P(o,"scroll",{rx:y.rx,ry:y.ry,deltaY:I})},120)},{passive:!1})}const t=document.getElementById("space-live-iframe");t&&B&&B.spaceHtml&&(t.srcdoc=kt(B)),document.getElementById("btn-space-snap-refresh")?.addEventListener("click",()=>{J("snapshot",{wantSnapshot:!0})}),document.getElementById("btn-space-scroll-up")?.addEventListener("click",()=>{J("scroll",{deltaY:-440,wantSnapshot:!0})}),document.getElementById("btn-space-scroll-down")?.addEventListener("click",()=>{J("scroll",{deltaY:440,wantSnapshot:!0})}),document.getElementById("space-mirror-stage")?.addEventListener("click",a=>{if(G)return;const d=a.currentTarget,u=document.getElementById("space-mirror-img");if(!d||!u)return;const f=u.getBoundingClientRect();if(f.width<20||f.height<20)return;const k=Math.max(0,Math.min(1,(a.clientX-f.left)/f.width)),L=Math.max(0,Math.min(1,(a.clientY-f.top)/f.height)),C=document.createElement("span");C.className="space-tap-dot",C.style.left=`${k*100}%`,C.style.top=`${L*100}%`,d.appendChild(C),window.setTimeout(()=>C.remove(),480),J("tap",{rx:k,ry:L,wantSnapshot:!0})}),document.getElementById("btn-space-open-chat")?.addEventListener("click",()=>{v="account_chat",j="",m(!0),o&&U(o,!0)}),document.getElementById("btn-spaces-focus-desktop")?.addEventListener("click",async()=>{if(!(!o||!h))try{await h.rpc("relay.navigateSection",{accountId:o,section:"focusDesktop"}),b("已在电脑端切到该账号前台")}catch(a){b(a instanceof Error?a.message:"切到电脑端前台失败")}}),document.querySelectorAll("[data-open-space-label]").forEach(a=>{a.addEventListener("click",()=>{re(a.dataset.openSpaceHref||"",a.dataset.openSpaceLabel||"")})}),document.querySelectorAll("[data-space-action]").forEach(a=>{a.addEventListener("click",()=>{re("",a.dataset.spaceAction||"")})}),document.getElementById("btn-set-refresh-quota")?.addEventListener("click",async()=>{b("正在同步全部账号额度…",1400);try{await h?.rpc("relay.refreshQuota",{})}catch{}X="",await W(!1),m(!1)}),document.getElementById("btn-set-reload-web")?.addEventListener("click",async()=>{if(!(!o||!h)){b("正在刷新该账号的 Muse 网页…",1500);try{await h.rpc("relay.navigateSection",{accountId:o,section:"reload"}),b("网页已刷新")}catch(a){b(a instanceof Error?a.message:"刷新网页失败")}}}),document.getElementById("btn-set-open-muse-settings")?.addEventListener("click",()=>{o&&(b("正在同步该账号的 Muse 网页设置…",1500),ue(o,"settings",!1,{targetBucket:"settings"}))}),document.getElementById("btn-set-focus-desktop")?.addEventListener("click",async()=>{if(!(!o||!h))try{await h.rpc("relay.navigateSection",{accountId:o,section:"focusDesktop"}),b("已在电脑端切到该账号前台")}catch(a){b(a instanceof Error?a.message:"切到电脑端前台失败")}}),document.getElementById("btn-set-go-chat")?.addEventListener("click",()=>q("account_chat")),document.querySelectorAll("[data-open-settings-label]").forEach(a=>{a.addEventListener("click",async()=>{if(!o)return;const d=a.dataset.openSettingsHref||"",u=a.dataset.openSettingsLabel||"";b(`正在同步「${u}」…`,1400),await ue(o,"openItem",!1,{url:d,clickLabel:u,targetBucket:"settings"})})}),document.getElementById("switcher-backdrop")?.addEventListener("click",()=>{M=!1,m(!1)}),document.getElementById("btn-close-sheet")?.addEventListener("click",()=>{M=!1,m(!1)}),document.querySelectorAll("[data-switch-account]").forEach(a=>{a.addEventListener("click",()=>{const d=a.dataset.switchAccount;d&&Te(d)})}),document.getElementById("btn-sw-refresh")?.addEventListener("click",async()=>{b("正在同步全部账号状态…",1200);try{await h?.rpc("relay.refreshQuota",{})}catch{}X="",await W(!1),m(!1)}),document.getElementById("btn-sw-best")?.addEventListener("click",async()=>{if(h){M=!1,m(!1);try{const a=await h.rpc("relay.switchBest",{handoff:!1});a?.accountId&&(b(`已切至最充裕号：${a.alias||""}`),Te(a.accountId))}catch(a){b(a instanceof Error?a.message:"切换失败"),m(!1)}}}),document.getElementById("btn-sw-acc-settings")?.addEventListener("click",()=>q("account_settings")),document.getElementById("btn-sw-relay-conn")?.addEventListener("click",()=>q("relay_settings")),document.getElementById("btn-refresh-snapshot")?.addEventListener("click",async()=>{b("正在同步电脑端状态…",1200),X="",await W(!1),m(!1)}),document.querySelectorAll("[data-open-group]").forEach(a=>{a.addEventListener("click",()=>{const d=a.dataset.openGroup;d&&(A=d,v="group_chat",he="",m(!0),we(d,!1))})}),document.getElementById("btn-back-groups")?.addEventListener("click",()=>{A=null,v="groups",m(!1),W(!0)}),document.getElementById("btn-refresh-chat")?.addEventListener("click",()=>{o&&(j="",U(o,!1))}),document.getElementById("btn-refresh-group")?.addEventListener("click",()=>{A&&(he="",we(A,!1))}),document.getElementById("btn-new-chat")?.addEventListener("click",async()=>{if(!(!o||!h))try{await h.rpc("relay.newChat",{accountId:o}),O.delete(o),ye.delete(o),j="",b("已开启新对话"),m(!0),window.setTimeout(()=>o&&void U(o,!0),1200)}catch(a){b(a instanceof Error?a.message:"开启新对话失败")}}),document.getElementById("btn-handoff-chat")?.addEventListener("click",async()=>{if(!(!o||!h)){b("正在提取上下文并切换最充裕号…");try{const a=await h.rpc("relay.switchBest",{currentAccountId:o,handoff:!0});a?.accountId&&(b(`已续聊切换至 ${a.alias||"最充裕号"}`),Te(a.accountId))}catch(a){b(a instanceof Error?a.message:"跨号续聊失败")}}}),document.getElementById("btn-approve-pending")?.addEventListener("click",()=>void Se("allow")),document.getElementById("btn-deny-pending")?.addEventListener("click",()=>void Se("deny")),document.getElementById("btn-stop-generation")?.addEventListener("click",()=>void at());const s=document.getElementById("chat-messages-scroll");s&&nt(s),document.getElementById("btn-close-lightbox")?.addEventListener("click",()=>{V=null,m(!1)}),document.getElementById("img-lightbox")?.addEventListener("click",a=>{a.target===a.currentTarget&&(V=null,m(!1))}),document.getElementById("btn-pick-photo")?.addEventListener("click",()=>{document.getElementById("chat-photo-input")?.click()}),document.getElementById("chat-photo-input")?.addEventListener("change",async a=>{const d=a.target,u=Array.from(d.files||[]).slice(0,2);d.value="";for(const f of u){if(R.length>=2)break;const k=await ft(f);k&&R.push(k)}m(!1)}),document.querySelectorAll("[data-remove-photo]").forEach(a=>{a.addEventListener("click",()=>{const d=Number(a.dataset.removePhoto);Number.isInteger(d)&&d>=0&&d<R.length&&(R.splice(d,1),m(!1))})}),document.getElementById("btn-toggle-prompts")?.addEventListener("click",()=>{Q=!Q,m(!1)}),document.querySelectorAll("[data-quick-prompt]").forEach(a=>{a.addEventListener("click",()=>{const d=document.getElementById("chat-input");if(!d)return;d.value=a.dataset.quickPrompt||"",K(d),Q=!1,m(!1);const u=document.getElementById("chat-input");u&&(u.value=a.dataset.quickPrompt||"",K(u),u.focus())})}),document.querySelectorAll("[data-mention]").forEach(a=>{a.addEventListener("click",()=>{const d=document.getElementById("group-input");if(!d)return;const u=a.dataset.mention||"";d.value=d.value?`${d.value.trimEnd()} ${u}`:u,K(d),d.focus()})});const n=document.getElementById("chat-input");n?.addEventListener("input",()=>K(n));const i=document.getElementById("group-input");i?.addEventListener("input",()=>K(i));const c=document.getElementById("app"),r=a=>{c?.classList.toggle("kb-open",a)};n?.addEventListener("focus",()=>r(!0)),n?.addEventListener("blur",()=>window.setTimeout(()=>r(!1),120)),i?.addEventListener("focus",()=>r(!0)),i?.addEventListener("blur",()=>window.setTimeout(()=>r(!1),120));const p=async()=>{const a=document.getElementById("chat-input");if(!a||!o||!h||z)return;const d=a.value.trim(),u=R.slice(0,2);if(!d&&u.length===0)return;const f=o;z=!0,a.value="",R=[],K(a),ye.set(f,{text:d||"[图片]",atMs:Date.now()}),m(!0);const k=document.getElementById("btn-send-chat");k&&(k.disabled=!0);try{await h.rpc("relay.sendChat",u.length>0?{accountId:f,text:d,attachments:u}:{accountId:f,text:d},35e3),window.setTimeout(()=>o===f&&void U(f,!0),900)}catch(L){b(L instanceof Error?L.message:"发送失败")}finally{z=!1;const L=document.getElementById("btn-send-chat");L&&(L.disabled=!1)}};document.getElementById("btn-send-chat")?.addEventListener("click",()=>void p()),n?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),p())});const g=async()=>{const a=document.getElementById("group-input");if(!a||!A||!h||z)return;const d=a.value.trim();if(!d)return;const u=A;z=!0,a.value="",K(a);const f=document.getElementById("btn-send-group");f&&(f.disabled=!0);try{await h.rpc("relay.sendGroup",{groupId:u,text:d},35e3),await we(u,!0)}catch(k){b(k instanceof Error?k.message:"群聊发送失败")}finally{z=!1;const k=document.getElementById("btn-send-group");k&&(k.disabled=!1)}};document.getElementById("btn-send-group")?.addEventListener("click",()=>void g()),i?.addEventListener("keydown",a=>{a.key==="Enter"&&!a.shiftKey&&!a.isComposing&&(a.preventDefault(),g())}),document.getElementById("btn-copy-pair-url")?.addEventListener("click",async()=>{if(!h)return;const a=ct(h.config);try{await navigator.clipboard.writeText(a),b("已复制完整配对链接，可在 Safari 直接打开")}catch{b("请直接复制浏览器地址栏链接即可",2800)}}),document.getElementById("btn-reconnect")?.addEventListener("click",()=>{h&&(Ue(h.config),b("正在重新连接…"))}),document.getElementById("btn-unpair")?.addEventListener("click",()=>{h?.destroy(),h=null,S=null,O.clear(),ge.clear(),Be.clear(),$e(),He.clear(),pe.clear(),o=null,A=null,M=!1,_=!1,R=[],V=null,dt(),b("已解除配对"),m(!1)})}window.addEventListener("message",e=>{const t=document.getElementById("space-live-iframe");if(!t||!t.contentWindow||e.source!==t.contentWindow)return;const s=e.data;!s||s.type!=="__muse_phone_space_act__"||!ke||s.nonce!==ke||v!=="spaces"||!B||G||J("clickAct",{actId:typeof s.actId=="string"?s.actId:"",label:typeof s.label=="string"?s.label:"",wantSnapshot:!1})});if("serviceWorker"in navigator&&window.location.protocol!=="file:"){let e=!1;navigator.serviceWorker.addEventListener("controllerchange",()=>{e||(e=!0,window.location.reload())}),window.addEventListener("load",()=>{navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).then(t=>{t.update().catch(()=>{}),document.addEventListener("visibilitychange",()=>{document.hidden||t.update().catch(()=>{})})}).catch(()=>{})})}const Ct=ut(),Fe=Ct||ot();Fe?Ue(Fe):m(!1);
