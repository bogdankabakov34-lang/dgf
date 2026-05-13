// Глобальные переменные
let currentUser = null;
let currentCommunityId = null;
let currentChatUserId = null;
let allCommunities = [];
let currentPostMedia = null;
let currentCommunityPostMedia = null;

// WebRTC переменные
let localStream = null;
let peerConnection = null;
let socket = null;
let currentCallUserId = null;

// DOM элементы
const authPanel = document.getElementById('authPanel');
const mainApp = document.getElementById('mainApp');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const loginError = document.getElementById('loginError');
const regError = document.getElementById('regError');
const logoutBtn = document.getElementById('logoutBtn');
const postContent = document.getElementById('postContent');
const publishPostBtn = document.getElementById('publishPostBtn');
const postsList = document.getElementById('postsList');
const profileNameSpan = document.getElementById('profileName');
const profileUsernameSpan = document.getElementById('profileUsername');
const profileAvatar = document.getElementById('profileAvatar');
const userFullname = document.getElementById('userFullname');
const userAvatarSmall = document.getElementById('userAvatarSmall');
const postsCountSpan = document.getElementById('postsCount');
const followersCountSpan = document.getElementById('followersCount');
const followingCountSpan = document.getElementById('followingCount');
const searchUserInput = document.getElementById('searchUser');
const searchResultsDiv = document.getElementById('searchResults');
const communitiesContainer = document.getElementById('communitiesContainer');
const createCommunityBtn = document.getElementById('createCommunityBtn');
const communityName = document.getElementById('communityName');
const communityDesc = document.getElementById('communityDesc');
const communityPrivate = document.getElementById('communityPrivate');
const communityPassword = document.getElementById('communityPassword');
const dialogsListEl = document.getElementById('dialogsList');
const chatMessagesDiv = document.getElementById('chatMessages');
const chatForm = document.getElementById('chatForm');
const messageInput = document.getElementById('messageInput');
const sendMessageBtn = document.getElementById('sendMessageBtn');
const editProfileBtn = document.getElementById('editProfileBtn');
const editProfileModal = document.getElementById('editProfileModal');
const closeModal = document.querySelector('.close');
const avatarUpload = document.getElementById('avatarUpload');
const previewAvatar = document.getElementById('previewAvatar');
const editFullname = document.getElementById('editFullname');
const editBio = document.getElementById('editBio');
const saveProfileBtn = document.getElementById('saveProfileBtn');
const quickDialogsDiv = document.getElementById('quickDialogs');
const quickCommunitiesDiv = document.getElementById('quickCommunities');
const trendingPostsDiv = document.getElementById('trendingPosts');
const selectedCommunityView = document.getElementById('selectedCommunityView');
const communityPostsList = document.getElementById('communityPostsList');
const communityPostContent = document.getElementById('communityPostContent');
const publishCommunityPostBtn = document.getElementById('publishCommunityPostBtn');
const backToCommunitiesBtn = document.getElementById('backToCommunitiesBtn');
const themeToggle = document.getElementById('themeToggle');
const communitySearchInput = document.getElementById('communitySearch');
const attachMediaBtn = document.getElementById('attachMediaBtn');
const postMediaInput = document.getElementById('postMedia');
const mediaPreview = document.getElementById('mediaPreview');
const attachCommunityMediaBtn = document.getElementById('attachCommunityMediaBtn');
const communityMediaInput = document.getElementById('communityMedia');
const communityMediaPreview = document.getElementById('communityMediaPreview');
const startCallBtn = document.getElementById('startCallBtn');
const callModal = document.getElementById('callModal');
const hangupCallBtn = document.getElementById('hangupCallBtn');
const localVideo = document.getElementById('localVideo');
const remoteVideo = document.getElementById('remoteVideo');
const callWithName = document.getElementById('callWithName');

// --- Вспомогательные функции ---
function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>]/g, m => m === '&' ? '&amp;' : (m === '<' ? '&lt;' : '&gt;'));
}

function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// --- Тёмная тема ---
const loadTheme = () => {
    const saved = localStorage.getItem('theme');
    if (saved === 'dark') {
        document.body.classList.add('dark');
        themeToggle.innerHTML = '<i class="fas fa-sun"></i>';
    } else {
        document.body.classList.remove('dark');
        themeToggle.innerHTML = '<i class="fas fa-moon"></i>';
    }
};
if (themeToggle) {
    themeToggle.addEventListener('click', () => {
        if (document.body.classList.contains('dark')) {
            document.body.classList.remove('dark');
            localStorage.setItem('theme', 'light');
            themeToggle.innerHTML = '<i class="fas fa-moon"></i>';
        } else {
            document.body.classList.add('dark');
            localStorage.setItem('theme', 'dark');
            themeToggle.innerHTML = '<i class="fas fa-sun"></i>';
        }
    });
    loadTheme();
}

// --- Показ/скрытие пароля для сообщества ---
if (communityPrivate && communityPassword) {
    communityPrivate.addEventListener('change', () => {
        communityPassword.style.display = communityPrivate.checked ? 'block' : 'none';
    });
}

// --- Вкладки ---
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('feedView').style.display = tab === 'feed' ? 'block' : 'none';
        document.getElementById('communitiesView').style.display = tab === 'communities' ? 'block' : 'none';
        document.getElementById('messagesView').style.display = tab === 'messages' ? 'block' : 'none';
        if (tab === 'communities') { loadCommunities(); selectedCommunityView.style.display = 'none'; }
        if (tab === 'messages') loadDialogs();
    });
});

// --- Регистрация / Логин ---
document.getElementById('loginTab')?.addEventListener('click', () => {
    loginForm.style.display = 'block';
    registerForm.style.display = 'none';
});
document.getElementById('registerTab')?.addEventListener('click', () => {
    loginForm.style.display = 'none';
    registerForm.style.display = 'block';
});

registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullname = document.getElementById('regFullname').value;
    const username = document.getElementById('regUsername').value;
    const email = document.getElementById('regEmail').value;
    const password = document.getElementById('regPassword').value;
    try {
        const res = await fetch('/api/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fullname, username, email, password })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        alert('Регистрация успешна! Войдите.');
        document.getElementById('loginTab').click();
        registerForm.reset();
    } catch (err) { regError.innerText = err.message; }
});

loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const login = document.getElementById('loginUsername').value;
    const password = document.getElementById('loginPassword').value;
    try {
        const res = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ login, password })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        currentUser = data;
        await loadApp();
    } catch (err) { loginError.innerText = err.message; }
});

logoutBtn.addEventListener('click', async () => {
    await fetch('/api/logout', { method: 'POST' });
    authPanel.style.display = 'flex';
    mainApp.style.display = 'none';
    if (socket) socket.disconnect();
    currentUser = null;
});

// --- Загрузка приложения ---
async function loadApp() {
    const meRes = await fetch('/api/me');
    if (!meRes.ok) throw new Error('Сессия истекла');
    currentUser = await meRes.json();
    authPanel.style.display = 'none';
    mainApp.style.display = 'block';
    userFullname.innerText = currentUser.fullname;
    userAvatarSmall.src = currentUser.avatar || '/default-avatar.png';
    await loadProfile(currentUser.id);
    await loadFeed();
    await loadSearchResults('');
    await loadQuickDialogs();
    await loadQuickCommunities();
    await loadTrending();
    document.querySelector('.tab-btn[data-tab="feed"]').click();
    
    // Инициализация Socket.IO
    socket = io();
    socket.emit('register', currentUser.id);
    
    socket.on('incoming_call', async ({ from, offer }) => {
        if (confirm(`Входящий звонок от пользователя. Принять?`)) {
            await startCall(from, true, offer);
        } else {
            socket.emit('hangup', { to: from });
        }
    });
    
    socket.on('call_answered', async ({ from, answer }) => {
        if (peerConnection) {
            await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
        }
    });
    
    socket.on('ice_candidate', async ({ from, candidate }) => {
        if (peerConnection) {
            await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
        }
    });
    
    socket.on('hangup', ({ from }) => {
        endCall();
        alert('Собеседник завершил звонок');
    });
}

// --- Профиль и редактор ---
async function loadProfile(userId) {
    const res = await fetch(`/api/profile/${userId}`);
    const profile = await res.json();
    profileNameSpan.innerText = profile.fullname;
    profileUsernameSpan.innerText = profile.username;
    profileAvatar.src = profile.avatar || '/default-avatar.png';
    postsCountSpan.innerText = profile.posts_count;
    followersCountSpan.innerText = profile.followers;
    followingCountSpan.innerText = profile.following;
}

editProfileBtn.addEventListener('click', () => {
    editFullname.value = currentUser.fullname;
    editBio.value = currentUser.bio || '';
    previewAvatar.src = currentUser.avatar || '/default-avatar.png';
    editProfileModal.style.display = 'flex';
});
closeModal.addEventListener('click', () => editProfileModal.style.display = 'none');
window.addEventListener('click', (e) => { if (e.target === editProfileModal) editProfileModal.style.display = 'none'; });

avatarUpload.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = (ev) => { previewAvatar.src = ev.target.result; };
        reader.readAsDataURL(file);
    }
});
saveProfileBtn.addEventListener('click', async () => {
    let avatar = currentUser.avatar;
    if (avatarUpload.files.length) avatar = previewAvatar.src;
    const fullname = editFullname.value;
    const bio = editBio.value;
    const res = await fetch('/api/profile/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullname, avatar, bio })
    });
    if (res.ok) {
        alert('Профиль обновлён');
        currentUser.fullname = fullname;
        currentUser.avatar = avatar;
        currentUser.bio = bio;
        userFullname.innerText = fullname;
        userAvatarSmall.src = avatar;
        await loadProfile(currentUser.id);
        editProfileModal.style.display = 'none';
    } else alert('Ошибка');
});

// --- Медиа для постов ---
if (attachMediaBtn && postMediaInput) {
    attachMediaBtn.addEventListener('click', () => postMediaInput.click());
    postMediaInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (file) {
            const base64 = await fileToBase64(file);
            currentPostMedia = base64;
            if (file.type.startsWith('image/')) {
                mediaPreview.innerHTML = `<img src="${base64}" style="max-width:100%; max-height:200px; border-radius:12px;">`;
            } else if (file.type.startsWith('video/')) {
                mediaPreview.innerHTML = `<video src="${base64}" controls style="max-width:100%; max-height:200px; border-radius:12px;"></video>`;
            }
        }
    });
}

