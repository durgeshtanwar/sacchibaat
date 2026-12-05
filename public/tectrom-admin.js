(function () {
  if (window.__tectromAdminOverlayLoaded) return;
  window.__tectromAdminOverlayLoaded = true;
  window.__tectromWebpUploadPatched = true;

  var BRAND = 'Tectrom CMS';
  var MAX_WIDTH = 1600;
  var WEBP_QUALITY = 0.82;
  var deferredInstallPrompt = null;
  var detectedSiteName = '';
  var pendingNewPostCatIds = [];
  var cachedCategoryTerms = null;
  var loadingCategoryTerms = false;

  function syncNewPostCategories() {
    var isNewPost = /\/_emdash\/admin\/content\/posts\/new\/?$/.test(location.pathname);
    var existing = document.getElementById('tectrom-new-post-categories');
    if (!isNewPost) {
      if (existing) existing.remove();
      pendingNewPostCatIds = [];
      return;
    }
    if (existing) return;

    var anchor = document.querySelector('[data-settings-field="bylines"], [data-emdash-outside="bylines"]');
    var sidebarContainer = anchor ? anchor.closest('[class*="flex-col"]') || anchor.parentElement : null;
    if (!sidebarContainer) {
      var headings = document.querySelectorAll('main h3');
      for (var i = 0; i < headings.length; i++) {
        if ((headings[i].textContent || '').trim() === 'Bylines') {
          sidebarContainer = headings[i].parentElement?.parentElement;
          break;
        }
      }
    }
    if (!sidebarContainer) return;

    var box = document.createElement('div');
    box.id = 'tectrom-new-post-categories';
    box.className = 'tectrom-new-cats';
    box.innerHTML =
      '<h3 class="tectrom-new-cats__title">Categories</h3>' +
      '<div class="tectrom-new-cats__list">Loading categories...</div>';
    sidebarContainer.appendChild(box);

    function renderTerms(terms) {
      var listEl = box.querySelector('.tectrom-new-cats__list');
      if (!listEl) return;
      if (!terms || !terms.length) {
        listEl.textContent = 'No categories found.';
        return;
      }
      listEl.innerHTML = '';
      terms.forEach(function (term) {
        var label = document.createElement('label');
        label.className = 'tectrom-new-cats__item';
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = term.id;
        cb.checked = pendingNewPostCatIds.indexOf(term.id) !== -1;
        cb.addEventListener('change', function () {
          if (cb.checked) {
            if (pendingNewPostCatIds.indexOf(term.id) === -1) pendingNewPostCatIds.push(term.id);
          } else {
            pendingNewPostCatIds = pendingNewPostCatIds.filter(function (x) { return x !== term.id; });
          }
        });
        var span = document.createElement('span');
        span.textContent = term.label || term.slug;
        label.appendChild(cb);
        label.appendChild(span);
        listEl.appendChild(label);
      });
    }

    if (cachedCategoryTerms) {
      renderTerms(cachedCategoryTerms);
    } else if (!loadingCategoryTerms) {
      loadingCategoryTerms = true;
      fetch('/_emdash/api/taxonomies/category/terms?includeCounts=false&resolveFallback=true', {
        credentials: 'same-origin'
      })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          cachedCategoryTerms = (j && j.data && j.data.terms) || [];
          renderTerms(cachedCategoryTerms);
        })
        .catch(function () {
          var listEl = box.querySelector('.tectrom-new-cats__list');
          if (listEl) listEl.textContent = 'Could not load categories.';
        })
        .finally(function () {
          loadingCategoryTerms = false;
        });
    }
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(function () {});
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredInstallPrompt = e;
    syncQuickActions();
  });

  window.addEventListener('appinstalled', function () {
    deferredInstallPrompt = null;
    var installBtn = document.getElementById('tectrom-qa-install-btn');
    if (installBtn) installBtn.style.display = 'none';
  });

  function resolveSiteName() {
    if (detectedSiteName) return detectedSiteName;
    var asideBtn = document.querySelector('aside a[href="/_emdash/admin"], aside button');
    if (asideBtn) {
      var txt = (asideBtn.textContent || '').trim();
      if (txt && !/tectrom cms|dashboard|emdash/i.test(txt)) {
        detectedSiteName = txt;
        return detectedSiteName;
      }
    }
    return '';
  }

  function syncQuickActions() {
    var main = document.querySelector('main');
    if (!main) return;
    var bar = document.getElementById('tectrom-quick-actions-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'tectrom-quick-actions-bar';
      bar.className = 'tectrom-quick-actions';
      bar.innerHTML =
        '<span class="tectrom-quick-actions__title">Quick Actions</span>' +
        '<a href="/_emdash/admin/content/posts/new" class="tectrom-qa-btn tectrom-qa-btn--post">+ नई खबर</a>' +
        '<a href="/newsroom/ads" class="tectrom-qa-btn tectrom-qa-btn--ad">+ नया विज्ञापन</a>' +
        '<button type="button" id="tectrom-qa-install-btn" class="tectrom-qa-btn tectrom-qa-btn--install" style="display:none;">Install App</button>';
      main.insertBefore(bar, main.firstChild);

      var installBtn = document.getElementById('tectrom-qa-install-btn');
      if (installBtn) {
        installBtn.addEventListener('click', function () {
          if (!deferredInstallPrompt) return;
          deferredInstallPrompt.prompt();
          deferredInstallPrompt.userChoice.finally(function () {
            deferredInstallPrompt = null;
            installBtn.style.display = 'none';
          });
        });
      }
    }
    var btn = document.getElementById('tectrom-qa-install-btn');
    if (btn) {
      btn.style.display = deferredInstallPrompt ? 'inline-flex' : 'none';
    }
  }

  function detectDarkMode() {
    var html = document.documentElement;
    var body = document.body;
    if (
      html.getAttribute('data-mode') === 'light' ||
      html.getAttribute('data-theme') === 'light' ||
      (body && (body.getAttribute('data-mode') === 'light' || body.getAttribute('data-theme') === 'light'))
    ) {
      return false;
    }
    if (
      html.classList.contains('dark') ||
      (body && body.classList.contains('dark')) ||
      html.getAttribute('data-mode') === 'dark' ||
      html.getAttribute('data-theme') === 'dark' ||
      (body && (body.getAttribute('data-mode') === 'dark' || body.getAttribute('data-theme') === 'dark'))
    ) {
      return true;
    }
    try {
      var cs = getComputedStyle(html).colorScheme || '';
      if (cs.indexOf('dark') !== -1 && cs.indexOf('light') === -1) return true;
      if (cs.indexOf('light') !== -1 && cs.indexOf('dark') === -1) return false;
    } catch (e) {}
    try {
      for (var k in localStorage) {
        if (/theme|mode|color/i.test(k)) {
          var v = localStorage.getItem(k);
          if (v === 'dark') return true;
          if (v === 'light') return false;
        }
      }
    } catch (e) {}
    // Only probe unstyled inner content surfaces (never header/body/main/aside) to avoid feedback loops
    var probe = document.querySelector('main [data-kumo-component="Surface"], main [class*="card" i]');
    if (probe) {
      try {
        var bg = getComputedStyle(probe).backgroundColor;
        var m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
        var alpha = m && m[4] !== undefined ? Number(m[4]) : 1;
        if (m && alpha > 0.1 && (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3 < 70) {
          return true;
        }
      } catch (e) {}
    }
    return false;
  }

  function syncTheme() {
    var theme = detectDarkMode() ? 'dark' : 'light';
    if (document.documentElement.getAttribute('data-tectrom-theme') !== theme) {
      document.documentElement.setAttribute('data-tectrom-theme', theme);
    }
  }

  function rebrandDocument() {
    if (document.title !== BRAND) {
      document.title = BRAND;
    }

    var walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, null);
    var node;
    while ((node = walker.nextNode())) {
      var parent = node.parentElement;
      if (!parent) continue;
      var tag = parent.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'INPUT' || parent.isContentEditable) {
        continue;
      }
      if (/emdash/i.test(node.nodeValue || '')) {
        node.nodeValue = node.nodeValue.replace(/\bEmDash\b/gi, BRAND);
      }
    }

    var attrTargets = document.querySelectorAll('[alt*="EmDash" i], [title*="EmDash" i], [aria-label*="EmDash" i]');
    for (var i = 0; i < attrTargets.length; i++) {
      var el = attrTargets[i];
      ['alt', 'title', 'aria-label'].forEach(function (attr) {
        var val = el.getAttribute(attr);
        if (val && /emdash/i.test(val)) {
          el.setAttribute(attr, val.replace(/\bEmDash\b/gi, BRAND));
        }
      });
    }
  }

  function syncPostsCategoryFilter() {
    var isPostsList = /\/_emdash\/admin\/content\/posts\/?$/.test(location.pathname);
    var existing = document.getElementById('tectrom-posts-cat-filter');
    if (!isPostsList) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;

    var main = document.querySelector('main');
    if (!main) return;

    var wrap = document.createElement('div');
    wrap.id = 'tectrom-posts-cat-filter';
    wrap.className = 'tectrom-posts-cat-filter';
    wrap.innerHTML =
      '<label for="tectrom-cat-filter-select">Category:</label>' +
      '<select id="tectrom-cat-filter-select"><option value="">All Categories</option></select>';

    var heading = main.querySelector('h1, header');
    if (heading && heading.parentElement) {
      heading.parentElement.insertBefore(wrap, heading.nextSibling);
    } else {
      main.insertBefore(wrap, main.firstChild);
    }

    var sel = document.getElementById('tectrom-cat-filter-select');
    var currentCat = new URLSearchParams(location.search).get('category') || '';

    function fillOptions(terms) {
      if (!sel) return;
      sel.innerHTML = '<option value="">All Categories</option>';
      (terms || []).forEach(function (t) {
        var opt = document.createElement('option');
        opt.value = t.translationGroup || t.id;
        opt.textContent = t.label || t.slug;
        if (opt.value === currentCat) opt.selected = true;
        sel.appendChild(opt);
      });
    }

    if (cachedCategoryTerms) {
      fillOptions(cachedCategoryTerms);
    } else {
      fetch('/_emdash/api/taxonomies/category/terms?includeCounts=false&resolveFallback=true', {
        credentials: 'same-origin'
      })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          cachedCategoryTerms = (j && j.data && j.data.terms) || [];
          fillOptions(cachedCategoryTerms);
        })
        .catch(function () {});
    }

    if (sel) {
      sel.addEventListener('change', function () {
        var u = new URL(location.href);
        if (sel.value) u.searchParams.set('category', sel.value);
        else u.searchParams.delete('category');
        window.location.href = u.toString();
      });
    }
  }

  function syncSidebar() {
    syncTheme();
    rebrandDocument();
    syncQuickActions();
    syncNewPostCategories();
    syncPostsCategoryFilter();

    var isEditor = /\/_emdash\/admin\/content\/(posts|pages)\//.test(location.pathname);
    if (isEditor) {
      document.documentElement.setAttribute('data-tectrom-editor', 'true');
    } else {
      document.documentElement.removeAttribute('data-tectrom-editor');
    }

    var aside = document.querySelector('aside');
    var siteLabel = resolveSiteName();
    var badgeLabel = siteLabel ? siteLabel + ' • ' + BRAND : BRAND;
    if (aside) {
      var existingBadge = document.getElementById('tectrom-cms-brand-badge');
      if (!existingBadge) {
        var badge = document.createElement('div');
        badge.id = 'tectrom-cms-brand-badge';
        badge.className = 'tectrom-cms-badge';
        badge.innerHTML = '<span class="tectrom-cms-badge__dot"></span><span class="tectrom-cms-badge__text"></span>';
        badge.querySelector('.tectrom-cms-badge__text').textContent = badgeLabel;
        aside.insertBefore(badge, aside.firstChild);
      } else {
        var textEl = existingBadge.querySelector('.tectrom-cms-badge__text');
        if (textEl && textEl.textContent !== badgeLabel) {
          textEl.textContent = badgeLabel;
        }
      }
    }

    var nav = document.querySelector('aside nav, nav[aria-label], aside ul');
    if (!nav) return;

    var items = [
      { id: 'sb-newsroom-hub-link', href: '/newsroom', text: 'Newsroom Hub' },
      { id: 'sb-ad-inserter-link', href: '/newsroom/ads', text: 'Ad Inserter (Ads)' },
      { id: 'sb-social-links-link', href: '/newsroom/social', text: 'Social Links' }
    ];

    var sample = nav.querySelector('a[href*="/_emdash/admin/"]');
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (document.getElementById(item.id)) continue;
      var link = document.createElement('a');
      link.id = item.id;
      link.href = item.href;
      link.textContent = item.text;
      if (sample && sample.className) {
        link.className = sample.className;
      } else {
        link.style.cssText = 'display:block;padding:8px 12px;font-weight:600;color:#72aee6;';
      }
      var container = sample && sample.parentElement && sample.parentElement.tagName === 'LI' ? document.createElement('li') : null;
      if (container) {
        container.appendChild(link);
        sample.parentElement.parentElement.appendChild(container);
      } else {
        nav.appendChild(link);
      }
    }

    var cur = location.pathname.replace(/\/$/, '');
    nav.querySelectorAll('a[href]').forEach(function (a) {
      try {
        var p = new URL(a.href, location.origin).pathname.replace(/\/$/, '');
        if (p === cur) a.setAttribute('data-wp-active', 'true');
        else a.removeAttribute('data-wp-active');
      } catch (e) {}
    });
  }

  function isMediaUploadRequest(rawUrl, method) {
    if (String(method || 'GET').toUpperCase() !== 'POST') return false;
    try {
      var u = new URL(String(rawUrl || ''), location.origin);
      return u.pathname === '/_emdash/api/media';
    } catch (e) {
      return false;
    }
  }

  function shouldCompressImage(file) {
    if (!(file instanceof File) || file.size === 0) return false;
    var type = (file.type || '').toLowerCase();
    var name = (file.name || '').toLowerCase();
    if (type === 'image/svg+xml' || type === 'image/gif' || name.endsWith('.svg') || name.endsWith('.gif')) {
      return false;
    }
    return type.indexOf('image/') === 0 || /\.(jpe?g|png|webp|heic|heif|bmp|tiff?)$/.test(name);
  }

  function toWebpFilename(name) {
    var base = (name || 'upload').replace(/\.[^.]+$/, '');
    return (base || 'upload') + '.webp';
  }

  function loadHtmlImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        resolve({
          source: img,
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
          cleanup: function () { URL.revokeObjectURL(url); }
        });
      };
      img.onerror = function (err) {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  }

  function loadDrawable(file) {
    if (typeof createImageBitmap === 'function') {
      return createImageBitmap(file).then(function (bmp) {
        return {
          source: bmp,
          width: bmp.width,
          height: bmp.height,
          cleanup: function () { try { bmp.close(); } catch (e) {} }
        };
      }).catch(function () {
        return loadHtmlImage(file);
      });
    }
    return loadHtmlImage(file);
  }

  function compressImageFile(file) {
    return loadDrawable(file).then(function (drawable) {
      try {
        var origW = drawable.width;
        var origH = drawable.height;
        if (!origW || !origH) {
          drawable.cleanup();
          return { file: file };
        }
        var targetW = origW > MAX_WIDTH ? MAX_WIDTH : origW;
        var targetH = origW > MAX_WIDTH ? Math.round(origH * (MAX_WIDTH / origW)) : origH;
        var canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        var ctx = canvas.getContext('2d');
        if (!ctx) {
          drawable.cleanup();
          return { file: file };
        }
        ctx.drawImage(drawable.source, 0, 0, targetW, targetH);
        drawable.cleanup();
        return new Promise(function (resolve) {
          canvas.toBlob(function (blob) {
            if (!blob) {
              resolve({ file: file });
              return;
            }
            var keepOriginal = file.type === 'image/webp' && origW <= MAX_WIDTH && blob.size >= file.size;
            if (keepOriginal) {
              resolve({ file: file, width: origW, height: origH });
              return;
            }
            var webpFile = new File([blob], toWebpFilename(file.name), {
              type: 'image/webp',
              lastModified: file.lastModified || Date.now()
            });
            resolve({ file: webpFile, width: targetW, height: targetH });
          }, 'image/webp', WEBP_QUALITY);
        });
      } catch (e) {
        drawable.cleanup();
        return { file: file };
      }
    }).catch(function () {
      return { file: file };
    });
  }

  function rewriteMediaFormData(formData) {
    var entry = formData.get('file');
    if (!shouldCompressImage(entry)) return Promise.resolve(formData);
    return compressImageFile(entry).then(function (result) {
      var next = new FormData();
      formData.forEach(function (value, key) {
        if (key === 'file') return;
        if ((key === 'width' || key === 'height') && result.width && result.height) return;
        if (value instanceof File) next.append(key, value, value.name);
        else next.append(key, value);
      });
      next.append('file', result.file, result.file.name);
      if (result.width && result.height) {
        next.append('width', String(result.width));
        next.append('height', String(result.height));
      }
      return next;
    });
  }

  var origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
      var method = (init && init.method) || (input && typeof input !== 'string' && input.method) || 'GET';
      try {
        var reqPath = new URL(String(url || ''), location.origin).pathname;
        if (reqPath === '/_emdash/api/auth/logout' && String(method).toUpperCase() === 'POST') {
          var args = arguments;
          return origFetch('/api/auth/sign-out', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: '{}'
          }).catch(function () {}).then(function () {
            return origFetch.apply(window, args);
          }).then(function (res) {
            setTimeout(function () {
              window.location.replace('/sign-in?next=%2F_emdash%2Fadmin');
            }, 60);
            return res;
          });
        }
        if (reqPath === '/_emdash/api/content/posts' && String(method).toUpperCase() === 'GET') {
          var activeCat = new URLSearchParams(location.search).get('category');
          if (activeCat) {
            var reqUrl = new URL(String(url || ''), location.origin);
            reqUrl.searchParams.set('taxonomyId', activeCat);
            return origFetch.call(window, '/api/admin/posts-by-category?' + reqUrl.searchParams.toString(), {
              credentials: 'same-origin'
            });
          }
        }
        if (reqPath === '/_emdash/api/content/posts' && String(method).toUpperCase() === 'POST' && pendingNewPostCatIds.length > 0) {
          var catIdsToAssign = pendingNewPostCatIds.slice();
          return origFetch.apply(window, arguments).then(function (res) {
            if (!res.ok) return res;
            return res.clone().json().then(function (j) {
              var newId = j && j.data && ((j.data.entry && j.data.entry.id) || (j.data.item && j.data.item.id) || j.data.id);
              if (!newId) return res;
              return origFetch('/_emdash/api/content/posts/' + encodeURIComponent(newId) + '/terms/category', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-EmDash-Request': '1'
                },
                credentials: 'same-origin',
                body: JSON.stringify({ termIds: catIdsToAssign })
              }).then(function () {
                pendingNewPostCatIds = [];
                return res;
              }).catch(function () {
                return res;
              });
            }).catch(function () {
              return res;
            });
          });
        }
      } catch (e) {}
      if (init && init.body instanceof FormData && isMediaUploadRequest(url, method)) {
        return rewriteMediaFormData(init.body).then(function (nextBody) {
          var nextInit = Object.assign({}, init, { body: nextBody });
          return origFetch.call(window, input, nextInit);
        });
      }
      return origFetch.apply(window, arguments);
    };
  }

  var origXhrOpen = XMLHttpRequest.prototype.open;
  var origXhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__tectromMethod = method;
    this.__tectromUrl = url;
    return origXhrOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (body) {
    var xhr = this;
    if (body instanceof FormData && isMediaUploadRequest(xhr.__tectromUrl, xhr.__tectromMethod)) {
      rewriteMediaFormData(body).then(function (nextBody) {
        origXhrSend.call(xhr, nextBody);
      }).catch(function () {
        origXhrSend.call(xhr, body);
      });
      return;
    }
    return origXhrSend.apply(xhr, arguments);
  };

  var syntheticEvents = typeof WeakSet === 'function' ? new WeakSet() : null;

  function hasCompressibleFile(fileList) {
    if (!fileList || !fileList.length) return false;
    for (var i = 0; i < fileList.length; i++) {
      if (shouldCompressImage(fileList[i])) return true;
    }
    return false;
  }

  function compressFileList(fileList) {
    var tasks = [];
    for (var i = 0; i < fileList.length; i++) {
      (function (f) {
        if (shouldCompressImage(f)) {
          tasks.push(compressImageFile(f).then(function (res) { return res.file; }));
        } else {
          tasks.push(Promise.resolve(f));
        }
      })(fileList[i]);
    }
    return Promise.all(tasks).then(function (files) {
      var dt = new DataTransfer();
      for (var j = 0; j < files.length; j++) {
        dt.items.add(files[j]);
      }
      return dt;
    });
  }

  document.addEventListener('change', function (e) {
    if (syntheticEvents && syntheticEvents.has(e)) return;
    var input = e.target;
    if (!input || input.tagName !== 'INPUT' || input.type !== 'file') return;
    if (input.__tectromBypassChange) {
      input.__tectromBypassChange = false;
      return;
    }
    if (!hasCompressibleFile(input.files)) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    compressFileList(input.files).then(function (dt) {
      try {
        input.files = dt.files;
      } catch (err) {}
      input.__tectromBypassChange = true;
      var nextEvt = new Event('change', { bubbles: true });
      if (syntheticEvents) syntheticEvents.add(nextEvt);
      input.dispatchEvent(nextEvt);
    }).catch(function () {
      input.__tectromBypassChange = true;
      var nextEvt = new Event('change', { bubbles: true });
      if (syntheticEvents) syntheticEvents.add(nextEvt);
      input.dispatchEvent(nextEvt);
    });
  }, true);

  document.addEventListener('drop', function (e) {
    if (syntheticEvents && syntheticEvents.has(e)) return;
    var dtIn = e.dataTransfer;
    if (!dtIn || !hasCompressibleFile(dtIn.files)) return;
    var target = e.target;
    e.stopImmediatePropagation();
    e.preventDefault();
    compressFileList(dtIn.files).then(function (dtOut) {
      var nextEvt = new DragEvent('drop', {
        bubbles: true,
        cancelable: true,
        dataTransfer: dtOut
      });
      if (syntheticEvents) syntheticEvents.add(nextEvt);
      if (target && target.dispatchEvent) target.dispatchEvent(nextEvt);
    }).catch(function () {});
  }, true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncSidebar);
  } else {
    syncSidebar();
  }
  new MutationObserver(syncSidebar).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'data-mode', 'data-theme', 'style']
  });
  document.addEventListener('click', function () {
    setTimeout(syncTheme, 50);
  }, true);
})();
