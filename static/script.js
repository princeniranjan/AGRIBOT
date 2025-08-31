/* Updated script.js with New Chat (server session) behavior.
   - On page load we call /new_chat to create a fresh server-side session (so the previous chat won't appear)
   - "New Chat" button creates a fresh session and clears the UI
   - /chat requests include session_id so server retains context per session
   - Existing typing/pause/resume/stop behavior preserved
*/

const chatWindow = document.getElementById('chatWindow');
const input = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');
const attachBtn = document.getElementById('attachBtn');
const fileInput = document.getElementById('fileInput');
const micBtn = document.getElementById('micBtn');
const themeBtn = document.getElementById('themeBtn');
const stopBtn = document.getElementById('stopBtn');
const clearBtn = document.getElementById('clearBtn');
const suggestionBar = document.getElementById('suggestionBar');
const voiceToggle = document.getElementById('voiceToggle');
const newChatBtn = document.getElementById('newChatBtn');

let sessionId = null; // server-side session id
const STORAGE_KEY = 'agribot_chat_v2';
let chatHistory = []; // local session memory (kept only while page/tab is open)
let recognition = null;
let listening = false;

// Typing controller for pause/resume/abort
let currentTyping = null; // { id, cancelled, paused, abortController, fullReply, typedIndex, liveElem }

/* ----------------- Utilities ----------------- */
function genId(){ return 'm_' + Math.random().toString(36).slice(2,9); }
function timeString(ts){ const d=new Date(ts); return d.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}); }
function scrollToBottom(){ chatWindow.scrollTop = chatWindow.scrollHeight; }

/* ----------------- Rendering ----------------- */
function renderMessage(msg, animate=true){
  // same rendering logic as before
  if (chatWindow.querySelector(`[data-id="${msg.id}"]`)) return;
  const wrapper = document.createElement('div');
  wrapper.className = 'msg ' + (msg.role === 'user' ? 'user' : 'bot');
  wrapper.dataset.id = msg.id;
  const avatar = document.createElement('div'); avatar.className = 'avatar';
  avatar.innerHTML = msg.role === 'user' ? "<i class='fas fa-user'></i>" : "<i class='fas fa-robot'></i>";
  const bubble = document.createElement('div'); bubble.className = 'bubble';
  if (msg.imageData && msg.role === 'user') {
    bubble.innerHTML = `<p><em>Image attached (preview). Press send to include text.)</em></p><img src="${msg.imageData}" alt="attached" />`;
  }
  if (msg.text) bubble.innerHTML += marked.parse(msg.text);
  const meta = document.createElement('div'); meta.className = 'meta';
  const ts = document.createElement('div'); ts.textContent = timeString(msg.ts);
  meta.appendChild(ts);
  const reactionsDiv = document.createElement('div'); reactionsDiv.className = 'reactions';
  for (let [k, v] of Object.entries(msg.reactions || {})) {
    const r = document.createElement('div'); r.className = 'react'; r.innerHTML = `${k} <strong>${v}</strong>`;
    r.onclick = () => addReaction(msg.id, k);
    reactionsDiv.appendChild(r);
  }
  meta.appendChild(reactionsDiv);
  const emojiPicker = document.createElement('div'); emojiPicker.className = 'emoji-picker';
  ['👍','😊','🌱','💡'].forEach(e => {
    const btn = document.createElement('div'); btn.className='emoji-btn'; btn.textContent = e;
    btn.onclick = ()=> addReaction(msg.id, e);
    emojiPicker.appendChild(btn);
  });
  meta.appendChild(emojiPicker);
  bubble.appendChild(meta);
  wrapper.appendChild(avatar);
  wrapper.appendChild(bubble);
  chatWindow.appendChild(wrapper);
  wrapper.onmouseenter = () => emojiPicker.style.opacity = 1;
  wrapper.onmouseleave = () => emojiPicker.style.opacity = '';
  setTimeout(()=>{ Prism.highlightAll(); }, 30);
  if (animate) wrapper.style.opacity = 1;
  scrollToBottom();
}

/* typing bubble helpers (same as before) */
function renderTypingBubble(tempId) {
  const wrapper = document.createElement('div');
  wrapper.className = 'msg bot typing';
  wrapper.dataset.id = tempId;
  const avatar = document.createElement('div'); avatar.className = 'avatar';
  avatar.innerHTML = "<i class='fas fa-robot'></i>";
  const bubble = document.createElement('div'); bubble.className = 'bubble';
  bubble.innerHTML = `<div class="typing-dots"><span></span><span></span><span></span></div>
                      <div class="live-text" style="margin-top:8px; white-space:pre-wrap;"></div>`;
  const meta = document.createElement('div'); meta.className = 'meta';
  const ts = document.createElement('div'); ts.textContent = timeString(Date.now());
  meta.appendChild(ts);
  bubble.appendChild(meta);
  wrapper.appendChild(avatar);
  wrapper.appendChild(bubble);
  chatWindow.appendChild(wrapper);
  scrollToBottom();
  return { id: tempId, dom: wrapper, liveElem: wrapper.querySelector('.live-text'), bubbleDOM: bubble, remove: ()=> wrapper.remove() };
}