// --- Лента постов ---
async function loadFeed() {
    const res = await fetch('/api/posts');
    const posts = await res.json();
    postsList.innerHTML = '';
    for (const post of posts) {
        const postDiv = document.createElement('div');
        postDiv.className = 'card post-card';
        const date = new Date(post.created_at).toLocaleString();
        const likeClass = post.liked_by_me ? 'liked' : '';
        const likeIcon = post.liked_by_me ? 'fas fa-heart' : 'far fa-heart';
        const isAuthor = post.user_id === currentUser.id;
        let mediaHtml = '';
        if (post.media) {
            if (post.media.startsWith('data:image')) {
                mediaHtml = `<div class="post-media"><img src="${post.media}" style="max-width:100%; border-radius:12px; margin-top:8px;"></div>`;
            } else if (post.media.startsWith('data:video')) {
                mediaHtml = `<div class="post-media"><video src="${post.media}" controls style="max-width:100%; border-radius:12px; margin-top:8px;"></video></div>`;
            }
        }
        postDiv.innerHTML = `
            <div class="post-header">
                <img class="post-avatar" src="${post.avatar || '/default-avatar.png'}">
                <div>
                    <div class="post-author">${escapeHtml(post.fullname)} (@${escapeHtml(post.username)})</div>
                    <div class="post-time">${date}</div>
                </div>
                ${isAuthor ? `<div style="margin-left:auto;">
                    <button class="edit-post-btn" data-id="${post.id}" data-content="${escapeHtml(post.content)}" data-media="${post.media || ''}"><i class="fas fa-edit"></i></button>
                    <button class="delete-post-btn" data-id="${post.id}"><i class="fas fa-trash"></i></button>
                </div>` : ''}
            </div>
            <div class="post-content" id="post-content-${post.id}">${escapeHtml(post.content)}</div>
            ${mediaHtml}
            <div class="post-actions">
                <button class="action-btn like-btn" data-id="${post.id}">
                    <i class="${likeIcon}"></i> <span class="like-count">${post.likes_count}</span>
                </button>
                <button class="action-btn comment-toggle" data-id="${post.id}">
                    <i class="far fa-comment"></i> <span>${post.comments_count}</span>
                </button>
            </div>
            <div class="comments-section" id="comments-${post.id}">
                ${post.comments.map(c => `
                    <div class="comment-item">
                        <img class="comment-avatar" src="${c.avatar || '/default-avatar.png'}">
                        <div class="comment-text"><b>${escapeHtml(c.username)}</b> ${escapeHtml(c.content)}</div>
                    </div>
                `).join('')}
                <form class="comment-form" data-id="${post.id}">
                    <input type="text" placeholder="Написать комментарий..." class="comment-input" required>
                    <button type="submit" class="comment-submit"><i class="fas fa-paper-plane"></i></button>
                </form>
            </div>
        `;
        postsList.appendChild(postDiv);
    }
    attachPostEvents();
}

function attachPostEvents() {
    document.querySelectorAll('.like-btn').forEach(btn => {
        btn.removeEventListener('click', likeHandler);
        btn.addEventListener('click', likeHandler);
    });
    document.querySelectorAll('.comment-form').forEach(form => {
        form.removeEventListener('submit', commentHandler);
        form.addEventListener('submit', commentHandler);
    });
    document.querySelectorAll('.edit-post-btn').forEach(btn => {
        btn.removeEventListener('click', editPostHandler);
        btn.addEventListener('click', editPostHandler);
    });
    document.querySelectorAll('.delete-post-btn').forEach(btn => {
        btn.removeEventListener('click', deletePostHandler);
        btn.addEventListener('click', deletePostHandler);
    });
}

async function likeHandler(e) {
    const btn = e.currentTarget;
    const icon = btn.querySelector('i');
    icon.classList.add('like-animation');
    setTimeout(() => icon.classList.remove('like-animation'), 300);
    const postId = btn.dataset.id;
    const res = await fetch(`/api/posts/${postId}/like`, { method: 'POST' });
    if (res.ok) await loadFeed();
}

async function commentHandler(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const postId = form.dataset.id;
    const input = form.querySelector('.comment-input');
    const content = input.value.trim();
    if (!content) return;
    const res = await fetch(`/api/posts/${postId}/comment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content })
    });
    if (res.ok) await loadFeed();
}

async function editPostHandler(e) {
    const btn = e.currentTarget;
    const postId = btn.dataset.id;
    const oldContent = btn.dataset.content;
    const newContent = prompt('Редактировать пост:', oldContent);
    if (newContent && newContent.trim() !== oldContent) {
        const res = await fetch(`/api/posts/${postId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: newContent.trim(), media: null })
        });
        if (res.ok) await loadFeed();
        else alert('Ошибка редактирования');
    }
}

async function deletePostHandler(e) {
    const btn = e.currentTarget;
    const postId = btn.dataset.id;
    if (confirm('Удалить пост?')) {
        await fetch(`/api/posts/${postId}`, { method: 'DELETE' });
        await loadFeed();
        await loadProfile(currentUser.id);
    }
}

publishPostBtn.addEventListener('click', async () => {
    const content = postContent.value.trim();
    if (!content && !currentPostMedia) return alert('Напишите текст или прикрепите медиа');
    const res = await fetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: content || '', media: currentPostMedia || null })
    });
    if (res.ok) {
        postContent.value = '';
        currentPostMedia = null;
        if (mediaPreview) mediaPreview.innerHTML = '';
        if (postMediaInput) postMediaInput.value = '';
        await loadFeed();
        await loadProfile(currentUser.id);
    } else alert('Ошибка');
});

// --- Поиск друзей ---
let searchTimeout;
searchUserInput.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => loadSearchResults(e.target.value), 300);
});

async function loadSearchResults(query) {
    if (!query.trim()) { searchResultsDiv.innerHTML = ''; return; }
    const res = await fetch(`/api/users/search?q=${encodeURIComponent(query)}`);
    const users = await res.json();
    searchResultsDiv.innerHTML = users.map(u => `
        <div class="search-item">
            <span><img src="${u.avatar || '/default-avatar.png'}" style="width:32px;border-radius:50%;"> ${escapeHtml(u.fullname)} (@${escapeHtml(u.username)})</span>
            <button class="follow-btn" data-id="${u.id}" data-following="${u.is_following}">${u.is_following ? 'Отписаться' : 'Подписаться'}</button>
        </div>
    `).join('');
    document.querySelectorAll('.follow-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const userId = btn.dataset.id;
            const res = await fetch(`/api/users/${userId}/follow`, { method: 'POST' });
            if (res.ok) {
                await loadSearchResults(searchUserInput.value);
                if (userId == currentUser.id) await loadProfile(currentUser.id);
            }
        });
    });
}

// --- Сообщества (функции будут во второй части) ---
// Заглушки для сообществ, чтобы не сломать порядок
async function loadCommunities() {
    // полная реализация во второй части
}
async function viewCommunity(commId) {}
// Продолжение во второй части
// ========== СООБЩЕСТВА (полная реализация) ==========

async function loadCommunities() {
    const res = await fetch('/api/communities');
    allCommunities = await res.json();
    renderCommunitiesList(allCommunities);
}

