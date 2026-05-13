const express = require('express');
const session = require('express-session');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcrypt');
const path = require('path');
const http = require('http');
const socketIo = require('socket.io');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(express.static('public'));
app.use(session({
    secret: 'your_secret_key_change_this_to_random_string',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 24 }
}));

const db = new sqlite3.Database('./database.sqlite');

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        fullname TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        avatar TEXT DEFAULT '/default-avatar.png',
        bio TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        media TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS likes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        post_id INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, post_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        post_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )`);

    // Вместо follows теперь friend_requests и friends
    db.run(`CREATE TABLE IF NOT EXISTS friend_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        from_user_id INTEGER NOT NULL,
        to_user_id INTEGER NOT NULL,
        status TEXT DEFAULT 'pending', -- pending, accepted, rejected
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (from_user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (to_user_id) REFERENCES users(id) ON DELETE CASCADE,
        UNIQUE(from_user_id, to_user_id)
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS friends (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        friend_id INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (friend_id) REFERENCES users(id) ON DELETE CASCADE,
        UNIQUE(user_id, friend_id)
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS communities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        description TEXT,
        avatar TEXT DEFAULT '/default-community.png',
        creator_id INTEGER NOT NULL,
        is_private BOOLEAN DEFAULT 0,
        password_hash TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS community_members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        community_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        role TEXT DEFAULT 'member',
        joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(community_id, user_id),
        FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS community_posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        community_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        media TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS community_post_likes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        post_id INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, post_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS community_post_comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        post_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        from_user_id INTEGER NOT NULL,
        to_user_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        is_read BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (from_user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (to_user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);
});

// ========== API ==========

app.post('/api/register', async (req, res) => {
    const { username, fullname, email, password } = req.body;
    if (!username || !fullname || !email || !password) return res.status(400).json({ error: 'Все поля обязательны' });
    try {
        const hashed = await bcrypt.hash(password, 10);
        db.run('INSERT INTO users (username, fullname, email, password) VALUES (?, ?, ?, ?)',
            [username, fullname, email, hashed], function(err) {
                if (err) return res.status(400).json({ error: err.message.includes('UNIQUE') ? 'Логин или email занят' : err.message });
                res.json({ id: this.lastID, message: 'OK' });
            });
    } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/login', (req, res) => {
    const { login, password } = req.body;
    db.get('SELECT * FROM users WHERE username = ? OR email = ?', [login, login], async (err, user) => {
        if (err || !user) return res.status(401).json({ error: 'Неверные данные' });
        const ok = await bcrypt.compare(password, user.password);
        if (!ok) return res.status(401).json({ error: 'Неверные данные' });
        req.session.userId = user.id;
        req.session.username = user.username;
        res.json({ id: user.id, username: user.username, fullname: user.fullname, avatar: user.avatar });
    });
});

app.post('/api/logout', (req, res) => { req.session.destroy(); res.json({ message: 'ok' }); });

app.get('/api/me', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    db.get('SELECT id, username, fullname, email, avatar, bio FROM users WHERE id = ?', [req.session.userId], (err, user) => {
        if (err || !user) return res.status(401).json({ error: 'Not found' });
        res.json(user);
    });
});

app.post('/api/profile/edit', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const { fullname, avatar, bio } = req.body;
    db.run('UPDATE users SET fullname = ?, avatar = ?, bio = ? WHERE id = ?', [fullname, avatar || '/default-avatar.png', bio || '', req.session.userId], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'ok' });
    });
});

app.get('/api/profile/:id', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const id = req.params.id;
    db.get('SELECT id, username, fullname, avatar, bio, created_at FROM users WHERE id = ?', [id], (err, user) => {
        if (err || !user) return res.status(404).json({ error: 'Not found' });
        // Количество друзей
        db.get('SELECT COUNT(*) as cnt FROM friends WHERE user_id = ?', [id], (err, friends) => {
            db.get('SELECT COUNT(*) as cnt FROM friends WHERE user_id = ?', [id], (err, followers) => { // для совместимости
                db.get('SELECT COUNT(*) as cnt FROM posts WHERE user_id = ?', [id], (err, postsCnt) => {
                    res.json({
                        ...user,
                        friends_count: friends ? friends.cnt : 0,
                        followers: friends ? friends.cnt : 0, // для совместимости с шаблоном
                        following: 0, // больше не нужно
                        posts_count: postsCnt ? postsCnt.cnt : 0
                    });
                });
            });
        });
    });
});

