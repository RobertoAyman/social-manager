/* Social Manager V14.3.1 — local outline icon system.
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
    trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
    eye:'<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    ban:'<circle cx="12" cy="12" r="9"/><path d="m5.5 5.5 13 13"/>',
    link:'<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.5-1.5"/>',
    moon:'<path d="M20 15.5A8.5 8.5 0 1 1 8.5 4a7 7 0 0 0 11.5 11.5Z"/>',
    key:'<circle cx="8" cy="15" r="5"/><path d="m11.5 11.5 8-8M17 6l3 3M14 9l2 2"/>',
    calculator:'<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h8"/>',
    detective:'<circle cx="12" cy="10" r="4"/><path d="M4 21a8 8 0 0 1 16 0M5 8h14l-2-4H7L5 8Z"/>',
    expand:'<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    users:'<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 5a4 4 0 0 1 0 7M17 15a7 7 0 0 1 5 6"/>',
    user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    scroll:'<path d="M7 4h11a3 3 0 0 1 0 6H7M7 4a3 3 0 0 0-3 3v10a3 3 0 0 0 6 0V7M7 20h11"/>',
    tag:'<path d="m3 3 9 1 9 9-8 8-9-9-1-9Z"/><circle cx="8" cy="8" r="1.5"/>',
    database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    brain:'<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 3 3V4ZM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-3 3V4Z"/>',
    broom:'<path d="m14 3 7 7M12 8l4 4-3 3H6l-3 6 6-3v-7l3-3Z"/>',
    palette:'<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-.5-2 1-2h2a4 4 0 0 0 4-4c0-5-4-10-9-10Z"/><circle cx="7.5" cy="10" r="1"/><circle cx="12" cy="7" r="1"/><circle cx="16.5" cy="10" r="1"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/>',
    heart:'<path d="M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9Z"/>',
    camera:'<path d="M4 8h3l2-3h6l2 3h3v11H4V8Z"/><circle cx="12" cy="13" r="3.5"/>',
    repeat:'<path d="m17 2 4 4-4 4M21 6H8a4 4 0 0 0-4 4M7 22l-4-4 4-4M3 18h13a4 4 0 0 0 4-4"/>',
    volume:'<path d="M4 10v4h4l5 5V5L8 10H4Z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
    tool:'<path d="M14.5 6.5a4 4 0 0 1 5-5l-2.5 2.5 1 3 3 1a4 4 0 0 1-5 5L7 22l-3-3 9-9a4 4 0 0 1 1.5-3.5Z"/>',
    handshake:'<path d="m8 12 3 3a2 2 0 0 0 3 0l2-2M3 8l5-3 4 3 4-3 5 3-4 6-3-2-3 3a2 2 0 0 1-3 0l-5-7Z"/>',
    building:'<path d="M5 21V4h11v17M16 10h4v11M3 21h18M8 8h2M12 8h1M8 12h2M12 12h1M8 16h2M12 16h1"/>',
    book:'<path d="M5 3h14v18H5zM9 3v18"/>',
    idea:'<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12c.7.6 1 1.2 1 2h6c0-.8.3-1.4 1-2a7 7 0 0 0-4-12Z"/>',
    briefcase:'<rect x="3" y="7" width="18" height="13" rx="3"/><path d="M9 7V5a3 3 0 0 1 6 0v2M3 13h18"/>',
    note:'<path d="M6 3h9l4 4v14H6V3Z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    sliders:'<path d="M5 7h14M5 12h14M5 17h14"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="17" r="2"/>',
    hook:'<path d="M12 3v10a5 5 0 1 1-5-5"/>',
    dot:'<circle cx="12" cy="12" r="4"/>'
  };
  var EMOJI = {
    '⚠':'alert','🚨':'alert','✅':'check','✔':'check','✓':'check','❌':'x','✕':'close','🔄':'refresh','✨':'sparkles','⚡':'bolt',
    '📊':'chart','📈':'trend','📉':'trend','📅':'calendar','🗓':'calendar','📋':'clipboard','📌':'pin','📱':'phone','💾':'save',
    '💰':'money','💵':'money','💳':'card','🎯':'target','💬':'message','📁':'folder','📂':'folder','📦':'package','🎬':'film',
    '🔥':'fire','🔐':'lock','🔒':'lock','📡':'wifi','☁':'cloud','🌐':'globe','★':'star','☆':'star','⭐':'star','🔔':'bell','🔕':'bell',
    '⚙':'settings','📝':'edit','✏':'edit','🔍':'search','🎙':'mic','🤖':'bot','🏆':'trophy','🚀':'rocket','🎉':'party','🔇':'bell',
    '🗑':'trash','👁':'eye','🚫':'ban','🔗':'link','🌙':'moon','🔑':'key','🧮':'calculator','🕵':'detective','⛶':'expand','➕':'plus','👥':'users','👤':'user','📜':'scroll','🏷':'tag','🗄':'database','🧠':'brain','🧹':'broom','🎡':'target','🎨':'palette','☀':'sun','❤':'heart','🌟':'star','🌸':'sparkles','🎄':'sparkles','🎒':'package','🎛':'sliders','🏢':'building','🐑':'dot','👀':'eye','👋':'message','👍':'check','💐':'sparkles','💡':'idea','💤':'moon','💼':'briefcase','📘':'book','📸':'camera','🔁':'repeat','🔊':'volume','🕌':'building','🗒':'note','🗗':'calendar','🗣':'message','😵':'alert','🙈':'eye','🛑':'ban','🛠':'tool','🤝':'handshake','🧳':'briefcase','🪝':'hook',
    '🟢':'dot','🔴':'dot','🟡':'dot','🟠':'dot','🔵':'dot','🟣':'dot','⚪':'dot','⚫':'dot'
  };
  function icon(name) {
    return '<svg class="ds-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (PATHS[name] || PATHS.dot) + '</svg>';
  }
  window.SMIcon = icon;
  window.SM_ICON_PATHS = PATHS;

  var SKIP = 'script,style,textarea,input,select,option,pre,code,[data-keep-emoji],.ai-output-box,.report-output,.whatsapp-report';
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
      holder.innerHTML = icon(EMOJI[raw] || 'dot');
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