function renderCommunitiesList(communities) {
    if (!communitiesContainer) return;
    communitiesContainer.innerHTML = communities.map(c => `
        <div class="card community-card">
            <img src="${c.avatar}" class="community-avatar" style="width:60px;height:60px;border-radius:50%;object-fit:cover;">
            <h3>${escapeHtml(c.name)}</h3>
            <p>${escapeHtml(c.description)}</p>
            <p>👥 ${c.members_count} участников</p>
            ${c.is_private ? '<p><i class="fas fa-lock"></i> Закрытое</p>' : ''}
            ${c.is_member ? 
                `<button class="leave-comm-btn" data-id="${c.id}">Покинуть</button>` :
                `<button class="join-comm-btn" data-id="${c.id}">Вступить</button>`
            }
            <button class="view-comm-btn" data-id="${c.id}">Просмотр</button>
        </div>
    `).join('');
    
    document.querySelectorAll('.join-comm-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const id = btn.dataset.id;
            const res = await fetch(`/api/communities/${id}/join`, { method: 'POST' });
            if (res.status === 400) {
                const err = await res.json();
                if (err.error && err.error.includes('пароль')) {
                    const pwd = prompt('Сообщество закрытое. Введите пароль:');
                    if (pwd) {
                        const pwdRes = await fetch(`/api/communities/${id}/join-with-password`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ password: pwd })
                        });
                        if (pwdRes.ok) alert('Вы вступили!'); else alert('Неверный пароль');
                        await loadCommunities();
                    }
                } else alert(err.error);
            } else if (res.ok) {
                await loadCommunities();
            }
        });
    });
    
    document.querySelectorAll('.leave-comm-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            await fetch(`/api/communities/${btn.dataset.id}/join`, { method: 'DELETE' });
            await loadCommunities();
        });
    });
    
    document.querySelectorAll('.view-comm-btn').forEach(btn => {
        btn.addEventListener('click', () => viewCommunity(btn.dataset.id));
    });
}

if (communitySearchInput) {
    communitySearchInput.addEventListener('input', (e) => {
        const q = e.target.value.toLowerCase();
        const filtered = allCommunities.filter(c => c.name.toLowerCase().includes(q) || (c.description && c.description.toLowerCase().includes(q)));
        renderCommunitiesList(filtered);
    });
}

createCommunityBtn.addEventListener('click', async () => {
    const name = communityName.value.trim();
    const description = communityDesc.value.trim();
    const isPrivate = communityPrivate.checked;
    let password = null;
    if (isPrivate) password = communityPassword.value;
    if (!name) return alert('Введите название');
    if (isPrivate && !password) return alert('Укажите пароль для закрытого сообщества');
    const res = await fetch('/api/communities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description, is_private: isPrivate, password })
    });
    if (res.ok) {
        communityName.value = '';
        communityDesc.value = '';
        communityPrivate.checked = false;
        communityPassword.style.display = 'none';
        communityPassword.value = '';
        await loadCommunities();
    } else alert('Ошибка создания');
});

async function viewCommunity(commId) {
    currentCommunityId = commId;
    const res = await fetch(`/api/communities/${commId}`);
    const data = await res.json();
    const { community, posts, needPassword } = data;
    
    if (needPassword && !community.is_member) {
        const pwd = prompt(`Сообщество "${community.name}" закрытое. Введите пароль:`);
        if (pwd) {
            const joinRes = await fetch(`/api/communities/${commId}/join-with-password`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: pwd })
            });
            if (joinRes.ok) {
                alert('Вы вступили!');
                await viewCommunity(commId);
            } else alert('Неверный пароль');
        }
        return;
    }
    
    document.getElementById('communitiesContainer').style.display = 'none';
    selectedCommunityView.style.display = 'block';
    let avatarHtml = `<img src="${community.avatar}" class="community-avatar" style="width:80px;height:80px;border-radius:50%;object-fit:cover;">`;
    if (community.creator_id === currentUser.id) {
        avatarHtml += `<button id="changeCommunityAvatarBtn" class="btn-secondary" style="display:block; margin-top:8px;">Сменить аватар</button>`;
    }
    communityPostsList.innerHTML = `
        <div class="card">
            ${avatarHtml}
            <h3>${escapeHtml(community.name)}</h3>
            <p>${escapeHtml(community.description)}</p>
            ${community.is_private ? '<p><i class="fas fa-lock"></i> Закрытое сообщество</p>' : ''}
        </div>
    `;
    
    for (const post of posts) {
        const postDiv = document.createElement('div');
        postDiv.className = 'card community-post-card';
        const likeClass = post.liked_by_me ? 'liked' : '';
        const likeIcon = post.liked_by_me ? 'fas fa-heart' : 'far fa-heart';
        const isAuthor = post.user_id === currentUser.id;
        let mediaHtml = '';
        if (post.media) {
            if (post.media.startsWith('data:image')) {
                mediaHtml = `<div class="post-media"><img src="${post.media}" style="max-width:100%; border-radius:12px; margin-top:8px;"></div>`;
            } else if (post.media.startsWith('data:video')) {
                mediaHtml = `<div class="post-media"><video src="${post.media}" controls style="max-width:100%; border-radius:12px; margin-top:8px;"></video></div>`;
            }
        }
        postDiv.innerHTML = `
            <div class="post-header">
                <img class="post-avatar" src="${post.avatar || '/default-avatar.png'}">
                <div><b>${escapeHtml(post.fullname)}</b> <small>${new Date(post.created_at).toLocaleString()}</small></div>
                ${isAuthor ? `<div style="margin-left:auto;">
                    <button class="edit-comm-post-btn" data-id="${post.id}" data-content="${escapeHtml(post.content)}"><i class="fas fa-edit"></i></button>
                    <button class="delete-comm-post-btn" data-id="${post.id}"><i class="fas fa-trash"></i></button>
                </div>` : ''}
            </div>
            <div class="post-content">${escapeHtml(post.content)}</div>
            ${mediaHtml}
            <div class="post-actions">
                <button class="action-btn comm-like-btn" data-id="${post.id}">
                    <i class="${likeIcon}"></i> <span>${post.likes_count || 0}</span>
                </button>
                <button class="action-btn comm-comment-toggle" data-id="${post.id}">
                    <i class="far fa-comment"></i> <span>Комментарии</span>
                </button>
            </div>
            <div class="community-comments-section" id="comm-comments-${post.id}" style="display:none;"></div>
        `;
        communityPostsList.appendChild(postDiv);
    }
    
    attachCommunityEvents();
    
    const changeAvatarBtn = document.getElementById('changeCommunityAvatarBtn');
    if (changeAvatarBtn) {
        changeAvatarBtn.addEventListener('click', async () => {
            const fileInput = document.createElement('input');
            fileInput.type = 'file';
            fileInput.accept = 'image/*';
            fileInput.onchange = async (e) => {
                const file = e.target.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = async (ev) => {
                    const base64 = ev.target.result;
                    const res = await fetch(`/api/communities/${commId}/avatar`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ avatar: base64 })
                    });
                    if (res.ok) {
                        alert('Аватар обновлён');
                        await viewCommunity(commId);
                    } else alert('Ошибка');
                };
                reader.readAsDataURL(file);
            };
            fileInput.click();
        });
    }
}