/* ----------------- Chat ops ----------------- */
function pushMessage(msg){
  chatHistory.push(msg);
  renderMessage(msg);
  generateChips();
}

/* Push placeholder & typing bubble (now includes abort controller) */
function pushPlaceholderAndRenderTyping(abortController) {
  const id = genId();
  const placeholder = { id, role: 'bot', text: '', ts: Date.now(), reactions: {}, typing: true };
  chatHistory.push(placeholder);
  const tb = renderTypingBubble(id);
  return { id, bubbleDOM: tb.dom, liveElem: tb.liveElem, remove: tb.remove, abortController };
}

/* cancel current typing (abort fetch + remove placeholder) */
function cancelCurrentTyping() {
  if (currentTyping) {
    if (currentTyping.abortController) {
      try { currentTyping.abortController.abort(); } catch(e){}
    }
    currentTyping.cancelled = true;
    const el = chatWindow.querySelector(`[data-id="${currentTyping.id}"]`);
    if (el) el.remove();
    chatHistory = chatHistory.filter(m => m.id !== currentTyping.id);
    currentTyping = null;
    updateStopButtonIcon('pause');
  }
}

/* pause/resume helpers (same semantics as earlier) */
function pauseTyping() {
  if (!currentTyping) return;
  currentTyping.paused = true;
  if ('speechSynthesis' in window) try { speechSynthesis.cancel(); } catch(e){}
  updateStopButtonIcon('play');
}
async function resumeTyping() {
  if (!currentTyping || !currentTyping.paused) return;
  currentTyping.paused = false;
  updateStopButtonIcon('pause');
  const { id, fullReply, typedIndex, liveElem } = currentTyping;
  try {
    await typeResume(id, liveElem, fullReply, typedIndex, 20);
    if (!currentTyping.paused && !currentTyping.cancelled) finalizeTyping(id, fullReply);
  } catch (err) {
    if (err.message === 'typing-cancelled') return;
    console.error("Resume error:", err);
  }
}

/* character-by-character typing resume */
async function typeResume(msgId, liveElem, fullText, startIndex, speed = 25) {
  const chars = Array.from(fullText);
  for (let i = startIndex; i < chars.length; i++) {
    if (!currentTyping || currentTyping.cancelled || currentTyping.id !== msgId) throw new Error('typing-cancelled');
    if (currentTyping.paused) { currentTyping.typedIndex = i; return; }
    liveElem.textContent += chars[i];
    currentTyping.typedIndex = i + 1;
    scrollToBottom();
    const ch = chars[i];
    let delay = speed;
    if (ch === '.' || ch === '!' || ch === '?') delay = speed * 8;
    else if (ch === ',' || ch === ';' || ch === ':') delay = speed * 3;
    await new Promise(r => setTimeout(r, delay));
  }
}

/* finalize typing bubble into a rendered message */
function finalizeTyping(typingId, fullReply) {
  const wrapper = chatWindow.querySelector(`[data-id="${typingId}"]`);
  if (!wrapper) return;
  const bubble = wrapper.querySelector('.bubble');
  bubble.innerHTML = marked.parse(fullReply);
  const meta = document.createElement('div'); meta.className = 'meta';
  const ts = document.createElement('div'); ts.textContent = timeString(Date.now());
  meta.appendChild(ts);
  const reactionsDiv = document.createElement('div'); reactionsDiv.className = 'reactions';
  meta.appendChild(reactionsDiv);
  const emojiPicker = document.createElement('div'); emojiPicker.className = 'emoji-picker';
  ['👍','😊','🌱','💡'].forEach(e => {
    const btn = document.createElement('div'); btn.className='emoji-btn'; btn.textContent = e;
    btn.onclick = ()=> addReaction(typingId, e);
    emojiPicker.appendChild(btn);
  });
  meta.appendChild(emojiPicker);
  bubble.appendChild(meta);

  // replace placeholder in local chatHistory with final item
  const idx = chatHistory.findIndex(m => m.id === typingId);
  if (idx !== -1) chatHistory[idx] = { id: typingId, role:'bot', text: fullReply, ts: Date.now(), reactions:{} };
  else chatHistory.push({ id: typingId, role:'bot', text: fullReply, ts: Date.now(), reactions:{} });

  setTimeout(()=> Prism.highlightAll(), 30);
  if (voiceToggle.checked) speakIfAllowed(fullReply);
  currentTyping = null;
  updateStopButtonIcon('pause');
}