// Посты ленты (без изменений)
app.get('/api/posts', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const userId = req.session.userId;
    db.all(`
        SELECT p.*, u.username, u.fullname, u.avatar,
            (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as likes_count,
            (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comments_count,
            EXISTS(SELECT 1 FROM likes WHERE post_id = p.id AND user_id = ?) as liked_by_me
        FROM posts p
        JOIN users u ON p.user_id = u.id
        ORDER BY p.created_at DESC
    `, [userId], (err, posts) => {
        if (err) return res.status(500).json({ error: err.message });
        const promises = posts.map(post => {
            return new Promise(resolve => {
                db.all(`SELECT c.*, u.username, u.avatar, u.fullname
                        FROM comments c
                        JOIN users u ON c.user_id = u.id
                        WHERE c.post_id = ?
                        ORDER BY c.created_at DESC LIMIT 5`, [post.id], (err, comments) => {
                    post.comments = comments || [];
                    resolve();
                });
            });
        });
        Promise.all(promises).then(() => res.json(posts));
    });
});

app.post('/api/posts', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const { content, media } = req.body;
    if (!content || !content.trim()) return res.status(400).json({ error: 'Пустой пост' });
    db.run('INSERT INTO posts (user_id, content, media) VALUES (?, ?, ?)', [req.session.userId, content.trim(), media || null], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ id: this.lastID });
    });
});

app.put('/api/posts/:id', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const postId = req.params.id;
    const { content, media } = req.body;
    db.get('SELECT user_id FROM posts WHERE id = ?', [postId], (err, post) => {
        if (err || !post) return res.status(404).json({ error: 'Пост не найден' });
        if (post.user_id !== req.session.userId) return res.status(403).json({ error: 'Не ваш пост' });
        db.run('UPDATE posts SET content = ?, media = ? WHERE id = ?', [content.trim(), media || null, postId], function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'ok' });
        });
    });
});

app.delete('/api/posts/:id', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const postId = req.params.id;
    db.get('SELECT user_id FROM posts WHERE id = ?', [postId], (err, post) => {
        if (err || !post) return res.status(404).json({ error: 'Пост не найден' });
        if (post.user_id !== req.session.userId) return res.status(403).json({ error: 'Не ваш пост' });
        db.run('DELETE FROM posts WHERE id = ?', [postId], function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'ok' });
        });
    });
});

app.post('/api/posts/:id/like', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const postId = req.params.id;
    db.get('SELECT id FROM likes WHERE user_id = ? AND post_id = ?', [req.session.userId, postId], (err, row) => {
        if (row) {
            db.run('DELETE FROM likes WHERE user_id = ? AND post_id = ?', [req.session.userId, postId], err => {
                res.json({ liked: false });
            });
        } else {
            db.run('INSERT INTO likes (user_id, post_id) VALUES (?, ?)', [req.session.userId, postId], err => {
                res.json({ liked: true });
            });
        }
    });
});

app.post('/api/posts/:id/comment', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const postId = req.params.id;
    const { content } = req.body;
    if (!content || !content.trim()) return res.status(400).json({ error: 'Пустой комментарий' });
    db.run('INSERT INTO comments (user_id, post_id, content) VALUES (?, ?, ?)', [req.session.userId, postId, content.trim()], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        db.get(`SELECT c.*, u.username, u.avatar, u.fullname
                FROM comments c JOIN users u ON c.user_id = u.id WHERE c.id = ?`, [this.lastID], (err, comment) => {
            res.json(comment || { id: this.lastID });
        });
    });
});

// Поиск пользователей (добавляем информацию о статусе дружбы)
app.get('/api/users/search', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const q = req.query.q || '';
    db.all(`SELECT id, username, fullname, avatar FROM users
            WHERE id != ? AND (username LIKE ? OR fullname LIKE ?) LIMIT 20`,
        [req.session.userId, `%${q}%`, `%${q}%`], (err, users) => {
            if (err) return res.status(500).json({ error: err.message });
            const promises = users.map(u => {
                return new Promise(resolve => {
                    // Проверяем, друзья ли
                    db.get('SELECT id FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
                        [req.session.userId, u.id, u.id, req.session.userId], (err, friend) => {
                            u.is_friend = !!friend;
                            if (!friend) {
                                // Проверяем наличие активной заявки от текущего пользователя к этому
                                db.get('SELECT id, status FROM friend_requests WHERE from_user_id = ? AND to_user_id = ? AND status = "pending"',
                                    [req.session.userId, u.id], (err, reqSent) => {
                                        u.request_sent = !!reqSent;
                                        resolve();
                                    });
                            } else {
                                resolve();
                            }
                        });
                });
            });
            Promise.all(promises).then(() => res.json(users));
        });
});

