const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

async function api(path, method = 'GET', data) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.token || '') },
    body: data && JSON.stringify(data)
  });
  const json = await res.json();
  if (!res.ok) {
    if (res.status === 401 && localStorage.token) { localStorage.clear(); render(); }
    throw new Error(json.error);
  }
  return json;
}

window.addEventListener('unhandledrejection', e => {
  $('#msg').textContent = e.reason.message;
  setTimeout(() => ($('#msg').textContent = ''), 3000);
});

function authView() {
  app.innerHTML = `<form><h2>Log in or sign up</h2>
    <input name="username" placeholder="Username" required>
    <input name="password" type="password" placeholder="Password (6+ characters)" required>
    <button value="login">Log in</button> <button value="register" class="quiet">Sign up</button></form>`;
  $('form').onsubmit = async e => {
    e.preventDefault();
    const r = await api('/' + e.submitter.value, 'POST', Object.fromEntries(new FormData(e.target)));
    localStorage.token = r.token;
    localStorage.username = r.username;
    location.hash = '#/';
    render();
  };
}

function postCard(p) {
  const el = document.createElement('article');
  el.innerHTML = `<a href="#/u/${esc(p.username)}">@${esc(p.username)}</a><small>${new Date(p.created.replace(' ', 'T') + 'Z').toLocaleString()}</small>
    <p class="body">${esc(p.body)}</p>
    <button class="like ${p.liked ? '' : 'quiet'}">${p.liked ? 'Liked' : 'Like'} (${p.likes})</button>
    <button class="talk quiet">Comments (${p.comments})</button>
    ${p.username === localStorage.username ? '<button class="del quiet">Delete</button>' : ''}
    <div class="thread"></div>`;
  $('.like', el).onclick = async () => { await api(`/posts/${p.id}/like`, 'POST'); render(); };
  if ($('.del', el)) $('.del', el).onclick = async () => { await api(`/posts/${p.id}`, 'DELETE'); render(); };
  $('.talk', el).onclick = async () => {
    const list = await api(`/posts/${p.id}/comments`);
    const box = $('.thread', el);
    box.innerHTML = list.map(c => `<p class="body"><a href="#/u/${esc(c.username)}">@${esc(c.username)}</a> ${esc(c.body)}</p>`).join('') +
      '<input placeholder="Write a comment and press Enter" maxlength="300">';
    $('input', box).onkeydown = async e => {
      if (e.key !== 'Enter' || !e.target.value.trim()) return;
      await api(`/posts/${p.id}/comments`, 'POST', { body: e.target.value });
      $('.talk', el).textContent = `Comments (${++p.comments})`;
      $('.talk', el).click();
    };
  };
  return el;
}

async function profileView(name) {
  const u = await api('/users/' + encodeURIComponent(name));
  const mine = u.username === localStorage.username;
  app.innerHTML = `<div class="profile"><h2>@${esc(u.username)}</h2>
    <p class="body">${esc(u.bio || 'No bio yet.')}</p>
    <p>${u.followers} followers, ${u.following} following</p>
    <button id="act">${mine ? 'Edit bio' : u.isFollowing ? 'Unfollow' : 'Follow'}</button></div>`;
  $('#act').onclick = async () => {
    if (mine) {
      const bio = prompt('Your bio', u.bio);
      if (bio === null) return;
      await api('/me', 'PUT', { bio });
    } else await api(`/users/${u.username}/follow`, 'POST');
    render();
  };
  app.append(...(await api('/posts?user=' + u.username)).map(postCard));
}

async function feedView(feed) {
  app.innerHTML = `<form><textarea maxlength="500" placeholder="What's on your mind?" required></textarea><button>Post</button></form>
    <p><a href="#/">Everyone</a> | <a href="#/following">Following</a></p>`;
  $('form').onsubmit = async e => {
    e.preventDefault();
    await api('/posts', 'POST', { body: $('textarea').value });
    render();
  };
  const posts = await api('/posts?feed=' + feed);
  app.append(...posts.map(postCard));
  if (!posts.length) app.append('No posts yet. Write one, or follow someone from the Everyone tab.');
}

function render() {
  const nav = $('#nav');
  nav.innerHTML = '';
  if (!localStorage.token) return authView();
  nav.innerHTML = `<a href="#/">Home</a><a href="#/u/${esc(localStorage.username)}">My profile</a><button>Log out</button>`;
  $('button', nav).onclick = async () => { await api('/logout', 'POST'); localStorage.clear(); render(); };
  const [, page, name] = location.hash.split('/');
  return page === 'u' ? profileView(name) : feedView(page === 'following' ? 'following' : 'all');
}

window.onhashchange = render;
render();
