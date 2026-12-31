# Mini Social
A small social media app: profiles, posts, comments, likes and follows.

**Stack:** HTML, CSS, JavaScript, Express.js, SQLite (Node's built-in `node:sqlite`).

## Run
Needs Node.js 22.13 or newer.

    npm install
    npm start

Open http://localhost:3000. The database `social.db` is created on first run.

## API
| Method | Route | Purpose |
|---|---|---|
| POST | /api/register, /api/login, /api/logout | Accounts |
| GET | /api/posts?feed=all or following | Feed |
| POST | /api/posts | Create post |
| DELETE | /api/posts/:id | Delete own post |
| POST | /api/posts/:id/like | Like or unlike |
| GET, POST | /api/posts/:id/comments | Comments |
| GET | /api/users/:username | Profile |
| PUT | /api/me | Edit bio |
| POST | /api/users/:username/follow | Follow or unfollow |