// Отправить заявку в друзья
app.post('/api/friends/request', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const { to_user_id } = req.body;
    if (to_user_id == req.session.userId) return res.status(400).json({ error: 'Нельзя добавить себя' });
    // Проверим, не друзья ли уже
    db.get('SELECT id FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
        [req.session.userId, to_user_id, to_user_id, req.session.userId], (err, friend) => {
            if (friend) return res.status(400).json({ error: 'Уже друзья' });
            db.run('INSERT OR IGNORE INTO friend_requests (from_user_id, to_user_id, status) VALUES (?, ?, "pending")',
                [req.session.userId, to_user_id], function(err) {
                    if (err) return res.status(500).json({ error: err.message });
                    res.json({ message: 'Заявка отправлена' });
                });
        });
});

// Принять заявку
app.post('/api/friends/accept', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const { request_id } = req.body;
    db.get('SELECT from_user_id, to_user_id FROM friend_requests WHERE id = ? AND to_user_id = ? AND status = "pending"',
        [request_id, req.session.userId], (err, request) => {
            if (err || !request) return res.status(404).json({ error: 'Заявка не найдена' });
            // Добавляем двустороннюю дружбу
            db.run('INSERT INTO friends (user_id, friend_id) VALUES (?, ?), (?, ?)',
                [request.from_user_id, request.to_user_id, request.to_user_id, request.from_user_id], (err) => {
                    if (err) return res.status(500).json({ error: err.message });
                    db.run('UPDATE friend_requests SET status = "accepted" WHERE id = ?', [request_id], (err) => {
                        res.json({ message: 'Друг добавлен' });
                    });
                });
        });
});

// Отклонить заявку
app.post('/api/friends/reject', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const { request_id } = req.body;
    db.run('UPDATE friend_requests SET status = "rejected" WHERE id = ? AND to_user_id = ?',
        [request_id, req.session.userId], function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'Заявка отклонена' });
        });
});

// Получить список друзей
app.get('/api/friends', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    db.all(`SELECT u.id, u.username, u.fullname, u.avatar
            FROM friends f
            JOIN users u ON f.friend_id = u.id
            WHERE f.user_id = ?`, [req.session.userId], (err, friends) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(friends);
    });
});

// Получить входящие заявки в друзья
app.get('/api/friends/requests', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    db.all(`SELECT fr.id, fr.from_user_id, u.username, u.fullname, u.avatar
            FROM friend_requests fr
            JOIN users u ON fr.from_user_id = u.id
            WHERE fr.to_user_id = ? AND fr.status = "pending"`, [req.session.userId], (err, requests) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(requests);
    });
});

// Удалить из друзей
app.delete('/api/friends/:friendId', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const friendId = req.params.friendId;
    db.run('DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
        [req.session.userId, friendId, friendId, req.session.userId], function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'Удалён из друзей' });
        });
});

// Личные сообщения (только для друзей)
app.post('/api/messages', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const { to_user_id, content } = req.body;
    if (!to_user_id || !content || !content.trim()) return res.status(400).json({ error: 'Неверные данные' });
    // Проверяем, являются ли пользователи друзьями
    db.get('SELECT id FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
        [req.session.userId, to_user_id, to_user_id, req.session.userId], (err, friend) => {
            if (!friend) return res.status(403).json({ error: 'Можно писать только друзьям' });
            db.run('INSERT INTO messages (from_user_id, to_user_id, content) VALUES (?, ?, ?)', [req.session.userId, to_user_id, content.trim()], function(err) {
                if (err) return res.status(500).json({ error: err.message });
                db.get(`SELECT m.*, u.username, u.fullname, u.avatar
                        FROM messages m JOIN users u ON m.from_user_id = u.id
                        WHERE m.id = ?`, [this.lastID], (err, msg) => {
                    res.json(msg || { id: this.lastID });
                });
            });
        });
});