/* reactions */
function addReaction(msgId, emoji) {
  const msg = chatHistory.find(m => m.id === msgId);
  if (!msg) return;
  msg.reactions = msg.reactions || {};
  msg.reactions[emoji] = (msg.reactions[emoji] || 0) + 1;
  // update UI
  const wrapper = chatWindow.querySelector(`[data-id="${msgId}"]`);
  if (!wrapper) return;
  const reactionsDiv = wrapper.querySelector('.reactions');
  reactionsDiv.innerHTML = '';
  for (let [k, v] of Object.entries(msg.reactions)) {
    const r = document.createElement('div'); r.className = 'react'; r.innerHTML = `${k} <strong>${v}</strong>`;
    r.onclick = () => addReaction(msgId, k);
    reactionsDiv.appendChild(r);
  }
}

/* ----------------- Voice/TTS ----------------- */
function initSpeech() {
  if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
    micBtn.style.display = 'none';
    voiceToggle.parentElement.style.opacity = 0.6;
    return;
  }
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognition = new SpeechRecognition();
  recognition.lang = 'en-IN';
  recognition.interimResults = false;
  recognition.onresult = (e) => {
    const text = Array.from(e.results).map(r => r[0].transcript).join('');
    input.value = text;
    sendMessage();
  };
  recognition.onend = () => { listening = false; updateMicUI(); };
}
function toggleListen() {
  if (!recognition) return;
  if (!listening) { recognition.start(); listening = true; updateMicUI(); }
  else { recognition.stop(); listening = false; updateMicUI(); }
}
function updateMicUI(){
  micBtn.classList.toggle('active', listening);
  micBtn.innerHTML = listening ? "<i class='fas fa-stop'></i>" : "<i class='fas fa-microphone'></i>";
}
function speakIfAllowed(text) {
  if (!voiceToggle.checked) return;
  if (!('speechSynthesis' in window)) return;
  const ut = new SpeechSynthesisUtterance(stripMarkdown(text));
  ut.lang = 'en-US';
  ut.rate = 1;
  speechSynthesis.cancel();
  speechSynthesis.speak(ut);
}
function stripMarkdown(md) {
  return md.replace(/(\*\*|__|\*|`|~~|\[.*?\]\(.*?\))/g,'').replace(/\n/g,' ');
}

/* ----------------- Attach (no auto-send) ----------------- */
attachBtn.onclick = ()=> fileInput.click();
fileInput.onchange = (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    const imgData = reader.result;
    const userMsg = { id: genId(), role:'user', text: '[Image attached — press Send to submit]', ts: Date.now(), reactions:{}, imageData: imgData };
    pushMessage(userMsg);
    input.value = ''; // user must press send to actually submit text
  };
  reader.readAsDataURL(f);
  fileInput.value = null;
};

/* ----------------- Chips (safe) ----------------- */
function generateChips() {
  suggestionBar.innerHTML = '';
  const lastUser = [...chatHistory].reverse().find(m=>m.role==='user' && (m.text||m.imageData));
  let chips = ['Crop planning','Pest control','Irrigation','Soil test','Weather forecast'];
  if (lastUser && lastUser.text) {
    const words = lastUser.text.split(/\W+/).filter(w=>w.length>4).slice(0,5);
    const dynamic = words.map(w => `Tell me about ${w}`);
    chips = [...dynamic, ...chips].slice(0,8);
  }
  chips.forEach(c=>{
    const chip = document.createElement('div'); chip.className='chip'; chip.textContent=c;
    chip.onclick = ()=> { input.value = c; /* user must press send */ };
    suggestionBar.appendChild(chip);
  });
}

/* ----------------- Stop / Pause / Resume UI ----------------- */
function updateStopButtonIcon(mode) {
  const icon = stopBtn.querySelector('i');
  if (!icon) return;
  if (mode === 'play') icon.className = 'fas fa-play';
  else icon.className = 'fas fa-pause';
}

/* Stop button click logic:
   - If response not yet arrived (no fullReply): abort fetch, remove placeholder, add stopped message
   - If response arrived & typing in progress: toggle pause/resume
*/
stopBtn.addEventListener('click', () => {
  if (!currentTyping) return;
  if (!currentTyping.fullReply) {
    if (currentTyping.abortController) try { currentTyping.abortController.abort(); } catch(e){}
    const el = chatWindow.querySelector(`[data-id="${currentTyping.id}"]`);
    if (el) el.remove();
    chatHistory = chatHistory.filter(m => m.id !== currentTyping.id);
    currentTyping = null;
    pushMessage({ id: genId(), role:'bot', text: '⏹️ Response stopped by user.', ts: Date.now(), reactions:{} });
    updateStopButtonIcon('pause');
    return;
  }
  if (currentTyping.paused) resumeTyping(); else pauseTyping();
});

/* ----------------- New Chat (server-side session) ----------------- */
/*
  newChat() calls /new_chat, clears UI and local chatHistory, sets sessionId to returned id,
  and displays the welcome message returned from server.
*/
async function newChat() {
  // cancel any existing typing first
  if (currentTyping) cancelCurrentTyping();

  try {
    const resp = await fetch('/new_chat');
    const data = await resp.json();
    // clear UI & local memory
    chatWindow.innerHTML = '';
    chatHistory = [];
    sessionId = data.session_id;
    // render welcome returned by server
    const welcomeText = data.welcome || "Welcome!";
    const welcomeMsg = { id: genId(), role:'bot', text: welcomeText, ts: Date.now(), reactions:{} };
    pushMessage(welcomeMsg);
    // ensure we show chips for empty session
    generateChips();
  } catch (err) {
    console.error("Failed to start new chat:", err);
    // fallback welcome
    const fallback = { id: genId(), role:'bot', text: "⚠️ Couldn't start a new chat (server error).", ts: Date.now(), reactions:{} };
    pushMessage(fallback);
  }
}

/* ----------------- Send message (includes session_id) ----------------- */
async function sendMessage() {
  const text = input.value.trim();
  if (!text) return;
  // sending while currentTyping -> cancel existing typing (user overrides)
  if (currentTyping) cancelCurrentTyping();
  input.value = '';
  const userMsg = { id: genId(), role:'user', text, ts: Date.now(), reactions:{} };
  pushMessage(userMsg);

  // prepare abort controller
  const controller = new AbortController();
  const typing = pushPlaceholderAndRenderTyping(controller);
  currentTyping = { id: typing.id, cancelled:false, paused:false, abortController:controller, fullReply:null, typedIndex:0, liveElem: typing.liveElem };
  updateStopButtonIcon('pause');

  try {
    const payload = { message: text, session_id: sessionId };
    const resp = await fetch('/chat', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    if (!currentTyping || currentTyping.cancelled) { try { typing.remove(); } catch(e){}; return; }

    const data = await resp.json();
    const reply = data.reply || "⚠️ Oops — couldn't fetch a reply.";
    currentTyping.fullReply = reply;

    // hide dots
    if (typing.bubbleDOM) {
      const dots = typing.bubbleDOM.querySelector('.typing-dots');
      if (dots) dots.style.display = 'none';
    }

    // animate typing
    try {
      await typeResume(currentTyping.id, currentTyping.liveElem, reply, 0, 20);
      if (!currentTyping.paused && !currentTyping.cancelled) finalizeTyping(currentTyping.id, reply);
    } catch (err) {
      if (err.message === 'typing-cancelled') return;
      console.error("Typing error:", err);
    }

  } catch (err) {
    if (err.name === 'AbortError') return;
    console.error('SendMessage error:', err);
    try { typing.remove(); } catch(e){}
    chatHistory = chatHistory.filter(m => m.id !== typing.id);
    pushMessage({ id: genId(), role:'bot', text: "⚠️ Error connecting to server. Check your backend.", ts: Date.now(), reactions:{} });
  } finally {
    generateChips();
  }
}

/* ----------------- Event wiring & init ----------------- */
sendBtn.addEventListener('click', sendMessage);
input.addEventListener('keydown', (e)=> { if (e.key === 'Enter') sendMessage(); });
micBtn.addEventListener('click', ()=> { if (!voiceToggle.checked) voiceToggle.checked = true; toggleListen(); });
themeBtn.addEventListener('click', ()=> {
  const enabled = document.body.classList.toggle('light-mode');
  const icon = themeBtn.querySelector('i');
  if (icon) icon.className = enabled ? 'fas fa-sun' : 'fas fa-moon';
});
clearBtn.addEventListener('click', ()=> { if (confirm('Clear chat (client side)?')) { chatHistory = []; chatWindow.innerHTML = ''; generateChips(); } });
newChatBtn.addEventListener('click', newChat);

initSpeech();
// IMPORTANT: create a fresh server session on page load so previous chat is NOT re-opened
newChat();
