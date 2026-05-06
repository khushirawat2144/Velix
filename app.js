const STORAGE_KEY = "velix-state-v1";

let contacts = [
  { id: "aarav", name: "Aarav", online: true },
  { id: "meera", name: "Meera", online: false },
  { id: "zoya", name: "Zoya", online: true },
  { id: "dev", name: "Dev", online: false },
];

const defaultMessages = {
  aarav: [
    { from: "them", text: "Velix is ready. Private chats are saved only in this browser.", time: "09:20" },
    { from: "me", text: "Perfect, I want it to feel simple and secure.", time: "09:21" },
  ],
  meera: [{ from: "them", text: "Try light mode too. It has a clean, calm look.", time: "Yesterday" }],
  zoya: [{ from: "them", text: "If you turn presence off, your status will show as hidden.", time: "Sun" }],
  dev: [{ from: "them", text: "The audio and video buttons connect to your browser camera and microphone.", time: "Fri" }],
};

const textMigration = {
  "Velix ready hai. Private chat yahin browser mein save hogi.": "Velix is ready. Private chats are saved only in this browser.",
  "Perfect, mujhe simple aur secure feel chahiye.": "Perfect, I want it to feel simple and secure.",
  "Light mode bhi try karna, kaafi clean lagta hai.": "Try light mode too. It has a clean, calm look.",
  "Presence off kar doge to tum hidden dikho ge.": "If you turn presence off, your status will show as hidden.",
  "Audio aur video buttons browser camera/mic se connect karte hain.": "The audio and video buttons connect to your browser camera and microphone.",
};

const state = loadState();
let authMode = "login";
let selectedChat = "aarav";
let mediaStream = null;
let activeCallType = "video";
let socket = null;

const $ = (selector) => document.querySelector(selector);
const authScreen = $("#authScreen");
const appScreen = $("#appScreen");
const authForm = $("#authForm");
const authMessage = $("#authMessage");
const usernameInput = $("#usernameInput");
const passwordInput = $("#passwordInput");
const loginTab = $("#loginTab");
const signupTab = $("#signupTab");
const authSubmit = $("#authSubmit");
const chatList = $("#chatList");
const messageArea = $("#messageArea");
const messageForm = $("#messageForm");
const messageInput = $("#messageInput");
const newChatForm = $("#newChatForm");
const newChatInput = $("#newChatInput");
const newChatMessage = $("#newChatMessage");
const settingsPanel = $("#settingsPanel");
const presenceToggle = $("#presenceToggle");
const notificationToggle = $("#notificationToggle");
const lightModeToggle = $("#lightModeToggle");
const settingsOverlay = $("#settingsOverlay");
const callDialog = $("#callDialog");
const localVideo = $("#localVideo");
const audioFallback = $("#audioFallback");
const callMessage = $("#callMessage");

contacts = mergeContacts(contacts, state.contacts || []);

function loadState() {
  const fallback = {
    users: {},
    session: null,
    settings: { theme: "dark", showOnline: true, notifications: false },
    messages: defaultMessages,
    contacts: [],
  };

  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return stored ? { ...fallback, ...stored, messages: migrateMessages({ ...defaultMessages, ...stored.messages }) } : fallback;
  } catch {
    return fallback;
  }
}

function migrateMessages(messages) {
  return Object.fromEntries(
    Object.entries(messages).map(([chatId, chatMessages]) => [
      chatId,
      chatMessages.map((message) => ({
        ...message,
        text: textMigration[message.text] || message.text,
      })),
    ])
  );
}

function mergeContacts(baseContacts, savedContacts) {
  const byId = new Map();
  [...baseContacts, ...savedContacts].forEach((contact) => {
    byId.set(contact.id, { ...contact });
  });
  return [...byId.values()];
}