// Диалоги (только друзья)
app.get('/api/messages/dialogs', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const uid = req.session.userId;
    // Получаем только друзей
    db.all(`SELECT u.id, u.username, u.fullname, u.avatar,
               (SELECT content FROM messages WHERE (from_user_id = ? AND to_user_id = u.id) OR (from_user_id = u.id AND to_user_id = ?)
                ORDER BY created_at DESC LIMIT 1) as last_message,
               (SELECT created_at FROM messages WHERE (from_user_id = ? AND to_user_id = u.id) OR (from_user_id = u.id AND to_user_id = ?)
                ORDER BY created_at DESC LIMIT 1) as last_message_time,
               (SELECT COUNT(*) FROM messages WHERE to_user_id = ? AND from_user_id = u.id AND is_read = 0) as unread
            FROM friends f
            JOIN users u ON f.friend_id = u.id
            WHERE f.user_id = ?
            ORDER BY last_message_time DESC
        `, [uid, uid, uid, uid, uid, uid], (err, dialogs) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(dialogs);
        });
});

// Получить историю переписки (только для друзей)
app.get('/api/messages/:userId', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const other = req.params.userId;
    const me = req.session.userId;
    // Проверка дружбы
    db.get('SELECT id FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
        [me, other, other, me], (err, friend) => {
            if (!friend) return res.status(403).json({ error: 'Недоступно' });
            db.run('UPDATE messages SET is_read = 1 WHERE from_user_id = ? AND to_user_id = ?', [other, me]);
            db.all(`
                SELECT m.*, u_from.username as from_username, u_from.fullname as from_fullname, u_from.avatar as from_avatar,
                       u_to.username as to_username
                FROM messages m
                JOIN users u_from ON m.from_user_id = u_from.id
                JOIN users u_to ON m.to_user_id = u_to.id
                WHERE (m.from_user_id = ? AND m.to_user_id = ?) OR (m.from_user_id = ? AND m.to_user_id = ?)
                ORDER BY m.created_at ASC
            `, [me, other, other, me], (err, messages) => {
                if (err) return res.status(500).json({ error: err.message });
                res.json(messages);
            });
        });
});

// ---------- СООБЩЕСТВА (сокращённо, без изменений) ----------
app.post('/api/communities', async (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const { name, description, is_private, password } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ error: 'Название обязательно' });
    let passwordHash = null;
    if (is_private && password) passwordHash = await bcrypt.hash(password, 10);
    db.run('INSERT INTO communities (name, description, creator_id, is_private, password_hash) VALUES (?, ?, ?, ?, ?)',
        [name.trim(), description || '', req.session.userId, is_private ? 1 : 0, passwordHash], function(err) {
            if (err) return res.status(400).json({ error: err.message.includes('UNIQUE') ? 'Такое имя уже есть' : err.message });
            const commId = this.lastID;
            db.run('INSERT INTO community_members (community_id, user_id, role) VALUES (?, ?, ?)', [commId, req.session.userId, 'admin'], err => {
                res.json({ id: commId, message: 'Создано' });
            });
        });
});

app.get('/api/communities', (req, res) => {
    const search = req.query.q || '';
    db.all(`SELECT c.*, (SELECT COUNT(*) FROM community_members WHERE community_id = c.id) as members_count
            FROM communities c WHERE c.name LIKE ? OR c.description LIKE ? ORDER BY c.created_at DESC`,
        [`%${search}%`, `%${search}%`], (err, communities) => {
            if (err) return res.status(500).json({ error: err.message });
            if (!req.session.userId) return res.json(communities.map(c => ({ ...c, is_member: false })));
            const promises = communities.map(c => {
                return new Promise(resolve => {
                    db.get('SELECT id FROM community_members WHERE community_id = ? AND user_id = ?', [c.id, req.session.userId], (err, row) => {
                        c.is_member = !!row;
                        resolve();
                    });
                });
            });
            Promise.all(promises).then(() => res.json(communities));
        });
});