function attachCommunityEvents() {
    document.querySelectorAll('.comm-like-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const icon = btn.querySelector('i');
            icon.classList.add('like-animation');
            setTimeout(() => icon.classList.remove('like-animation'), 300);
            const postId = btn.dataset.id;
            await fetch(`/api/community-posts/${postId}/like`, { method: 'POST' });
            await viewCommunity(currentCommunityId);
        });
    });
    
    document.querySelectorAll('.comm-comment-toggle').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const postId = btn.dataset.id;
            const commentsDiv = document.getElementById(`comm-comments-${postId}`);
            if (commentsDiv.style.display === 'none') {
                const res = await fetch(`/api/community-posts/${postId}/comments`);
                const comments = await res.json();
                commentsDiv.innerHTML = comments.map(c => `
                    <div class="comment-item">
                        <img class="comment-avatar" src="${c.avatar || '/default-avatar.png'}">
                        <div class="comment-text"><b>${escapeHtml(c.username)}</b> ${escapeHtml(c.content)}</div>
                    </div>
                `).join('') + `
                    <form class="comm-comment-form" data-id="${postId}">
                        <input type="text" placeholder="Написать комментарий..." class="comment-input" required>
                        <button type="submit">Отправить</button>
                    </form>
                `;
                commentsDiv.style.display = 'block';
                commentsDiv.querySelector('form').addEventListener('submit', async (ev) => {
                    ev.preventDefault();
                    const inp = ev.target.querySelector('.comment-input');
                    const content = inp.value.trim();
                    if (!content) return;
                    await fetch(`/api/community-posts/${postId}/comment`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ content })
                    });
                    await viewCommunity(currentCommunityId);
                });
            } else {
                commentsDiv.style.display = 'none';
            }
        });
    });
    
    document.querySelectorAll('.edit-comm-post-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const postId = btn.dataset.id;
            const oldContent = btn.dataset.content;
            const newContent = prompt('Редактировать пост:', oldContent);
            if (newContent && newContent.trim() !== oldContent) {
                const res = await fetch(`/api/community-posts/${postId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ content: newContent.trim(), media: null })
                });
                if (res.ok) await viewCommunity(currentCommunityId);
                else alert('Ошибка');
            }
        });
    });
    
    document.querySelectorAll('.delete-comm-post-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const postId = btn.dataset.id;
            if (confirm('Удалить пост?')) {
                await fetch(`/api/community-posts/${postId}`, { method: 'DELETE' });
                await viewCommunity(currentCommunityId);
            }
        });
    });
}

if (publishCommunityPostBtn) {
    publishCommunityPostBtn.addEventListener('click', async () => {
        if (!currentCommunityId) return alert('Выберите сообщество');
        const content = communityPostContent.value.trim();
        if (!content && !currentCommunityPostMedia) return alert('Введите текст или прикрепите медиа');
        const res = await fetch(`/api/communities/${currentCommunityId}/posts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: content || '', media: currentCommunityPostMedia || null })
        });
        if (res.ok) {
            communityPostContent.value = '';
            currentCommunityPostMedia = null;
            if (communityMediaPreview) communityMediaPreview.innerHTML = '';
            if (communityMediaInput) communityMediaInput.value = '';
            await viewCommunity(currentCommunityId);
        } else alert('Ошибка');
    });
}

backToCommunitiesBtn.addEventListener('click', () => {
    selectedCommunityView.style.display = 'none';
    document.getElementById('communitiesContainer').style.display = 'block';
    currentCommunityId = null;
});

if (attachCommunityMediaBtn && communityMediaInput) {
    attachCommunityMediaBtn.addEventListener('click', () => communityMediaInput.click());
    communityMediaInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (file) {
            const base64 = await fileToBase64(file);
            currentCommunityPostMedia = base64;
            if (file.type.startsWith('image/')) {
                communityMediaPreview.innerHTML = `<img src="${base64}" style="max-width:100%; max-height:200px; border-radius:12px;">`;
            } else if (file.type.startsWith('video/')) {
                communityMediaPreview.innerHTML = `<video src="${base64}" controls style="max-width:100%; max-height:200px; border-radius:12px;"></video>`;
            }
        }
    });
}

// ========== ЛИЧНЫЕ СООБЩЕНИЯ ==========

async function loadDialogs() {
    const res = await fetch('/api/messages/dialogs');
    const dialogs = await res.json();
    if (!dialogsListEl) return;
    dialogsListEl.innerHTML = dialogs.map(d => `
        <div class="dialog-item" data-userid="${d.id}">
            <img src="${d.avatar || '/default-avatar.png'}" style="width:40px;height:40px;border-radius:50%;">
            <div><b>${escapeHtml(d.fullname)}</b> (@${escapeHtml(d.username)})<br>
            <small>${escapeHtml((d.last_message || '').substring(0, 50))}</small>
            ${d.unread > 0 ? `<span class="unread-badge">${d.unread}</span>` : ''}
            </div>
        </div>
    `).join('');
    document.querySelectorAll('.dialog-item').forEach(el => {
        el.addEventListener('click', () => openChat(el.dataset.userid));
    });
}

