/* 獨立網頁版：用 fetch 呼叫 Apps Script API，並處理 Google 登入 */
(function () {
  'use strict';
  var CFG = window.LEDGER_CONFIG || {};
  var KEY = 'ledger.session';
  var overlay = null;

  function get() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function set(v) { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch (e) { /* 忽略 */ } }
  function clearData() { window.LedgerLoggedOut = true; set('');try { localStorage.removeItem('ledger.boot'); } catch (e) { /* 忽略 */ } }

  // Content-Type 用 text/plain，瀏覽器不會先送 OPTIONS（Apps Script 不支援）
  function post(body) {
    return fetch(CFG.apiUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) {
        if (!r.ok) throw new Error('伺服器回應錯誤（' + r.status + '）');
        return r.json();
      }, function () { throw new Error('連線失敗，請檢查網路'); });
  }

  function fail(msg, auth) {
    var e = new Error(msg);
    e.auth = !!auth;
    return e;
  }

  function call(action, payload) {
    if (!CFG.apiUrl || !CFG.clientId) return Promise.reject(fail('還沒設定 config.js 的 apiUrl 和 clientId'));
    var session = get();
    if (!session) { showLogin(''); return Promise.reject(fail('請先登入', true)); }
    return post({ action: action, session: session, payload: payload || null }).then(function (r) {
      if (r.session) set(r.session);
      if (r.ok) return r.data;
      if (r.auth) { clearData(); showLogin(r.error); }
      throw fail(r.error || '伺服器沒有回應', r.auth);
    });
  }

  function loadGsi() {
    return new Promise(function (resolve, reject) {
      if (window.google && google.accounts) return resolve();
      var s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = resolve;
      s.onerror = function () { s.remove(); reject(new Error('無法載入 Google 登入，請檢查網路')); };
      document.head.appendChild(s);
    });
  }

  function showLogin(msg) {
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'login';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:200;background:var(--paper);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center';
      overlay.innerHTML = '<h1 style="font-size:22px;margin:0">家庭帳本</h1><p class="muted" style="margin:0"></p><div></div>';
      document.body.appendChild(overlay);
    }
    var text = overlay.querySelector('p');
    var box = overlay.querySelector('div');
    text.textContent = msg || '請用你的 Google 帳號登入';
    loadGsi().then(function () {
      google.accounts.id.initialize({ client_id: CFG.clientId, callback: onCredential, auto_select: true });
      box.textContent = '';
      google.accounts.id.renderButton(box, { theme: 'outline', size: 'large', text: 'signin_with', locale: 'zh_TW' });
    }, function (e) { text.textContent = e.message; });
  }

  function onCredential(res) {
    var text = overlay.querySelector('p');
    text.textContent = '登入中…';
    post({ action: 'login', idToken: res.credential }).then(function (r) {
      if (!r.ok) { text.textContent = r.error; return; }
      clearData(); // 換帳號時不能看到上一個人的快取
      set(r.data.session);
      location.reload();
    }).catch(function (e) { text.textContent = e.message; });
  }

  function logout() {
    clearData();
    if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
    location.reload();
  }

  window.LedgerWeb = { call: call };

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-act="web-logout"]')) logout();
  });
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
})();