app.get('/api/communities/:id', (req, res) => {
    const commId = req.params.id;
    db.get('SELECT * FROM communities WHERE id = ?', [commId], (err, community) => {
        if (err || !community) return res.status(404).json({ error: 'Не найдено' });
        const userId = req.session.userId || 0;
        db.get('SELECT id FROM community_members WHERE community_id = ? AND user_id = ?', [commId, userId], (err, member) => {
            const isMember = !!member;
            if (community.is_private && !isMember) {
                return res.json({ community: { ...community, is_member: false }, posts: [], needPassword: true });
            }
            db.all(`
                SELECT cp.*, u.username, u.fullname, u.avatar,
                    (SELECT COUNT(*) FROM community_post_likes WHERE post_id = cp.id) as likes_count,
                    EXISTS(SELECT 1 FROM community_post_likes WHERE post_id = cp.id AND user_id = ?) as liked_by_me
                FROM community_posts cp
                JOIN users u ON cp.user_id = u.id
                WHERE cp.community_id = ?
                ORDER BY cp.created_at DESC
            `, [userId, commId], (err, posts) => {
                const promises = posts.map(post => {
                    return new Promise(resolve => {
                        db.all(`SELECT c.*, u.username, u.avatar FROM community_post_comments c 
                                JOIN users u ON c.user_id = u.id WHERE c.post_id = ? ORDER BY c.created_at DESC LIMIT 5`, [post.id], (err, comments) => {
                            post.comments = comments || [];
                            resolve();
                        });
                    });
                });
                Promise.all(promises).then(() => {
                    res.json({ community: { ...community, is_member: isMember }, posts });
                });
            });
        });
    });
});

app.post('/api/communities/:id/join', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const commId = req.params.id;
    db.get('SELECT is_private FROM communities WHERE id = ?', [commId], (err, comm) => {
        if (err || !comm) return res.status(404).json({ error: 'Сообщество не найдено' });
        if (comm.is_private) return res.status(400).json({ error: 'Закрытое сообщество, нужен пароль' });
        db.run('INSERT OR IGNORE INTO community_members (community_id, user_id, role) VALUES (?, ?, ?)', [commId, req.session.userId, 'member'], function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ joined: true });
        });
    });
});

app.post('/api/communities/:id/join-with-password', async (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const commId = req.params.id;
    const { password } = req.body;
    if (!password) return res.status(400).json({ error: 'Требуется пароль' });
    db.get('SELECT is_private, password_hash FROM communities WHERE id = ?', [commId], async (err, comm) => {
        if (err || !comm) return res.status(404).json({ error: 'Сообщество не найдено' });
        if (!comm.is_private) return res.status(400).json({ error: 'Сообщество открытое' });
        const match = await bcrypt.compare(password, comm.password_hash);
        if (!match) return res.status(403).json({ error: 'Неверный пароль' });
        db.run('INSERT OR IGNORE INTO community_members (community_id, user_id, role) VALUES (?, ?, ?)', [commId, req.session.userId, 'member'], function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ joined: true });
        });
    });
});

app.delete('/api/communities/:id/join', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const commId = req.params.id;
    db.run('DELETE FROM community_members WHERE community_id = ? AND user_id = ?', [commId, req.session.userId], function(err) {
        res.json({ left: true });
    });
});

app.post('/api/communities/:id/posts', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const commId = req.params.id;
    const { content, media } = req.body;
    if (!content || !content.trim()) return res.status(400).json({ error: 'Пустой пост' });
    db.get('SELECT id FROM community_members WHERE community_id = ? AND user_id = ?', [commId, req.session.userId], (err, member) => {
        if (!member) return res.status(403).json({ error: 'Вы не участник' });
        db.run('INSERT INTO community_posts (community_id, user_id, content, media) VALUES (?, ?, ?, ?)', [commId, req.session.userId, content.trim(), media || null], function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ id: this.lastID });
        });
    });
});

app.post('/api/community-posts/:id/like', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const postId = req.params.id;
    db.get('SELECT id FROM community_post_likes WHERE user_id = ? AND post_id = ?', [req.session.userId, postId], (err, row) => {
        if (row) {
            db.run('DELETE FROM community_post_likes WHERE user_id = ? AND post_id = ?', [req.session.userId, postId], err => {
                res.json({ liked: false });
            });
        } else {
            db.run('INSERT INTO community_post_likes (user_id, post_id) VALUES (?, ?)', [req.session.userId, postId], err => {
                res.json({ liked: true });
            });
        }
    });
});

app.get('/api/community-posts/:id/comments', (req, res) => {
    const postId = req.params.id;
    db.all(`SELECT c.*, u.username, u.avatar, u.fullname FROM community_post_comments c 
            JOIN users u ON c.user_id = u.id WHERE c.post_id = ? ORDER BY c.created_at ASC`, [postId], (err, comments) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(comments);
    });
});

