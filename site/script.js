const form = document.querySelector('#upload-form');
const input = document.querySelector('#media-input');
const dropzone = document.querySelector('#dropzone');
const previewList = document.querySelector('#preview-list');
const caption = document.querySelector('#caption');
const postTitle = document.querySelector('#post-title');
const count = document.querySelector('#char-count');
const submit = document.querySelector('#share-button');
const status = document.querySelector('#status');
const feed = document.querySelector('#feed');
const feedCount = document.querySelector('#feed-count');

const MAX_BYTES = 50 * 1024 * 1024;
const MAX_FILES = 8;
const DB_NAME = 'an-paylasimlari';
const DB_VERSION = 1;
let files = [];
let posts = [];
let isSubmitting = false;

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('Bu tarayıcı IndexedDB depolamasını desteklemiyor.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('posts')) {
        db.createObjectStore('posts', { keyPath: 'id', autoIncrement: true });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function savePost(post) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('posts', 'readwrite');
    // Store media as Blob, which has broader IndexedDB support than File objects.
    const storedPost = {
      ...post,
      media: post.media.map(file => {
        const blob = file.blob instanceof Blob ? file.blob : file;
        return { name: file.name, type: file.type, blob: blob.slice(0, blob.size, file.type) };
      })
    };
    transaction.objectStore('posts').add(storedPost);
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error); };
    transaction.onabort = () => { db.close(); reject(transaction.error); };
  });
}

async function loadPosts() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('posts', 'readonly').objectStore('posts').getAll();
    request.onsuccess = () => { db.close(); resolve(request.result); };
    request.onerror = () => { db.close(); reject(request.error); };
  });
}

function say(message, error = false) {
  status.textContent = message;
  status.classList.toggle('error', error);
}

function addMediaElement(container, file, preview = false) {
  const isVideo = file.type.startsWith('video/');
  const media = document.createElement(isVideo ? 'video' : 'img');
  media.src = URL.createObjectURL(file.blob || file);
  if (isVideo) {
    media.playsInline = true;
    media.preload = 'metadata';
    if (preview) media.muted = true;
    else media.controls = true;
  } else {
    media.alt = preview ? file.name : 'Paylaşılan fotoğraf';
  }
  container.append(media);
  return media;
}

function renderPreviews() {
  previewList.replaceChildren();
  files.forEach((file, index) => {
    const item = document.createElement('div');
    item.className = 'preview-item';
    addMediaElement(item, file, true);
    if (file.type.startsWith('video/')) {
      const label = document.createElement('span');
      label.className = 'video-label';
      label.textContent = '▶ Video';
      item.append(label);
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove-file';
    remove.setAttribute('aria-label', `${file.name} dosyasını kaldır`);
    remove.textContent = '×';
    remove.addEventListener('click', () => {
      files.splice(index, 1);
      renderPreviews();
      say('');
    });
    item.append(remove);
    previewList.append(item);
  });
  submit.disabled = files.length === 0;
}

function addFiles(selected) {
  const incoming = Array.from(selected);
  if (!incoming.length) return;
  if (incoming.some(file => !file.type.startsWith('image/') && !file.type.startsWith('video/'))) {
    say('Yalnızca fotoğraf veya video dosyası ekleyebilirsin.', true);
    return;
  }
  const tooLarge = incoming.find(file => file.size > MAX_BYTES);
  if (tooLarge) {
    say(`${tooLarge.name} 50 MB sınırını aşıyor.`, true);
    return;
  }
  if (files.length + incoming.length > MAX_FILES) {
    say(`En fazla ${MAX_FILES} dosya ekleyebilirsin.`, true);
    return;
  }
  files.push(...incoming);
  renderPreviews();
  say(`${incoming.length} dosya eklendi. Paylaşmaya hazır.`);
}

function renderPost(postData) {
  const post = document.createElement('article');
  post.className = 'post';
  const head = document.createElement('div');
  head.className = 'post-head';
  const avatar = document.createElement('span');
  avatar.className = 'post-avatar';
  avatar.textContent = 'B';
  const identity = document.createElement('div');
  const name = document.createElement('div');
  name.className = 'post-name';
  name.textContent = 'Ben';
  const time = document.createElement('div');
  time.className = 'post-time';
  time.textContent = postData.createdAt
    ? new Date(postData.createdAt).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })
    : 'Şimdi';
  identity.append(name, time);
  head.append(avatar, identity);
  post.append(head);

  if (postData.title) {
    const title = document.createElement('h3');
    title.className = 'post-title';
    title.textContent = postData.title;
    post.append(title);
  }

  if (postData.caption) {
    const body = document.createElement('p');
    body.className = 'post-caption';
    body.textContent = postData.caption;
    post.append(body);
  }
  const mediaWrap = document.createElement('div');
  mediaWrap.className = 'post-media';
  postData.media.forEach(file => addMediaElement(mediaWrap, file));
  post.append(mediaWrap);
  return post;
}