async function openChat(userId) {
    currentChatUserId = userId;
    // Получаем информацию о собеседнике для отображения имени
    const userRes = await fetch(`/api/profile/${userId}`);
    const userInfo = await userRes.json();
    const chatUserNameSpan = document.getElementById('chatUserName');
    if (chatUserNameSpan) chatUserNameSpan.innerText = userInfo.fullname;
    
    const res = await fetch(`/api/messages/${userId}`);
    const messages = await res.json();
    chatMessagesDiv.innerHTML = messages.map(m => `
        <div class="message ${m.from_user_id == currentUser.id ? 'outgoing' : 'incoming'}">
            <strong>${escapeHtml(m.from_fullname)}</strong>: ${escapeHtml(m.content)}<br>
            <small>${new Date(m.created_at).toLocaleString()}</small>
        </div>
    `).join('');
    chatForm.style.display = 'flex';
    chatMessagesDiv.scrollTop = chatMessagesDiv.scrollHeight;
    await loadDialogs();
}

sendMessageBtn.addEventListener('click', async () => {
    if (!currentChatUserId) return;
    const content = messageInput.value.trim();
    if (!content) return;
    const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to_user_id: currentChatUserId, content })
    });
    if (res.ok) {
        messageInput.value = '';
        await openChat(currentChatUserId);
        await loadDialogs();
        await loadQuickDialogs();
    } else alert('Ошибка отправки');
});

// ========== БЫСТРЫЕ ПАНЕЛИ ==========

async function loadQuickDialogs() {
    const res = await fetch('/api/messages/dialogs');
    const dialogs = await res.json();
    if (!quickDialogsDiv) return;
    quickDialogsDiv.innerHTML = dialogs.slice(0,5).map(d => `
        <div class="quick-dialog-item" data-userid="${d.id}">
            <img src="${d.avatar || '/default-avatar.png'}" style="width:32px;border-radius:50%;">
            <div>${escapeHtml(d.fullname)}</div>
        </div>
    `).join('');
    document.querySelectorAll('.quick-dialog-item').forEach(el => {
        el.addEventListener('click', () => {
            document.querySelector('.tab-btn[data-tab="messages"]').click();
            openChat(el.dataset.userid);
        });
    });
}

async function loadQuickCommunities() {
    const res = await fetch('/api/quick/communities');
    const communities = await res.json();
    if (!quickCommunitiesDiv) return;
    quickCommunitiesDiv.innerHTML = communities.map(c => `
        <div class="quick-community-item" data-id="${c.id}">
            <img src="${c.avatar}" style="width:32px;border-radius:50%;">
            <div>${escapeHtml(c.name)}</div>
        </div>
    `).join('');
    document.querySelectorAll('.quick-community-item').forEach(el => {
        el.addEventListener('click', () => {
            document.querySelector('.tab-btn[data-tab="communities"]').click();
            viewCommunity(el.dataset.id);
        });
    });
}

async function loadTrending() {
    const res = await fetch('/api/trending');
    const posts = await res.json();
    if (!trendingPostsDiv) return;
    trendingPostsDiv.innerHTML = posts.map(p => `
        <div class="trending-post-item" style="padding:8px 0; border-bottom:1px solid var(--border-color);">
            <b>${escapeHtml(p.fullname)}</b><br>
            ${escapeHtml(p.content.substring(0, 80))}...<br>
            ❤️ ${p.likes_count} лайков
        </div>
    `).join('');
}

// ========== ВИДЕОЗВОНКИ (WebRTC) ==========

if (startCallBtn) {
    startCallBtn.addEventListener('click', () => {
        if (currentChatUserId) {
            startCall(currentChatUserId, false);
        }
    });
}

if (hangupCallBtn) {
    hangupCallBtn.addEventListener('click', endCall);
}

async function startCall(targetUserId, isAnswer = false, offer = null) {
    currentCallUserId = targetUserId;
    try {
        // Запрашиваем доступ к камере и микрофону
        localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (localVideo) localVideo.srcObject = localStream;
        
        peerConnection = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
        
        localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));
        
        peerConnection.ontrack = (event) => {
            if (remoteVideo) remoteVideo.srcObject = event.streams[0];
        };
        
        peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                socket.emit('ice_candidate', { to: targetUserId, candidate: event.candidate });
            }
        };
        
        if (isAnswer && offer) {
            await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
            const answer = await peerConnection.createAnswer();
            await peerConnection.setLocalDescription(answer);
            socket.emit('call_answer', { from: currentUser.id, to: targetUserId, answer });
        } else {
            const offer = await peerConnection.createOffer();
            await peerConnection.setLocalDescription(offer);
            socket.emit('call_user', { from: currentUser.id, to: targetUserId, offer });
        }
        
        // Показываем модальное окно звонка
        if (callModal) callModal.style.display = 'flex';
        // Устанавливаем имя собеседника в модалке
        if (callWithName && currentChatUserId) {
            const userRes = await fetch(`/api/profile/${targetUserId}`);
            const userInfo = await userRes.json();
            callWithName.innerText = `Звонок с ${userInfo.fullname}`;
        }
    } catch (err) {
        console.error('Ошибка звонка:', err);
        alert('Не удалось получить доступ к камере/микрофону или установить соединение');
        endCall();
    }
}

function endCall() {
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
        localStream = null;
    }
    if (peerConnection) {
        peerConnection.close();
        peerConnection = null;
    }
    if (localVideo) localVideo.srcObject = null;
    if (remoteVideo) remoteVideo.srcObject = null;
    if (callModal) callModal.style.display = 'none';
    if (currentCallUserId) {
        socket.emit('hangup', { to: currentCallUserId });
        currentCallUserId = null;
    }
}

