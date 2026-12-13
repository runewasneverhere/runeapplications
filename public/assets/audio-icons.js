(function () {
  const root = window.RuneAudio;

  const paths = {
    play: '<polygon points="7 4 20 12 7 20 7 4" fill="currentColor"></polygon>',
    pause: '<rect x="6" y="4" width="4" height="16" fill="currentColor"></rect><rect x="14" y="4" width="4" height="16" fill="currentColor"></rect>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="1" fill="currentColor"></rect>',
    skipStart: '<line x1="5" y1="4" x2="5" y2="20"></line><polygon points="19 4 9 12 19 20 19 4" fill="currentColor"></polygon>',
    skipEnd: '<line x1="19" y1="4" x2="19" y2="20"></line><polygon points="5 4 15 12 5 20 5 4" fill="currentColor"></polygon>',
    loop: '<path d="M17 2l4 4-4 4"></path><path d="M3 11V9a3 3 0 0 1 3-3h15"></path><path d="M7 22l-4-4 4-4"></path><path d="M21 13v2a3 3 0 0 1-3 3H3"></path>',
    selection: '<rect x="4" y="5" width="16" height="14" stroke-dasharray="3 3"></rect><polygon points="10 9 16 12 10 15 10 9" fill="currentColor"></polygon>',
    undo: '<path d="M9 14L4 9l5-5"></path><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"></path>',
    redo: '<path d="M15 14l5-5-5-5"></path><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"></path>',
    cut: '<circle cx="6" cy="6" r="3"></circle><circle cx="6" cy="18" r="3"></circle><line x1="20" y1="4" x2="8.1" y2="15.9"></line><line x1="14.5" y1="14.5" x2="20" y2="20"></line><line x1="8.1" y1="8.1" x2="12" y2="12"></line>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>',
    paste: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1"></rect>',
    trash: '<path d="M3 6h18"></path><path d="M8 6V4h8v2"></path><path d="M19 6l-1 14H6L5 6"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line>',
    split: '<line x1="12" y1="3" x2="12" y2="21"></line><path d="M8 7l-4 5 4 5"></path><path d="M16 7l4 5-4 5"></path>',
    duplicate: '<rect x="3" y="7" width="11" height="14" rx="2"></rect><path d="M10 3h9a2 2 0 0 1 2 2v11"></path>',
    trim: '<path d="M6 2v14a2 2 0 0 0 2 2h14"></path><path d="M2 6h14a2 2 0 0 1 2 2v14"></path>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line>',
    fileAdd: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><path d="M14 2v6h6"></path><line x1="12" y1="12" x2="12" y2="18"></line><line x1="9" y1="15" x2="15" y2="15"></line>',
    trackAdd: '<line x1="3" y1="7" x2="15" y2="7"></line><line x1="3" y1="13" x2="15" y2="13"></line><line x1="3" y1="19" x2="11" y2="19"></line><line x1="19" y1="14" x2="19" y2="22"></line><line x1="15" y1="18" x2="23" y2="18"></line>',
    zoomIn: '<circle cx="11" cy="11" r="7"></circle><line x1="21" y1="21" x2="16.5" y2="16.5"></line><line x1="11" y1="8" x2="11" y2="14"></line><line x1="8" y1="11" x2="14" y2="11"></line>',
    zoomOut: '<circle cx="11" cy="11" r="7"></circle><line x1="21" y1="21" x2="16.5" y2="16.5"></line><line x1="8" y1="11" x2="14" y2="11"></line>',
    fit: '<path d="M3 12h18"></path><path d="M7 8l-4 4 4 4"></path><path d="M17 8l4 4-4 4"></path>',
    zoomSelection: '<rect x="3" y="6" width="18" height="12" stroke-dasharray="3 3"></rect><path d="M9 10l-2 2 2 2"></path><path d="M15 10l2 2-2 2"></path>',
    up: '<polyline points="6 15 12 9 18 15"></polyline>',
    down: '<polyline points="6 9 12 15 18 9"></polyline>',
    export: '<path d="M12 3v12"></path><path d="M7 10l5 5 5-5"></path><path d="M4 20h16"></path>',
    reset: '<path d="M3 12a9 9 0 1 0 3-6.7"></path><polyline points="3 4 3 10 9 10"></polyline>',
    selectAll: '<rect x="4" y="4" width="16" height="16" rx="2"></rect><polyline points="8 12 11 15 16 9"></polyline>',
    tone: '<path d="M2 12c2.5-9 5-9 7.5 0s5 9 7.5 0c1.2-4 2.7-6 5-6"></path>',
    silence: '<line x1="3" y1="12" x2="21" y2="12" stroke-dasharray="2 3"></line>',
    speaker: '<polygon points="4 9 8 9 13 5 13 19 8 15 4 15 4 9"></polygon><path d="M16.5 8.5a5 5 0 0 1 0 7"></path>',
    drop: '<path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"></path><path d="M12 3v12"></path><path d="M7 8l5-5 5 5"></path>',
    close: '<line x1="6" y1="6" x2="18" y2="18"></line><line x1="18" y1="6" x2="6" y2="18"></line>'
  };

  function icon(name) {
    return '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || '') + '</svg>';
  }

  function applyIcons(scope) {
    for (const node of (scope || document).querySelectorAll('[data-icon]')) {
      const label = node.dataset.label;
      node.innerHTML = icon(node.dataset.icon) + (label ? '<span>' + label + '</span>' : '');
      if (label) node.setAttribute('aria-label', label);
    }
  }

  root.icons = { icon, applyIcons };
})();