function saveContacts() {
  const starterIds = new Set(["aarav", "meera", "zoya", "dev"]);
  state.contacts = contacts.filter((contact) => !starterIds.has(contact.id));
  saveState();
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function setAuthMode(mode) {
  authMode = mode;
  loginTab.classList.toggle("active", mode === "login");
  signupTab.classList.toggle("active", mode === "signup");
  authSubmit.textContent = mode === "login" ? "Login to Velix" : "Create Velix account";
  authMessage.textContent = "";
}

function showApp() {
  authScreen.classList.add("hidden");
  appScreen.classList.remove("hidden");
  setupSocket();
  applySettings();
  renderProfile();
  renderChats();
  renderActiveChat();
}

function renderProfile() {
  const user = state.session || "You";
  $("#currentUserName").textContent = user;
  $("#profileName").textContent = user;
  $("#profileAvatar").textContent = user.slice(0, 1).toUpperCase();
  $("#profileStatus").textContent = state.settings.showOnline ? "Online" : "Hidden";
  presenceToggle.checked = state.settings.showOnline;
  notificationToggle.checked = state.settings.notifications;
  lightModeToggle.checked = state.settings.theme === "light";
}

function renderChats() {
  const query = $("#searchInput").value.trim().toLowerCase();
  chatList.innerHTML = "";

  contacts
    .filter((contact) => contact.name.toLowerCase().includes(query))
    .forEach((contact) => {
      const lastMessage = state.messages[contact.id]?.at(-1);
      const item = document.createElement("button");
      item.type = "button";
      item.className = `chat-item ${selectedChat === contact.id ? "active" : ""}`;
      item.innerHTML = `
        <div class="avatar">${contact.name[0]}</div>
        <div class="chat-meta">
          <strong>${contact.name}</strong>
          <span class="chat-preview">${lastMessage ? escapeHtml(lastMessage.text) : "No messages yet"}</span>
        </div>
        <span class="status-dot ${contact.online ? "online" : ""}" title="${contact.online ? "Online" : "Offline"}"></span>
      `;
      item.addEventListener("click", () => {
        selectedChat = contact.id;
        renderChats();
        renderActiveChat();
      });
      chatList.appendChild(item);
    });
}

function renderActiveChat() {
  const contact = contacts.find((item) => item.id === selectedChat);
  if (!contact) return;
  $("#contactName").textContent = contact.name;
  $("#contactAvatar").textContent = contact.name[0];
  $("#contactStatus").textContent = contact.online ? "Online" : "Offline";

  messageArea.innerHTML = "";
  (state.messages[selectedChat] || []).forEach((message) => {
    const bubble = document.createElement("article");
    bubble.className = `message ${message.from === "me" ? "mine" : ""}`;
    const delivery = message.from === "me" ? ` - ${message.status || "Seen"}` : "";
    bubble.innerHTML = `${escapeHtml(message.text)}<small>${message.time}${delivery}</small>`;
    messageArea.appendChild(bubble);
  });
  messageArea.scrollTop = messageArea.scrollHeight;
  markOpenChatSeen();
}

function applySettings() {
  document.body.classList.toggle("light", state.settings.theme === "light");
  $("#themeToggle").textContent = state.settings.theme === "light" ? "Light" : "Dark";
}

function authenticate(event) {
  event.preventDefault();
  const username = usernameInput.value.trim();
  const passcode = passwordInput.value;

  if (authMode === "signup") {
    if (state.users[username]) {
      authMessage.textContent = "This username already exists.";
      return;
    }
    state.users[username] = { passcode };
    state.session = username;
    saveState();
    showApp();
    return;
  }

  if (!state.users[username] || state.users[username].passcode !== passcode) {
    authMessage.textContent = "Username or passcode is incorrect. Use Sign up if you are new.";
    return;
  }

  state.session = username;
  saveState();
  showApp();
}

function sendMessage(event) {
  event.preventDefault();
  const text = messageInput.value.trim();
  if (!text) return;

  state.messages[selectedChat] = state.messages[selectedChat] || [];
  const message = {
    id: crypto.randomUUID(),
    from: "me",
    text,
    status: socket?.connected ? "Sending" : "Sent",
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
  };
  state.messages[selectedChat].push(message);
  messageInput.value = "";
  saveState();
  renderChats();
  renderActiveChat();

  if (socket?.connected) {
    socket.emit("message:send", { id: message.id, to: selectedChat, text, time: message.time }, (receipt) => {
      message.status = receipt?.status || "Sent";
      saveState();
      renderChats();
      renderActiveChat();
    });
  } else {
    maybeNotify("Message sent privately", text);
    markSeenWhenOnline(selectedChat, message);
  }
}

function markSeenWhenOnline(chatId, message) {
  const contact = contacts.find((item) => item.id === chatId);
  if (!contact?.online) return;

  window.setTimeout(() => {
    message.status = "Seen";
    saveState();
    if (selectedChat === chatId) {
      renderChats();
      renderActiveChat();
    }
  }, 1100);
}

function openSettings() {
  settingsOverlay.classList.remove("hidden");
  settingsPanel.classList.remove("hidden");
}

function closeSettingsPanel() {
  settingsOverlay.classList.add("hidden");
  settingsPanel.classList.add("hidden");
}

function addNewChat(event) {
  event.preventDefault();
  const username = newChatInput.value.trim();
  const id = username.toLowerCase();

  if (!id) return;
  if (id === state.session.toLowerCase()) {
    newChatMessage.textContent = "You cannot start a chat with yourself.";
    return;
  }

  const contact = ensureContact(username, false);
  selectedChat = contact.id;
  newChatInput.value = "";
  newChatMessage.textContent = "Chat added.";
  saveContacts();
  renderChats();
  renderActiveChat();
}

function setupSocket() {
  if (socket || typeof io === "undefined" || !state.session) return;

  socket = io();
  socket.on("connect", () => {
    socket.emit("user:online", { username: state.session, showOnline: state.settings.showOnline });
  });

  socket.on("presence:update", (users) => {
    users.forEach((user) => {
      if (user.username !== state.session.toLowerCase()) {
        ensureContact(user.username, user.online);
      }
    });
    saveContacts();
    renderChats();
    renderActiveChat();
  });

  socket.on("message:receive", (message) => {
    ensureContact(message.from, true);
    state.messages[message.from.toLowerCase()] = state.messages[message.from.toLowerCase()] || [];
    state.messages[message.from.toLowerCase()].push({
      id: message.id,
      from: "them",
      text: message.text,
      time: message.time,
    });
    saveState();
    renderChats();
    renderActiveChat();

    if (selectedChat === message.from.toLowerCase()) {
      socket.emit("message:seen", { id: message.id, from: message.from });
    }
  });

  socket.on("notification:push", ({ title, body }) => {
    maybeNotify(title, body);
  });

  socket.on("message:seen", ({ id, by }) => {
    const chatMessages = state.messages[by.toLowerCase()] || [];
    const message = chatMessages.find((item) => item.id === id);
    if (!message) return;
    message.status = "Seen";
    saveState();
    renderChats();
    renderActiveChat();
  });
}

function ensureContact(username, online) {
  const id = username.toLowerCase();
  const existing = contacts.find((contact) => contact.id === id);
  if (existing) {
    existing.online = online;
    return existing;
  }

  const contact = { id, name: username, online };
  contacts = [contact, ...contacts];
  saveContacts();
  return contact;
}

function markOpenChatSeen() {
  if (!socket?.connected) return;
  const unreadMessages = (state.messages[selectedChat] || []).filter((message) => message.from === "them" && message.id);
  unreadMessages.forEach((message) => {
    socket.emit("message:seen", { id: message.id, from: selectedChat });
  });
}

function maybeNotify(title, body) {
  if (!state.settings.notifications || Notification.permission !== "granted") return;
  new Notification(title, { body, tag: "velix-message" });
}

async function toggleNotifications(checked) {
  if (!("Notification" in window)) {
    notificationToggle.checked = false;
    alert("Notifications are not supported in this browser.");
    return;
  }

  if (checked) {
    const permission = await Notification.requestPermission();
    state.settings.notifications = permission === "granted";
    notificationToggle.checked = state.settings.notifications;
  } else {
    state.settings.notifications = false;
  }
  saveState();
}

async function startCall(type) {
  activeCallType = type;
  const contact = contacts.find((item) => item.id === selectedChat);
  $("#callMode").textContent = type === "video" ? "Video call" : "Audio call";
  $("#callContact").textContent = contact.name;
  callMessage.textContent = "Allow browser permission to start your local preview.";
  audioFallback.classList.toggle("hidden", type === "video");
  localVideo.classList.toggle("hidden", type !== "video");
  $("#cameraBtn").classList.toggle("hidden", type !== "video");

  callDialog.showModal();

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({ video: type === "video", audio: true });
    localVideo.srcObject = mediaStream;
    callMessage.textContent = "Call preview is active. Real remote calling needs a WebRTC signaling server.";
  } catch (error) {
    callMessage.textContent = "Camera or microphone permission was blocked, or no device is available.";
    audioFallback.classList.remove("hidden");
    localVideo.classList.add("hidden");
  }
}