// --- Старт приложения (проверка авторизации) ---
(async () => {
    const meRes = await fetch('/api/me');
    if (meRes.ok) {
        currentUser = await meRes.json();
        await loadApp();
    } else {
        if (authPanel) authPanel.style.display = 'flex';
        if (mainApp) mainApp.style.display = 'none';
    }
})();
// Поиск людей (с кнопкой добавить в друзья)
let searchTimeout;
searchUserInput.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => loadSearchResults(e.target.value), 300);
});

async function loadSearchResults(query) {
    if (!query.trim()) { searchResultsDiv.innerHTML = ''; return; }
    const res = await fetch(`/api/users/search?q=${encodeURIComponent(query)}`);
    const users = await res.json();
    searchResultsDiv.innerHTML = users.map(u => `
        <div class="search-item">
            <span><img src="${u.avatar || '/default-avatar.png'}" style="width:32px;border-radius:50%;"> ${escapeHtml(u.fullname)} (@${escapeHtml(u.username)})</span>
            <button class="add-friend-btn" data-id="${u.id}">Добавить в друзья</button>
        </div>
    `).join('');
    document.querySelectorAll('.add-friend-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const userId = btn.dataset.id;
            const res = await fetch('/api/friends/request', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ to_user_id: userId })
            });
            const data = await res.json();
            if (res.ok) alert('Заявка отправлена');
            else alert(data.error || 'Ошибка');
        });
    });
}

// Друзья: заявки и список
async function loadFriendRequests() {
    const res = await fetch('/api/friends/requests');
    const requests = await res.json();
    if (friendRequestsList) {
        friendRequestsList.innerHTML = requests.map(r => `
            <div class="friend-request-item" style="display:flex; justify-content:space-between; margin-bottom:10px;">
                <span><img src="${r.avatar || '/default-avatar.png'}" style="width:32px;border-radius:50%;"> ${escapeHtml(r.fullname)} (@${escapeHtml(r.username)})</span>
                <div>
                    <button class="accept-request-btn" data-id="${r.id}">Принять</button>
                    <button class="reject-request-btn" data-id="${r.id}">Отклонить</button>
                </div>
            </div>
        `).join('');
        document.querySelectorAll('.accept-request-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                const reqId = btn.dataset.id;
                await fetch('/api/friends/accept', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ request_id: reqId })
                });
                await loadFriendRequests();
                await loadFriendsList();
            });
        });
        document.querySelectorAll('.reject-request-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                const reqId = btn.dataset.id;
                await fetch('/api/friends/reject', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ request_id: reqId })
                });
                await loadFriendRequests();
            });
        });
    }
}

async function loadFriendsList() {
    const res = await fetch('/api/friends');
    const friends = await res.json();
    if (friendsList) {
        friendsList.innerHTML = friends.map(f => `
            <div class="friend-item" style="display:flex; justify-content:space-between; margin-bottom:10px;">
                <span><img src="${f.avatar || '/default-avatar.png'}" style="width:32px;border-radius:50%;"> ${escapeHtml(f.fullname)} (@${escapeHtml(f.username)})</span>
                <button class="remove-friend-btn" data-id="${f.id}">Удалить из друзей</button>
            </div>
        `).join('');
        document.querySelectorAll('.remove-friend-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                const friendId = btn.dataset.id;
                await fetch(`/api/friends/${friendId}`, { method: 'DELETE' });
                await loadFriendsList();
                await loadProfile(currentUser.id);
            });
        });
    }
}

// Сообщества (сокращённо, функции из предыдущей версии)
async function loadCommunities() {
    const res = await fetch('/api/communities');
    allCommunities = await res.json();
    renderCommunitiesList(allCommunities);
}
function renderCommunitiesList(communities) {
    if (!communitiesContainer) return;
    communitiesContainer.innerHTML = communities.map(c => `
        <div class="card community-card">
            <img src="${c.avatar}" class="community-avatar" style="width:60px;height:60px;border-radius:50%;">
            <h3>${escapeHtml(c.name)}</h3>
            <p>${escapeHtml(c.description)}</p>
            <p>👥 ${c.members_count} участников</p>
            ${c.is_private ? '<p><i class="fas fa-lock"></i> Закрытое</p>' : ''}
            ${c.is_member ? 
                `<button class="leave-comm-btn" data-id="${c.id}">Покинуть</button>` :
                `<button class="join-comm-btn" data-id="${c.id}">Вступить</button>`
            }
            <button class="view-comm-btn" data-id="${c.id}">Просмотр</button>
        </div>
    `).join('');
    // Обработчики (аналогично предыдущей версии)
}
createCommunityBtn.addEventListener('click', async () => {
    const name = communityName.value.trim();
    const description = communityDesc.value.trim();
    const isPrivate = communityPrivate.checked;
    let password = null;
    if (isPrivate) password = communityPassword.value;
    if (!name) return alert('Введите название');
    const res = await fetch('/api/communities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description, is_private: isPrivate, password })
    });
    if (res.ok) {
        communityName.value = '';
        communityDesc.value = '';
        communityPrivate.checked = false;
        communityPassword.style.display = 'none';
        await loadCommunities();
    } else alert('Ошибка');
});
async function viewCommunity(commId) { /* как в предыдущей версии */ }

// Личные сообщения (только друзья)
async function loadDialogs() {
    const res = await fetch('/api/messages/dialogs');
    const dialogs = await res.json();
    if (!dialogsListEl) return;
    dialogsListEl.innerHTML = dialogs.map(d => `
        <div class="dialog-item" data-userid="${d.id}">
            <img src="${d.avatar || '/default-avatar.png'}" style="width:40px;height:40px;border-radius:50%;">
            <div><b>${escapeHtml(d.fullname)}</b> (@${escapeHtml(d.username)})<br>
            <small>${escapeHtml((d.last_message || '').substring(0, 50))}</small>
            ${d.unread > 0 ? `<span class="unread-badge">${d.unread}</span>` : ''}
            </div>
        </div>
    `).join('');
    document.querySelectorAll('.dialog-item').forEach(el => {
        el.addEventListener('click', () => openChat(el.dataset.userid));
    });
}