app.post('/api/community-posts/:id/comment', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const postId = req.params.id;
    const { content } = req.body;
    if (!content || !content.trim()) return res.status(400).json({ error: 'Пустой комментарий' });
    db.run('INSERT INTO community_post_comments (user_id, post_id, content) VALUES (?, ?, ?)', [req.session.userId, postId, content.trim()], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        db.get(`SELECT c.*, u.username, u.avatar, u.fullname FROM community_post_comments c 
                JOIN users u ON c.user_id = u.id WHERE c.id = ?`, [this.lastID], (err, comment) => {
            res.json(comment || { id: this.lastID });
        });
    });
});

app.put('/api/community-posts/:id', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const postId = req.params.id;
    const { content, media } = req.body;
    db.get('SELECT user_id FROM community_posts WHERE id = ?', [postId], (err, post) => {
        if (err || !post) return res.status(404).json({ error: 'Пост не найден' });
        if (post.user_id !== req.session.userId) return res.status(403).json({ error: 'Не ваш пост' });
        db.run('UPDATE community_posts SET content = ?, media = ? WHERE id = ?', [content.trim(), media || null, postId], function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'ok' });
        });
    });
});

app.delete('/api/community-posts/:id', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const postId = req.params.id;
    db.get('SELECT user_id FROM community_posts WHERE id = ?', [postId], (err, post) => {
        if (err || !post) return res.status(404).json({ error: 'Пост не найден' });
        if (post.user_id !== req.session.userId) return res.status(403).json({ error: 'Не ваш пост' });
        db.run('DELETE FROM community_posts WHERE id = ?', [postId], function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'ok' });
        });
    });
});

app.post('/api/communities/:id/avatar', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Unauthorized' });
    const commId = req.params.id;
    const { avatar } = req.body;
    db.get('SELECT creator_id FROM communities WHERE id = ?', [commId], (err, comm) => {
        if (err || !comm) return res.status(404).json({ error: 'Сообщество не найдено' });
        if (comm.creator_id !== req.session.userId) return res.status(403).json({ error: 'Только создатель' });
        db.run('UPDATE communities SET avatar = ? WHERE id = ?', [avatar, commId], function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'Аватар обновлён' });
        });
    });
});

app.get('/api/quick/communities', (req, res) => {
    const userId = req.session.userId || 0;
    db.all(`SELECT id, name, avatar FROM communities WHERE is_private = 0 OR id IN (SELECT community_id FROM community_members WHERE user_id = ?) LIMIT 10`, [userId], (err, communities) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(communities);
    });
});

app.get('/api/trending', (req, res) => {
    const weekAgo = new Date(Date.now() - 7*24*60*60*1000).toISOString();
    db.all(`
        SELECT p.id, p.content, p.created_at, u.fullname, u.username,
               (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as likes_count
        FROM posts p
        JOIN users u ON p.user_id = u.id
        WHERE p.created_at > ?
        ORDER BY likes_count DESC LIMIT 10
    `, [weekAgo], (err, posts) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(posts);
    });
});

// ==================== Socket.IO для звонков (с проверкой дружбы) ====================
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

io.on('connection', (socket) => {
    console.log('Новый клиент Socket.IO:', socket.id);
    
    socket.on('register', (userId) => {
        socket.userId = userId;
        socket.join(`user_${userId}`);
        console.log(`Пользователь ${userId} зарегистрирован для звонков`);
    });
    
    socket.on('call_user', (data) => {
        const { from, to, offer } = data;
        // Проверка дружбы
        db.get('SELECT id FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
            [from, to, to, from], (err, friend) => {
                if (!friend) {
                    socket.emit('call_error', { error: 'Звонить можно только друзьям' });
                    return;
                }
                io.to(`user_${to}`).emit('incoming_call', { from, offer });
            });
    });
    
    socket.on('call_answer', (data) => {
        const { from, to, answer } = data;
        io.to(`user_${from}`).emit('call_answered', { from: to, answer });
    });
    
    socket.on('ice_candidate', (data) => {
        const { to, candidate } = data;
        io.to(`user_${to}`).emit('ice_candidate', { from: socket.userId, candidate });
    });
    
    socket.on('hangup', (data) => {
        const { to } = data;
        io.to(`user_${to}`).emit('hangup', { from: socket.userId });
    });
    
    socket.on('disconnect', () => {
        console.log('Клиент отключился:', socket.id);
    });
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Сервер запущен на порту ${PORT}`);
});