async function initializeFeed() {
  try {
    posts = await loadPosts();
    posts.sort((a, b) => b.createdAt - a.createdAt);
    feed.replaceChildren();
    if (posts.length) {
      posts.forEach(post => feed.append(renderPost(post)));
    } else {
      showEmptyFeed();
    }
    updatePostCount();
  } catch (error) {
    console.error('Paylaşımlar yüklenemedi:', error);
    say('Kayıtlı paylaşımlar açılamadı. Tarayıcı depolama alanını kontrol et.', true);
  }
}

function showEmptyFeed() {
  const empty = document.createElement('div');
  empty.className = 'empty-feed';
  const symbol = document.createElement('span');
  symbol.textContent = '✳';
  const message = document.createElement('p');
  message.textContent = 'Henüz paylaşım yok. İlk anı sen paylaş.';
  empty.append(symbol, message);
  feed.replaceChildren(empty);
}

function updatePostCount() {
  feedCount.textContent = `${posts.length} paylaşım`;
}

input.addEventListener('change', event => {
  addFiles(event.target.files);
  input.value = '';
});
caption.addEventListener('input', () => { count.textContent = `${caption.value.length} / 280`; });
dropzone.addEventListener('keydown', event => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    input.click();
  }
});
['dragenter', 'dragover'].forEach(type => dropzone.addEventListener(type, event => {
  event.preventDefault();
  dropzone.classList.add('dragover');
}));
['dragleave', 'drop'].forEach(type => dropzone.addEventListener(type, event => {
  event.preventDefault();
  dropzone.classList.remove('dragover');
}));
dropzone.addEventListener('drop', event => addFiles(event.dataTransfer.files));

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!files.length || isSubmitting) return;
  isSubmitting = true;
  submit.disabled = true;
  say('Paylaşım kaydediliyor…');
  const postData = {
    title: postTitle.value.trim(),
    caption: caption.value.trim(),
    createdAt: Date.now(),
    media: files.map(file => ({ name: file.name, type: file.type, blob: file }))
  };
  try {
    await savePost(postData);
    posts.unshift(postData);
    const empty = feed.querySelector('.empty-feed');
    if (empty) empty.remove();
    feed.prepend(renderPost(postData));
    updatePostCount();
    files = [];
    postTitle.value = '';
    caption.value = '';
    count.textContent = '0 / 280';
    renderPreviews();
    say('Paylaşımın bu cihazda kaydedildi. Sayfayı yenilesen de burada kalacak.');
    document.querySelector('.feed-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    console.error('Paylaşım kaydedilemedi:', error);
    submit.disabled = false;
    const cause = error?.name === 'QuotaExceededError'
      ? 'Tarayıcının depolama alanı dolmuş. Daha küçük dosyalarla tekrar dene.'
      : error?.name === 'SecurityError'
        ? 'Tarayıcı bu sayfadan kalıcı depolamaya izin vermiyor. Sayfayı localhost üzerinden açıp tekrar dene.'
        : `Kayıt yapılamadı (${error?.name || 'bilinmeyen hata'}). Sayfayı localhost üzerinden açıp tekrar dene.`;
    say(cause, true);
  } finally {
    isSubmitting = false;
    submit.disabled = files.length === 0;
  }
});

initializeFeed();