async function openChat(userId) {
    currentChatUserId = userId;
    const userRes = await fetch(`/api/profile/${userId}`);
    const userInfo = await userRes.json();
    const chatUserNameSpan = document.getElementById('chatUserName');
    if (chatUserNameSpan) chatUserNameSpan.innerText = userInfo.fullname;
    
    const res = await fetch(`/api/messages/${userId}`);
    if (res.status === 403) {
        alert('Можно переписываться только с друзьями');
        return;
    }
    const messages = await res.json();
    chatMessagesDiv.innerHTML = messages.map(m => `
        <div class="message ${m.from_user_id == currentUser.id ? 'outgoing' : 'incoming'}">
            <strong>${escapeHtml(m.from_fullname)}</strong>: ${escapeHtml(m.content)}<br>
            <small>${new Date(m.created_at).toLocaleString()}</small>
        </div>
    `).join('');
    chatForm.style.display = 'flex';
    chatMessagesDiv.scrollTop = chatMessagesDiv.scrollHeight;
    await loadDialogs();
}

sendMessageBtn.addEventListener('click', async () => {
    if (!currentChatUserId) return;
    const content = messageInput.value.trim();
    if (!content) return;
    const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to_user_id: currentChatUserId, content })
    });
    if (res.ok) {
        messageInput.value = '';
        await openChat(currentChatUserId);
        await loadDialogs();
        await loadQuickDialogs();
    } else {
        const err = await res.json();
        alert(err.error || 'Ошибка отправки');
    }
});

// Быстрые панели
async function loadQuickDialogs() {
    const res = await fetch('/api/messages/dialogs');
    const dialogs = await res.json();
    if (!quickDialogsDiv) return;
    quickDialogsDiv.innerHTML = dialogs.slice(0,5).map(d => `
        <div class="quick-dialog-item" data-userid="${d.id}">
            <img src="${d.avatar || '/default-avatar.png'}" style="width:32px;border-radius:50%;">
            <div>${escapeHtml(d.fullname)}</div>
        </div>
    `).join('');
    document.querySelectorAll('.quick-dialog-item').forEach(el => {
        el.addEventListener('click', () => {
            document.querySelector('.tab-btn[data-tab="messages"]').click();
            openChat(el.dataset.userid);
        });
    });
}

async function loadQuickCommunities() {
    const res = await fetch('/api/quick/communities');
    const communities = await res.json();
    if (!quickCommunitiesDiv) return;
    quickCommunitiesDiv.innerHTML = communities.map(c => `
        <div class="quick-community-item" data-id="${c.id}">
            <img src="${c.avatar}" style="width:32px;border-radius:50%;">
            <div>${escapeHtml(c.name)}</div>
        </div>
    `).join('');
    document.querySelectorAll('.quick-community-item').forEach(el => {
        el.addEventListener('click', () => {
            document.querySelector('.tab-btn[data-tab="communities"]').click();
            viewCommunity(el.dataset.id);
        });
    });
}

async function loadTrending() {
    const res = await fetch('/api/trending');
    const posts = await res.json();
    if (!trendingPostsDiv) return;
    trendingPostsDiv.innerHTML = posts.map(p => `
        <div class="trending-post-item" style="padding:8px 0; border-bottom:1px solid var(--border-color);">
            <b>${escapeHtml(p.fullname)}</b><br>
            ${escapeHtml(p.content.substring(0, 80))}...<br>
            ❤️ ${p.likes_count} лайков
        </div>
    `).join('');
}

// Видеозвонки
if (startCallBtn) {
    startCallBtn.addEventListener('click', () => {
        if (currentChatUserId) {
            startCall(currentChatUserId, false);
        }
    });
}
if (hangupCallBtn) hangupCallBtn.addEventListener('click', endCall);

async function startCall(targetUserId, isAnswer = false, offer = null) {
    currentCallUserId = targetUserId;
    try {
        localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (localVideo) localVideo.srcObject = localStream;
        
        peerConnection = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
        localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));
        
        peerConnection.ontrack = (event) => {
            if (remoteVideo) remoteVideo.srcObject = event.streams[0];
        };
        peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                socket.emit('ice_candidate', { to: targetUserId, candidate: event.candidate });
            }
        };
        
        if (isAnswer && offer) {
            await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
            const answer = await peerConnection.createAnswer();
            await peerConnection.setLocalDescription(answer);
            socket.emit('call_answer', { from: currentUser.id, to: targetUserId, answer });
        } else {
            const offer = await peerConnection.createOffer();
            await peerConnection.setLocalDescription(offer);
            socket.emit('call_user', { from: currentUser.id, to: targetUserId, offer });
        }
        
        if (callModal) callModal.style.display = 'flex';
        const userRes = await fetch(`/api/profile/${targetUserId}`);
        const userInfo = await userRes.json();
        if (callWithName) callWithName.innerText = `Звонок с ${userInfo.fullname}`;
    } catch (err) {
        console.error('Ошибка звонка:', err);
        alert('Не удалось получить доступ к камере/микрофону');
        endCall();
    }
}

function endCall() {
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
        localStream = null;
    }
    if (peerConnection) {
        peerConnection.close();
        peerConnection = null;
    }
    if (localVideo) localVideo.srcObject = null;
    if (remoteVideo) remoteVideo.srcObject = null;
    if (callModal) callModal.style.display = 'none';
    if (currentCallUserId) {
        socket.emit('hangup', { to: currentCallUserId });
        currentCallUserId = null;
    }
}

// Старт
(async () => {
    const meRes = await fetch('/api/me');
    if (meRes.ok) {
        currentUser = await meRes.json();
        await loadApp();
    } else {
        if (authPanel) authPanel.style.display = 'flex';
        if (mainApp) mainApp.style.display = 'none';
    }
})();