function endCall() {
  mediaStream?.getTracks().forEach((track) => track.stop());
  mediaStream = null;
  localVideo.srcObject = null;
  callDialog.close();
}

function toggleTrack(kind) {
  if (!mediaStream) return;
  mediaStream.getTracks().filter((track) => track.kind === kind).forEach((track) => {
    track.enabled = !track.enabled;
    const button = kind === "audio" ? $("#muteBtn") : $("#cameraBtn");
    button.textContent = kind === "audio" ? (track.enabled ? "Mic on" : "Mic off") : track.enabled ? "Camera on" : "Camera off";
  });
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  })[char]);
}

loginTab.addEventListener("click", () => setAuthMode("login"));
signupTab.addEventListener("click", () => setAuthMode("signup"));
authForm.addEventListener("submit", authenticate);
messageForm.addEventListener("submit", sendMessage);
newChatForm.addEventListener("submit", addNewChat);
$("#searchInput").addEventListener("input", renderChats);
$("#themeToggle").addEventListener("click", () => {
  state.settings.theme = state.settings.theme === "light" ? "dark" : "light";
  saveState();
  applySettings();
  renderProfile();
});
$("#settingsBtn").addEventListener("click", openSettings);
$("#closeSettings").addEventListener("click", closeSettingsPanel);
settingsOverlay.addEventListener("click", closeSettingsPanel);
presenceToggle.addEventListener("change", () => {
  state.settings.showOnline = presenceToggle.checked;
  saveState();
  renderProfile();
  socket?.emit("presence:set", { username: state.session, showOnline: state.settings.showOnline });
});
lightModeToggle.addEventListener("change", () => {
  state.settings.theme = lightModeToggle.checked ? "light" : "dark";
  saveState();
  applySettings();
});
notificationToggle.addEventListener("change", (event) => toggleNotifications(event.target.checked));
$("#notifyBtn").addEventListener("click", () => toggleNotifications(true));
$("#audioCallBtn").addEventListener("click", () => startCall("audio"));
$("#videoCallBtn").addEventListener("click", () => startCall("video"));
$("#endCallBtn").addEventListener("click", endCall);
$("#muteBtn").addEventListener("click", () => toggleTrack("audio"));
$("#cameraBtn").addEventListener("click", () => toggleTrack("video"));
$("#logoutBtn").addEventListener("click", () => {
  socket?.disconnect();
  socket = null;
  state.session = null;
  saveState();
  appScreen.classList.add("hidden");
  authScreen.classList.remove("hidden");
});

if (state.session) showApp();
else applySettings();
