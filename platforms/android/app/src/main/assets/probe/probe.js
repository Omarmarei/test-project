/*
 * The shell's probe (RELAY step 100c, PLAN-3 §3 "It must answer"). Every result is a console line
 * `PROBE <name> <json>`, which the shell copies to logcat (tag LabloConsole).
 * Written for WebView 66: no syntax past ES2017. A plain page script (no bundler), so the browser
 * globals it uses are declared here.
 */
/* global window, document, location, navigator, console, fetch, URL, Blob, Worker, setTimeout, clearTimeout, performance, innerWidth, innerHeight, devicePixelRatio, screen, crypto */
(function () {
  'use strict';
  var ORIGIN = location.origin;
  // The mock provider on the PC, reached through `adb reverse tcp:8080 tcp:8080` (never the internet).
  var MOCK = 'http://127.0.0.1:8080/';
  var out = document.getElementById('out');

  function report(name, value) {
    var line = 'PROBE ' + name + ' ' + JSON.stringify(value);
    console.log(line);
    var item = document.createElement('li');
    item.textContent = line;
    out.appendChild(item);
  }

  function net(address) {
    return ORIGIN + '/net/?u=' + encodeURIComponent(address);
  }

  function pageFetch(address) {
    return fetch(net(address)).then(function (r) {
      return r.text().then(function (t) {
        return { status: r.status, lablo: r.headers.get('X-Lablo-Status'), body: t.slice(0, 60) };
      });
    }).catch(function (e) { return { error: String(e) }; });
  }

  var WORKER_SOURCE = [
    'function idbRoundTrip() { return new Promise(function (ok, bad) {',
    '  var q = indexedDB.open("probe-worker", 1);',
    '  q.onupgradeneeded = function () { q.result.createObjectStore("s"); };',
    '  q.onerror = function () { bad(q.error); };',
    '  q.onsuccess = function () {',
    '    var db = q.result; var tx = db.transaction("s", "readwrite");',
    '    tx.objectStore("s").put({ at: Date.now() }, "k");',
    '    tx.onerror = function () { bad(tx.error); };',
    '    tx.oncomplete = function () {',
    '      var g = db.transaction("s").objectStore("s").get("k");',
    '      g.onsuccess = function () { ok({ ok: !!(g.result && g.result.at) }); };',
    '      g.onerror = function () { bad(g.error); };',
    '    };',
    '  };',
    '}); }',
    'self.onmessage = async function (e) {',
    '  var urls = e.data.urls, res = { fetch: [] };',
    '  for (var i = 0; i < urls.length; i++) {',
    '    try { var r = await fetch(urls[i]); var t = await r.text();',
    '      res.fetch.push({ status: r.status, lablo: r.headers.get("X-Lablo-Status"), body: t.slice(0, 60) }); }',
    '    catch (err) { res.fetch.push({ error: String(err) }); }',
    '  }',
    '  try { var x = new XMLHttpRequest(); x.open("GET", urls[0], false); x.send();',
    '    res.xhr = { status: x.status, body: x.responseText.slice(0, 60) }; }',
    '  catch (err) { res.xhr = { error: String(err) }; }',
    '  try { res.idb = await idbRoundTrip(); } catch (err) { res.idb = { error: String(err) }; }',
    '  self.postMessage(res);',
    '};'
  ].join('\n');

  function workerRun() {
    return new Promise(function (resolve) {
      var timer = setTimeout(function () { resolve({ error: 'timeout' }); }, 20000);
      try {
        var url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
        var worker = new Worker(url);
        worker.onmessage = function (e) { clearTimeout(timer); resolve(e.data); };
        worker.onerror = function (e) { clearTimeout(timer); resolve({ error: 'worker: ' + e.message }); };
        worker.postMessage({ urls: [net('probe://ok'), net('probe://304'), net(MOCK)] });
      } catch (e) {
        clearTimeout(timer);
        resolve({ error: String(e) });
      }
    });
  }

  document.addEventListener('keydown', function (e) {
    report('key', { key: e.key, code: e.code, keyCode: e.keyCode });
  });

  async function main() {
    var shell = window.LabloShell;
    report('ua', navigator.userAgent);
    report('chrome', (navigator.userAgent.match(/Chrome\/([\d.]+)/) || [])[1] || null);
    report('webview-package', shell ? shell.webViewPackage() : null);
    report('start', { sinceCreateMs: shell ? shell.sinceCreate() : null, pageMs: Math.round(performance.now()) });
    report('screen', { inner: [innerWidth, innerHeight], dpr: devicePixelRatio, screen: [screen.width, screen.height] });
    report('secure', { isSecureContext: window.isSecureContext, subtle: !!(window.crypto && crypto.subtle) });
    report('page-ok', await pageFetch('probe://ok'));
    report('page-304', await pageFetch('probe://304'));
    report('page-raw304', await pageFetch('probe://raw304'));
    report('page-real', await pageFetch(MOCK));
    report('worker', await workerRun());
    report('done', true);
  }

  main();
})();
