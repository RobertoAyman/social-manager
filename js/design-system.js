/* Social Manager V14.3.0 — local outline icon system.
   Replaces decorative emoji in the application chrome with one 24px,
   1.5px-stroke SVG family. Report/copy/data surfaces are intentionally excluded. */
(function () {
  'use strict';
  var PATHS = {
    alert:'<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v5"/><path d="M12 17.5h.01"/>',
    check:'<circle cx="12" cy="12" r="9"/><path d="m8.5 12.2 2.4 2.4 4.8-5"/>',
    x:'<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
    close:'<path d="M6 6l12 12M18 6 6 18"/>',
    refresh:'<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 3v5h-5"/>',
    sparkles:'<path d="m12 3 1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5L12 3Z"/><path d="m19 15 .7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7L19 15Z"/>',
    bolt:'<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z"/>',
    chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    clipboard:'<rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 4.5V3h6v1.5M9 11h6M9 15h4"/>',
    pin:'<path d="m14 4 6 6-4 1-3 5-2-2-5 5-1-1 5-5-2-2 5-3 1-4Z"/>',
    phone:'<rect x="7" y="2" width="10" height="20" rx="3"/><path d="M11 18h2"/>',
    save:'<path d="M5 3h12l4 4v14H5V3Z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>',
    money:'<circle cx="12" cy="12" r="9"/><path d="M15 8.5c-.7-1-1.7-1.5-3-1.5-1.8 0-3 .9-3 2.2 0 3 6 1.4 6 4 0 1.4-1.3 2.3-3.2 2.3-1.4 0-2.6-.6-3.3-1.7M12 5v14"/>',
    card:'<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/>',
    target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    message:'<path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v8Z"/>',
    folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
    package:'<path d="m12 3 9 5v8l-9 5-9-5V8l9-5Z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
    film:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 4v16M16 4v16M3 9h5M3 15h5M16 9h5M16 15h5"/>',
    trend:'<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    fire:'<path d="M12 3s5 4.2 5 9a5 5 0 0 1-10 0c0-2 1-3.7 2.3-5.2.3 1.2 1 2 2 2.5C11 7 11.4 5 12 3Z"/>',
    lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    wifi:'<path d="M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0"/><path d="M12 20h.01"/>',
    cloud:'<path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.2 8.6 4.5 4.5 0 0 0 7 18Z"/>',
    globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    star:'<path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1-5.4-2.9-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8L12 3Z"/>',
    bell:'<path d="M18 16H6c1.5-1.7 2-3.4 2-6a4 4 0 0 1 8 0c0 2.6.5 4.3 2 6Z"/><path d="M10 19a2 2 0 0 0 4 0"/>',
    settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/>',
    edit:'<path d="m4 20 4.5-1L20 7.5a2.1 2.1 0 0 0-3-3L5.5 16 4 20Z"/><path d="m14.5 6.5 3 3"/>',
    search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    mic:'<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/>',
    bot:'<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 8V4M8 13h.01M16 13h.01M9 17h6"/>',
    trophy:'<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
    rocket:'<path d="M5 15c-1.5 1.2-2 5-2 5s3.8-.5 5-2M14 4c3-1.5 6-1 6-1s.5 3-1 6l-7 7-5-5 7-7Z"/><circle cx="14.5" cy="9.5" r="1.5"/>',
    party:'<path d="m4 20 3-10 7 7-10 3Z"/><path d="M14 4h.01M18 7h.01M20 3v3M17 11h3"/>',
    dot:'<circle cx="12" cy="12" r="4"/>'
  };
  var EMOJI = {
    '⚠':'alert','🚨':'alert','✅':'check','✔':'check','✓':'check','❌':'x','✕':'close','🔄':'refresh','✨':'sparkles','⚡':'bolt',
    '📊':'chart','📈':'trend','📉':'trend','📅':'calendar','🗓':'calendar','📋':'clipboard','📌':'pin','📱':'phone','💾':'save',
    '💰':'money','💵':'money','💳':'card','🎯':'target','💬':'message','📁':'folder','📂':'folder','📦':'package','🎬':'film',
    '🔥':'fire','🔐':'lock','🔒':'lock','📡':'wifi','☁':'cloud','🌐':'globe','★':'star','☆':'star','⭐':'star','🔔':'bell','🔕':'bell',
    '⚙':'settings','📝':'edit','✏':'edit','🔍':'search','🎙':'mic','🤖':'bot','🏆':'trophy','🚀':'rocket','🎉':'party','🔇':'bell',
    '🟢':'dot','🔴':'dot','🟡':'dot','🟠':'dot','🔵':'dot','🟣':'dot','⚪':'dot','⚫':'dot'
  };
  function icon(name) {
    return '<svg class="ds-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (PATHS[name] || PATHS.dot) + '</svg>';
  }
  window.SMIcon = icon;
  window.SM_ICON_PATHS = PATHS;

  var SKIP = 'script,style,textarea,input,pre,code,[data-keep-emoji],.ai-output-box,.report-output,.whatsapp-report';
  var EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]\uFE0F?/gu;
  var scheduled = false;

  function replaceTextNode(node) {
    var text = node.nodeValue;
    if (!text || !EMOJI_RE.test(text)) { EMOJI_RE.lastIndex = 0; return; }
    EMOJI_RE.lastIndex = 0;
    var parent = node.parentNode;
    if (!parent || (parent.closest && parent.closest(SKIP))) return;
    var frag = document.createDocumentFragment();
    var last = 0; var match;
    while ((match = EMOJI_RE.exec(text))) {
      if (match.index > last) frag.appendChild(document.createTextNode(text.slice(last, match.index)));
      var raw = match[0].replace(/\uFE0F/g, '');
      var holder = document.createElement('span');
      holder.innerHTML = icon(EMOJI[raw] || 'sparkles');
      frag.appendChild(holder.firstChild);
      last = match.index + match[0].length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    parent.replaceChild(frag, node);
  }
  function scan(root) {
    if (!root || !document.body) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        return node.parentNode && node.parentNode.closest && node.parentNode.closest(SKIP)
          ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(replaceTextNode);
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () { scheduled = false; scan(document.body); });
  }
  function start() {
    scan(document.body);
    if ('MutationObserver' in window) {
      new MutationObserver(function (records) {
        if (records.some(function (r) { return r.addedNodes && r.addedNodes.length; })) schedule();
      }).observe(document.body, { childList: true, subtree: true });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
