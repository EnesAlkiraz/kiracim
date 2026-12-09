(function () {
  var D = window.KIRACIM_DATA;
  var S = window.KIRACIM_SCREENS;

  var app = {
    theme: 'light',
    reduceMotion: false,
    privacyShield: false,
    viewState: 'normal',
    screen: 'panel',
    selectedPropertyId: 'p1',
    propQuery: '',
    propFilter: 'all',
    calFilter: 'all',
    calcType: 'pct',
    calcRate: 25,
    revealedPhones: {},
    sheetItemId: null,
    deleteDialogOpen: false,
    toastMsg: '',
    toastTimer: null,
    data: D.createInitialState(),
  };

  var SCREEN_TITLES = {
    panel: 'Panel',
    properties: 'Mülkler',
    'property-detail': 'Mülk Detayı',
    'contract-upload': 'Sözleşme Yükleme',
    'increase-rule': 'Artış Kuralı',
    calendar: 'Takvim',
    tenants: 'Kiracılar',
    onboarding: 'Hızlı Kurulum',
    settings: 'Ayarlar',
    notifications: 'Bildirim Merkezi',
  };

  var TAB_MAP = {
    panel: 'panel',
    properties: 'properties',
    'property-detail': 'properties',
    'contract-upload': 'properties',
    'increase-rule': 'calendar',
    calendar: 'calendar',
    tenants: 'tenants',
    settings: 'settings',
    notifications: 'panel',
    onboarding: 'panel',
  };

  function showToast(msg) {
    app.toastMsg = msg;
    render();
    clearTimeout(app.toastTimer);
    app.toastTimer = setTimeout(function () {
      app.toastMsg = '';
      render();
    }, 3000);
  }

  function renderOverlay() {
    if (app.privacyShield) {
      return (
        '<div class="app-switcher-shield" role="dialog" aria-label="Gizlilik koruması">' +
        '<div class="section-title">Kiracım</div>' +
        '<p class="secondary">Uygulama önizlemesinde mülk ve kira bilgileri güvenlik nedeniyle gizlenir.</p>' +
        '<button class="btn btn-primary" data-action="toggle-privacy-shield">Önizlemeyi Kapat</button>' +
        '</div>'
      );
    }
    if (app.sheetItemId) {
      var item = app.data.calendarItems.find(function (c) {
        return c.id === app.sheetItemId;
      });
      if (!item) return '';
      return (
        '<div class="overlay-backdrop" data-action="close-overlay">' +
        '<div class="sheet stack-3" role="dialog" aria-label="Ödeme durumu seç">' +
        '<strong>' +
        S.esc(item.title) +
        '</strong>' +
        '<div class="muted">' +
        S.esc(D.formatMoney(item.amountMinor, item.currency)) +
        ' · ' +
        S.esc(D.formatDateTr(item.date)) +
        '</div>' +
        '<button class="btn btn-primary btn-full" data-action="set-payment-status" data-status="paid">Ödendi Olarak İşaretle</button>' +
        '<button class="btn btn-secondary btn-full" data-action="set-payment-status" data-status="pending">Bekleniyor</button>' +
        '<button class="btn btn-danger btn-full" data-action="set-payment-status" data-status="overdue">Gecikti İşaretle</button>' +
        '<button class="btn btn-ghost btn-full" data-action="close-overlay">Kapat</button>' +
        '</div></div>'
      );
    }
    if (app.deleteDialogOpen) {
      return (
        '<div class="overlay-backdrop" data-action="close-overlay">' +
        '<div class="sheet stack-3" role="alertdialog" aria-label="Hesap silme onayı">' +
        '<strong>Hesabı Silmek İstediğinize Emin Misiniz?</strong>' +
        '<p class="secondary">Tüm mülk, kiracı ve sözleşme PDF kayıtları kalıcı olarak imha edilecektir.</p>' +
        '<button class="btn btn-danger btn-full" data-action="confirm-delete">Evet, Kalıcı Olarak Sil (Simülasyon)</button>' +
        '<button class="btn btn-secondary btn-full" data-action="close-overlay">Vazgeç</button>' +
        '</div></div>'
      );
    }
    return '';
  }

  function render() {
    document.documentElement.setAttribute('data-theme', app.theme);
    document.documentElement.setAttribute('data-reduce-motion', String(app.reduceMotion));

    document.getElementById('header-title').textContent = SCREEN_TITLES[app.screen] || 'Kiracım';
    var offlineBanner = document.getElementById('offline-banner');
    offlineBanner.hidden = app.viewState !== 'offline';

    var bodyEl = document.getElementById('app-content');
    if (['loading', 'empty', 'error', 'permission'].indexOf(app.viewState) !== -1) {
      bodyEl.innerHTML = S.renderStateScreen(app.viewState);
    } else if (app.screen === 'panel') {
      bodyEl.innerHTML = S.renderPanel(app);
    } else if (app.screen === 'properties') {
      bodyEl.innerHTML = S.renderProperties(app);
    } else if (app.screen === 'property-detail') {
      bodyEl.innerHTML = S.renderPropertyDetail(app);
    } else if (app.screen === 'contract-upload') {
      bodyEl.innerHTML = S.renderContractUpload(app);
    } else if (app.screen === 'increase-rule') {
      bodyEl.innerHTML = S.renderIncreaseRule(app);
    } else if (app.screen === 'calendar') {
      bodyEl.innerHTML = S.renderCalendar(app);
    } else if (app.screen === 'tenants') {
      bodyEl.innerHTML = S.renderTenants(app);
    } else if (app.screen === 'onboarding') {
      bodyEl.innerHTML = S.renderOnboarding();
    } else if (app.screen === 'settings') {
      bodyEl.innerHTML = S.renderSettings(app);
    } else if (app.screen === 'notifications') {
      bodyEl.innerHTML = S.renderNotifications(app);
    }

    var activeTab = TAB_MAP[app.screen] || 'panel';
    document.querySelectorAll('.nav-btn').forEach(function (btn) {
      if (btn.dataset.screen === activeTab) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });

    document.getElementById('overlay-root').innerHTML = renderOverlay();

    var toastEl = document.getElementById('toast-root');
    if (app.toastMsg) {
      toastEl.innerHTML =
        '<div class="toast" role="status" aria-live="polite">' + S.esc(app.toastMsg) + '</div>';
    } else {
      toastEl.innerHTML = '';
    }

    document.querySelectorAll('[data-ctrl-theme]').forEach(function (el) {
      el.classList.toggle('active', el.dataset.ctrlTheme === app.theme);
    });
    document.querySelectorAll('[data-ctrl-state]').forEach(function (el) {
      el.classList.toggle('active', el.dataset.ctrlState === app.viewState);
    });
    document.querySelectorAll('[data-ctrl-screen]').forEach(function (el) {
      el.classList.toggle('active', el.dataset.ctrlScreen === app.screen);
    });
  }

  document.addEventListener('click', function (e) {
    var target = e.target.closest(
      '[data-action], [data-ctrl-theme], [data-ctrl-state], [data-ctrl-screen]',
    );
    if (!target) return;

    if (target.dataset.ctrlTheme) {
      app.theme = target.dataset.ctrlTheme;
      render();
      return;
    }
    if (target.dataset.ctrlState) {
      app.viewState = target.dataset.ctrlState;
      render();
      return;
    }
    if (target.dataset.ctrlScreen) {
      app.viewState = 'normal';
      app.screen = target.dataset.ctrlScreen;
      render();
      return;
    }

    var action = target.dataset.action;
    if (action === 'go') {
      app.viewState = 'normal';
      app.screen = target.dataset.screen;
      if (target.dataset.filter && app.screen === 'calendar') app.calFilter = target.dataset.filter;
      if (target.dataset.filter && app.screen === 'properties')
        app.propFilter = target.dataset.filter;
      render();
    } else if (action === 'open-property') {
      app.selectedPropertyId = target.dataset.id;
      app.screen = 'property-detail';
      render();
    } else if (action === 'prop-filter') {
      app.propFilter = target.dataset.filter;
      render();
    } else if (action === 'cal-filter') {
      app.calFilter = target.dataset.filter;
      render();
    } else if (action === 'calc-type') {
      app.calcType = target.dataset.type;
      render();
    } else if (action === 'toggle-phone') {
      var id = target.dataset.id;
      app.revealedPhones[id] = !app.revealedPhones[id];
      render();
    } else if (action === 'open-payment-sheet') {
      app.sheetItemId = target.dataset.id;
      render();
    } else if (action === 'open-calendar-item') {
      var item = app.data.calendarItems.find(function (c) {
        return c.id === target.dataset.id;
      });
      if (item && item.kind === 'increase') app.screen = 'increase-rule';
      else if (item && item.kind === 'due') app.sheetItemId = item.id;
      else app.screen = 'calendar';
      render();
    } else if (action === 'set-payment-status') {
      var ci = app.data.calendarItems.find(function (c) {
        return c.id === app.sheetItemId;
      });
      if (ci) ci.status = target.dataset.status;
      app.sheetItemId = null;
      showToast('Ödeme durumu güncellendi.');
    } else if (action === 'close-overlay') {
      if (e.target === target || target.tagName === 'BUTTON') {
        app.sheetItemId = null;
        app.deleteDialogOpen = false;
        render();
      }
    } else if (action === 'save-contract') {
      app.screen = 'property-detail';
      showToast('Sözleşme ve alanlar onaylanarak kaydedildi.');
    } else if (action === 'confirm-increase') {
      var inc = app.data.calendarItems.find(function (c) {
        return c.kind === 'increase';
      });
      if (inc) inc.status = 'paid';
      app.screen = 'calendar';
      showToast('Yeni kira dönemi onaylandı.');
    } else if (action === 'complete-onboarding') {
      var nameInput = document.getElementById('ob-name');
      var distInput = document.getElementById('ob-dist');
      app.data.properties.unshift({
        id: 'p' + Date.now(),
        name: (nameInput && nameInput.value) || 'Yeni Mülk',
        address: (distInput && distInput.value) || 'İstanbul',
        district: (distInput && distInput.value) || 'İstanbul',
        type: 'Konut',
        yearBuilt: 2021,
        grossSqm: 120,
        netSqm: 98,
        notes: 'Yeni eklendi.',
        documents: [],
        units: [
          {
            id: 'u' + Date.now(),
            name: 'Daire 12',
            usage: 'residential',
            usageLabel: 'Konut',
            floor: '3. Kat',
            grossSqm: 120,
            netSqm: 98,
            status: 'vacant',
            rentMinor: 0,
            currency: 'TRY',
          },
        ],
      });
      app.screen = 'panel';
      showToast('İlk mülkünüz 60 saniyede eklendi.');
    } else if (action === 'load-demo' || action === 'reset-demo') {
      app.data = D.createInitialState();
      app.viewState = 'normal';
      app.screen = 'panel';
      showToast('Örnek portföy yüklendi.');
    } else if (action === 'set-view-state') {
      app.viewState = target.dataset.state || 'normal';
      render();
    } else if (action === 'toggle-reduce-motion') {
      app.reduceMotion = !app.reduceMotion;
      target.classList.toggle('active', app.reduceMotion);
      render();
    } else if (action === 'toggle-privacy-shield') {
      app.privacyShield = !app.privacyShield;
      render();
    } else if (action === 'open-delete-dialog') {
      app.deleteDialogOpen = true;
      render();
    } else if (action === 'confirm-delete') {
      app.deleteDialogOpen = false;
      app.viewState = 'empty';
      app.screen = 'panel';
      showToast('Hesap silme talebi simüle edildi.');
    } else if (action === 'toast') {
      showToast(target.dataset.msg || 'İşlem tamamlandı.');
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target.dataset.input === 'prop-query') {
      app.propQuery = e.target.value;
      var cursor = e.target.selectionStart;
      render();
      var nextInput = document.querySelector('[data-input="prop-query"]');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(cursor, cursor);
      }
    } else if (e.target.dataset.input === 'calc-rate') {
      app.calcRate = Math.max(0, Number(e.target.value) || 0);
      render();
      var r = document.querySelector('[data-input="calc-rate"]');
      if (r) r.focus();
    }
  });

  render();
})();
