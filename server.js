const express = require('express');
const crypto = require('node:crypto');
const db = require('./db');
const app = express();
app.use(express.json({ limit: '10kb' }));
app.use(express.static('public'));

const get = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const fail = (res, code, error) => res.status(code).json({ error });
const hash = (pw, salt = crypto.randomBytes(16).toString('hex')) =>
  salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex');

function startSession(res, user) {
  const token = crypto.randomBytes(32).toString('hex');
  run('INSERT INTO sessions VALUES (?,?)', token, user.id);
  res.json({ token, username: user.username });
}

app.post('/api/register', (req, res) => {
  const username = text(req.body.username, 20).toLowerCase();
  const password = String(req.body.password || '');
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return fail(res, 400, 'Username: 3-20 letters, numbers or _');
  if (password.length < 6) return fail(res, 400, 'Password needs at least 6 characters');
  if (get('SELECT 1 FROM users WHERE username=?', username)) return fail(res, 409, 'Username is taken');
  const r = run('INSERT INTO users(username,password) VALUES (?,?)', username, hash(password));
  startSession(res, { id: r.lastInsertRowid, username });
});

app.post('/api/login', (req, res) => {
  const user = get('SELECT * FROM users WHERE username=?', text(req.body.username, 20).toLowerCase());
  const pw = String(req.body.password || '');
  if (!user || hash(pw, user.password.split(':')[0]) !== user.password) return fail(res, 401, 'Wrong username or password');
  startSession(res, user);
});

// Everything below needs a login
app.use('/api', (req, res, next) => {
  req.token = (req.headers.authorization || '').replace('Bearer ', '');
  req.user = get('SELECT u.id, u.username FROM sessions s JOIN users u ON u.id=s.user_id WHERE token=?', req.token);
  req.user ? next() : fail(res, 401, 'Please log in');
});

app.post('/api/logout', (req, res) => { run('DELETE FROM sessions WHERE token=?', req.token); res.json({}); });

app.get('/api/posts', (req, res) => {
  const me = req.user.id;
  let where = '', args = [me];
  if (req.query.user) { where = 'WHERE u.username=?'; args.push(String(req.query.user)); }
  else if (req.query.feed === 'following') {
    where = 'WHERE p.user_id=? OR p.user_id IN (SELECT following_id FROM followers WHERE follower_id=?)';
    args.push(me, me);
  }
  res.json(all(`SELECT p.id, p.body, p.created, u.username,
    (SELECT COUNT(*) FROM likes WHERE post_id=p.id) likes,
    (SELECT COUNT(*) FROM comments WHERE post_id=p.id) comments,
    EXISTS(SELECT 1 FROM likes WHERE post_id=p.id AND user_id=?) liked
    FROM posts p JOIN users u ON u.id=p.user_id ${where} ORDER BY p.id DESC LIMIT 100`, ...args));
});

app.post('/api/posts', (req, res) => {
  const body = text(req.body.body, 500);
  if (!body) return fail(res, 400, 'Write something first');
  run('INSERT INTO posts(user_id,body) VALUES (?,?)', req.user.id, body);
  res.status(201).json({});
});

app.delete('/api/posts/:id', (req, res) => {
  const r = run('DELETE FROM posts WHERE id=? AND user_id=?', req.params.id, req.user.id);
  r.changes ? res.json({}) : fail(res, 404, 'Post not found');
});

const findPost = (req, res, next) =>
  get('SELECT 1 FROM posts WHERE id=?', req.params.id) ? next() : fail(res, 404, 'Post not found');

app.post('/api/posts/:id/like', findPost, (req, res) => {
  const args = [req.params.id, req.user.id];
  if (!run('DELETE FROM likes WHERE post_id=? AND user_id=?', ...args).changes) run('INSERT INTO likes VALUES (?,?)', ...args);
  res.json({});
});

app.get('/api/posts/:id/comments', findPost, (req, res) =>
  res.json(all('SELECT c.body, u.username FROM comments c JOIN users u ON u.id=c.user_id WHERE post_id=? ORDER BY c.id', req.params.id)));

app.post('/api/posts/:id/comments', findPost, (req, res) => {
  const body = text(req.body.body, 300);
  if (!body) return fail(res, 400, 'Comment is empty');
  run('INSERT INTO comments(post_id,user_id,body) VALUES (?,?,?)', req.params.id, req.user.id, body);
  res.status(201).json({});
});

app.get('/api/users/:name', (req, res) => {
  const u = get(`SELECT id, username, bio,
    (SELECT COUNT(*) FROM followers WHERE following_id=users.id) followers,
    (SELECT COUNT(*) FROM followers WHERE follower_id=users.id) following
    FROM users WHERE username=?`, req.params.name);
  if (!u) return fail(res, 404, 'User not found');
  u.isFollowing = !!get('SELECT 1 FROM followers WHERE follower_id=? AND following_id=?', req.user.id, u.id);
  res.json(u);
});

app.put('/api/me', (req, res) => {
  run('UPDATE users SET bio=? WHERE id=?', text(req.body.bio, 160), req.user.id);
  res.json({});
});

app.post('/api/users/:name/follow', (req, res) => {
  const u = get('SELECT id FROM users WHERE username=?', req.params.name);
  if (!u || u.id === req.user.id) return fail(res, 400, 'Cannot follow this user');
  const args = [req.user.id, u.id];
  if (!run('DELETE FROM followers WHERE follower_id=? AND following_id=?', ...args).changes) run('INSERT INTO followers VALUES (?,?)', ...args);
  res.json({});
});

app.listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
