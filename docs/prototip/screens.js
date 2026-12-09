window.KIRACIM_SCREENS = (function () {
  var D = window.KIRACIM_DATA;

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function badge(kind, symbol, text) {
    return '<span class="badge badge-' + kind + '">' + symbol + ' ' + esc(text) + '</span>';
  }

  function renderStateScreen(viewState) {
    if (viewState === 'loading') {
      return (
        '<div class="stack-3" aria-busy="true" aria-label="Yükleniyor">' +
        '<div class="metrics-grid">' +
        '<div class="skeleton"></div><div class="skeleton"></div>' +
        '<div class="skeleton"></div><div class="skeleton"></div>' +
        '</div>' +
        '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>' +
        '</div>'
      );
    }
    if (viewState === 'empty') {
      return (
        '<div class="card stack-3" style="text-align:center;">' +
        '<div class="section-title">Henüz mülk eklemediniz</div>' +
        '<p class="secondary">İlk mülkünüzü ve bağımsız bölümünüzü 60 saniyede ekleyebilir veya örnek portföyle gezinebilirsiniz.</p>' +
        '<button class="btn btn-primary btn-full" data-action="go" data-screen="onboarding">İlk Mülkümü Ekle</button>' +
        '<button class="btn btn-secondary btn-full" data-action="load-demo">Örnek Portföy ile İncele</button>' +
        '</div>'
      );
    }
    if (viewState === 'error') {
      return (
        '<div class="card stack-3" role="alert">' +
        badge('danger', '!', 'Bağlantı Sorunu') +
        '<div class="section-title">Bilgiler şu anda yüklenemedi</div>' +
        '<p class="secondary">Geçici bir sorun oluştu. Bağlantınızı kontrol edip yeniden deneyebilirsiniz.</p>' +
        '<button class="btn btn-primary btn-full" data-action="set-view-state" data-state="normal">Tekrar Dene</button>' +
        '</div>'
      );
    }
    if (viewState === 'permission') {
      return (
        '<div class="card stack-3">' +
        badge('warning', '!', 'İzin Gerekli') +
        '<div class="section-title">Bildirim izni kapalı</div>' +
        '<p class="secondary">Kira vadesi ve artış hatırlatmalarını zamanında alabilmek için bildirim izni verebilir veya uygulama içi Bildirim Merkezini kullanabilirsiniz.</p>' +
        '<button class="btn btn-primary btn-full" data-action="toast" data-msg="Sistem ayarları açılıyor (simülasyon).">Ayarları Aç</button>' +
        '<button class="btn btn-secondary btn-full" data-action="go" data-screen="notifications">Bildirim Merkezinden Takip Et</button>' +
        '</div>'
      );
    }
    return '';
  }

  function renderPanel(app) {
    var props = app.data.properties;
    var units = props.reduce(function (acc, p) {
      return acc.concat(p.units);
    }, []);
    var occupiedCount = units.filter(function (u) {
      return u.status === 'occupied';
    }).length;
    var vacantCount = units.length - occupiedCount;
    var overdueCount = app.data.calendarItems.filter(function (c) {
      return c.status === 'overdue';
    }).length;
    var increaseCount = app.data.calendarItems.filter(function (c) {
      return c.kind === 'increase';
    }).length;
    var expiryCount = app.data.calendarItems.filter(function (c) {
      return c.kind === 'expiry';
    }).length;

    return (
      '<div class="metrics-grid">' +
      '<button class="metric-card" data-action="go" data-screen="properties"><span class="muted">Toplam Mülk</span><div class="metric-value tabular">' +
      props.length +
      '</div></button>' +
      '<button class="metric-card" data-action="go" data-screen="tenants"><span class="muted">Aktif Kiracı</span><div class="metric-value tabular">' +
      occupiedCount +
      '</div></button>' +
      '<button class="metric-card" data-action="go" data-screen="increase-rule"><span class="muted">Yaklaşan Artış</span><div class="metric-value tabular">' +
      increaseCount +
      '</div></button>' +
      '<button class="metric-card" data-action="go" data-screen="calendar" data-filter="expiry"><span class="muted">Sözleşme Bitişi</span><div class="metric-value tabular">' +
      expiryCount +
      '</div></button>' +
      '<button class="metric-card" data-action="go" data-screen="calendar" data-filter="overdue"><span class="muted">Geciken Ödeme</span><div class="metric-value tabular">' +
      overdueCount +
      '</div></button>' +
      '<button class="metric-card" data-action="go" data-screen="properties" data-filter="vacant"><span class="muted">Boş Bölümler</span><div class="metric-value tabular">' +
      vacantCount +
      '</div></button>' +
      '</div>' +
      '<div class="row-between">' +
      '<button class="btn btn-primary btn-sm" style="flex:1" data-action="go" data-screen="onboarding">+ Hızlı Mülk Ekle</button>' +
      '<button class="btn btn-secondary btn-sm" style="flex:1" data-action="go" data-screen="contract-upload">Sözleşme Yükle</button>' +
      '</div>' +
      '<h3 class="section-title">Dikkat Gerektirenler</h3>' +
      app.data.calendarItems
        .slice(0, 4)
        .map(function (item) {
          var b =
            item.status === 'overdue'
              ? badge('danger', '!', 'Gecikti')
              : item.status === 'forecast'
                ? badge('warning', '~', 'Tahmin')
                : item.status === 'paid'
                  ? badge('success', '✓', 'Ödendi')
                  : badge('info', '•', 'Yaklaşıyor');
          return (
            '<button class="list-item card-interactive" data-action="open-calendar-item" data-id="' +
            esc(item.id) +
            '">' +
            '<div><strong>' +
            esc(item.title) +
            '</strong><div class="muted">' +
            esc(D.formatDateTr(item.date)) +
            ' · ' +
            esc(D.formatMoney(item.amountMinor, item.currency)) +
            '</div></div>' +
            b +
            '</button>'
          );
        })
        .join('')
    );
  }

  function renderProperties(app) {
    var q = D.normalizeTr(app.propQuery || '');
    var filter = app.propFilter || 'all';
    var filtered = app.data.properties.filter(function (p) {
      var hay = D.normalizeTr(p.name + ' ' + p.address + ' ' + p.district);
      if (q && hay.indexOf(q) === -1) return false;
      if (filter === 'vacant')
        return p.units.some(function (u) {
          return u.status === 'vacant';
        });
      if (filter === 'commercial')
        return p.units.some(function (u) {
          return u.usage === 'commercial';
        });
      if (filter === 'residential')
        return p.units.some(function (u) {
          return u.usage === 'residential';
        });
      return true;
    });

    var chips = [
      ['all', 'Tümü'],
      ['residential', 'Konut'],
      ['commercial', 'Ticari'],
      ['vacant', 'Boş Bölümlü'],
    ]
      .map(function (c) {
        var active = filter === c[0] ? ' active' : '';
        return (
          '<button class="chip' +
          active +
          '" data-action="prop-filter" data-filter="' +
          c[0] +
          '">' +
          (active ? '✓ ' : '') +
          c[1] +
          '</button>'
        );
      })
      .join('');

    return (
      '<input class="input" type="search" aria-label="Mülk ara" placeholder="Mülk veya ilçe ara (ör. Kadıköy, Şişli, Iğdır)" value="' +
      esc(app.propQuery || '') +
      '" data-input="prop-query" />' +
      '<div class="chips">' +
      chips +
      '</div>' +
      '<button class="btn btn-primary btn-full" data-action="go" data-screen="onboarding">+ Yeni Mülk Ekle (60 sn)</button>' +
      (filtered.length === 0
        ? '<div class="card"><div class="secondary">Aramanızla eşleşen mülk bulunamadı.</div></div>'
        : filtered
            .map(function (p) {
              var occ = p.units.filter(function (u) {
                return u.status === 'occupied';
              }).length;
              var vac = p.units.length - occ;
              return (
                '<button class="card card-interactive stack-2" data-action="open-property" data-id="' +
                esc(p.id) +
                '">' +
                '<div class="row-between"><strong>' +
                esc(p.name) +
                '</strong>' +
                (vac > 0 ? badge('info', '•', vac + ' Boş') : badge('success', '✓', 'Tam Dolu')) +
                '</div>' +
                '<div class="secondary">' +
                esc(p.district) +
                ' · ' +
                esc(p.type) +
                '</div>' +
                '<div class="muted">' +
                occ +
                '/' +
                p.units.length +
                ' bölüm aktif kiracılı · ' +
                p.grossSqm +
                ' m² brüt</div>' +
                '</button>'
              );
            })
            .join(''))
    );
  }

  function renderPropertyDetail(app) {
    var prop =
      app.data.properties.find(function (p) {
        return p.id === app.selectedPropertyId;
      }) || app.data.properties[0];
    if (!prop) return renderStateScreen('empty');
    var age = 2026 - prop.yearBuilt;
    return (
      '<button class="btn btn-ghost btn-sm" style="align-self:flex-start" data-action="go" data-screen="properties">← Mülk Listesi</button>' +
      '<div class="card stack-2">' +
      '<div class="row-between"><strong>' +
      esc(prop.name) +
      '</strong>' +
      badge('info', '•', prop.type) +
      '</div>' +
      '<div class="secondary">' +
      esc(prop.address) +
      '</div>' +
      '<div class="muted">Yapım: ' +
      prop.yearBuilt +
      ' (' +
      age +
      ' yaş) · Brüt/Net: ' +
      prop.grossSqm +
      '/' +
      prop.netSqm +
      ' m²</div>' +
      '<div class="notice-box">' +
      esc(prop.notes) +
      '</div>' +
      '</div>' +
      '<div class="row-between"><h3 class="section-title">Bağımsız Bölümler</h3>' +
      '<button class="btn btn-secondary btn-sm" data-action="go" data-screen="contract-upload">+ Sözleşme Yükle</button></div>' +
      prop.units
        .map(function (u) {
          var b =
            u.status === 'occupied' ? badge('success', '✓', 'Dolu') : badge('info', '•', 'Boş');
          return (
            '<div class="card stack-2">' +
            '<div class="row-between"><strong>' +
            esc(u.name) +
            ' (' +
            esc(u.usageLabel) +
            ')</strong>' +
            b +
            '</div>' +
            '<div class="muted">' +
            esc(u.floor) +
            ' · ' +
            u.grossSqm +
            '/' +
            u.netSqm +
            ' m²' +
            (u.rentMinor > 0
              ? " · <span class='tabular'>" +
                esc(D.formatMoney(u.rentMinor, u.currency)) +
                '</span>'
              : '') +
            '</div>' +
            '<div class="row-between">' +
            '<button class="btn btn-secondary btn-sm" data-action="go" data-screen="contract-upload" data-unit="' +
            esc(u.id) +
            '">' +
            (u.contractFile ? 'Sözleşme / PDF' : 'Kiracılık Başlat') +
            '</button>' +
            (u.increaseRule
              ? '<button class="btn btn-ghost btn-sm" data-action="go" data-screen="increase-rule" data-unit="' +
                esc(u.id) +
                '">Artış Kuralı</button>'
              : '') +
            '</div></div>'
          );
        })
        .join('') +
      '<h3 class="section-title">Mülk Belgeleri</h3>' +
      prop.documents
        .map(function (docName) {
          return (
            '<div class="list-item"><span>' +
            esc(docName) +
            '</span><button class="btn btn-ghost btn-sm" data-action="toast" data-msg="Kısa ömürlü güvenli PDF önizleme açıldı.">Önizle</button></div>'
          );
        })
        .join('')
    );
  }

  function renderContractUpload(app) {
    return (
      '<button class="btn btn-ghost btn-sm" style="align-self:flex-start" data-action="go" data-screen="property-detail">← Mülk Detayı</button>' +
      '<div class="card stack-3">' +
      '<div class="row-between"><strong>Sözleşme PDF Yükleme</strong>' +
      badge('warning', '?', 'Doğrulanmadı') +
      '</div>' +
      '<p class="muted">Orijinal PDF değişmez belge olarak özel depolamaya yüklenir; SHA-256 özeti saklanır. TCKN/IBAN istenmez.</p>' +
      '<button class="btn btn-secondary btn-full" data-action="toast" data-msg="PDF seçildi: Yeni_Sozlesme_2026.pdf (SHA-256 doğrulandı).">PDF Dosyası Seç veya Tara</button>' +
      '<div class="field"><label class="field-label" for="cu-tenant">Kiracı Adı / Ünvanı</label><input id="cu-tenant" class="input" value="Deniz Kaya" /></div>' +
      '<div class="field"><label class="field-label" for="cu-amount">Kira Tutarı (tr-TR)</label><input id="cu-amount" class="input tabular" value="32.500,00 ₺" /></div>' +
      '<div class="row-between">' +
      '<div class="field" style="flex:1"><label class="field-label" for="cu-start">Başlangıç</label><input id="cu-start" class="input tabular" value="01.01.2027" /></div>' +
      '<div class="field" style="flex:1"><label class="field-label" for="cu-day">Ödeme Günü</label><input id="cu-day" class="input tabular" value="5" /></div>' +
      '</div>' +
      '<div class="notice-box">Önerilen veya girilen alanlar sahip onayı olmadan resmi kira dönemine dönüşmez.</div>' +
      '<button class="btn btn-primary btn-full" data-action="save-contract">Alanları Onayla ve Kaydet</button>' +
      '</div>'
    );
  }

  function renderIncreaseRule(app) {
    var rate = app.calcRate || 25;
    var baseMinor = 2800000;
    var newMinor =
      app.calcType === 'fixed' ? baseMinor + 500000 : Math.round(baseMinor * (1 + rate / 100));

    return (
      '<button class="btn btn-ghost btn-sm" style="align-self:flex-start" data-action="go" data-screen="panel">← Panele Dön</button>' +
      '<div class="card stack-3">' +
      '<div class="row-between"><strong>Artış Kuralı ve Tahmin</strong>' +
      badge('warning', '~', 'Tahmin') +
      '</div>' +
      '<div class="secondary">Daire 4 · Mevcut Kira: <strong class="tabular">' +
      esc(D.formatMoney(baseMinor, 'TRY')) +
      '</strong></div>' +
      '<div class="chips">' +
      '<button class="chip' +
      (app.calcType !== 'fixed' ? ' active' : '') +
      '" data-action="calc-type" data-type="pct">Yüzde (%)</button>' +
      '<button class="chip' +
      (app.calcType === 'fixed' ? ' active' : '') +
      '" data-action="calc-type" data-type="fixed">Sabit (+5.000 ₺)</button>' +
      '</div>' +
      (app.calcType === 'fixed'
        ? '<div class="muted">Kural: 6 ayda bir +5.000,00 ₺ · Kaynak: Sözleşme Maddesi</div>'
        : '<div class="field"><label class="field-label" for="inc-rate">Kullanıcı / Sözleşme Oranı (%)</label><input id="inc-rate" class="input tabular" type="number" value="' +
          esc(rate) +
          '" data-input="calc-rate" /></div>') +
      '<div class="card" style="background:var(--color-bg-subtle)">' +
      '<div class="row-between"><span class="secondary">Tahmini Yeni Kira</span>' +
      badge('warning', '~', 'Tahmin') +
      '</div>' +
      '<div class="metric-value tabular">' +
      esc(D.formatMoney(newMinor, 'TRY')) +
      '</div>' +
      '<div class="muted">Geçerlilik: 20.12.2026 · Kaynak: Sözleşme Madde 6.2</div>' +
      '</div>' +
      '<div class="notice-box">Bu hesaplama hukuki danışmanlık değildir. Konut ve ticari kiralarda yasal düzenlemeler farklılık gösterebilir; onaylamadan önce mevzuata uygunluğu doğrulayın.</div>' +
      '<button class="btn btn-primary btn-full" data-action="confirm-increase">Tahmini Onayla ve Yeni Dönem Oluştur</button>' +
      '</div>'
    );
  }

  function renderCalendar(app) {
    var f = app.calFilter || 'all';
    var items = app.data.calendarItems.filter(function (c) {
      if (f === 'all') return true;
      if (f === 'overdue') return c.status === 'overdue';
      return c.kind === f;
    });
    var chips = [
      ['all', 'Tümü'],
      ['due', 'Vade'],
      ['overdue', 'Geciken'],
      ['increase', 'Artış'],
      ['expiry', 'Bitiş'],
    ]
      .map(function (c) {
        var active = f === c[0] ? ' active' : '';
        return (
          '<button class="chip' +
          active +
          '" data-action="cal-filter" data-filter="' +
          c[0] +
          '">' +
          (active ? '✓ ' : '') +
          c[1] +
          '</button>'
        );
      })
      .join('');

    return (
      '<div class="chips">' +
      chips +
      '</div>' +
      '<div class="notice-box">Para birimleri kur çevrimi yapılmadan ayrı gösterilir: <strong>TRY</strong> (95.000,00 ₺) · <strong>EUR</strong> (1.400,00 €)</div>' +
      items
        .map(function (item) {
          var b =
            item.status === 'paid'
              ? badge('success', '✓', 'Ödendi')
              : item.status === 'overdue'
                ? badge('danger', '!', 'Gecikti')
                : item.status === 'forecast'
                  ? badge('warning', '~', 'Tahmin')
                  : badge('info', '•', 'Bekleniyor');
          return (
            '<div class="card stack-2">' +
            '<div class="row-between"><strong>' +
            esc(item.title) +
            '</strong>' +
            b +
            '</div>' +
            '<div class="muted">' +
            esc(item.subtitle) +
            '</div>' +
            '<div class="row-between">' +
            '<span class="tabular"><strong>' +
            esc(D.formatMoney(item.amountMinor, item.currency)) +
            '</strong> · ' +
            esc(D.formatDateTr(item.date)) +
            '</span>' +
            (item.kind === 'due'
              ? '<button class="btn btn-secondary btn-sm" data-action="open-payment-sheet" data-id="' +
                esc(item.id) +
                '">Durum İşle</button>'
              : '<button class="btn btn-ghost btn-sm" data-action="go" data-screen="' +
                (item.kind === 'increase' ? 'increase-rule' : 'property-detail') +
                '">İncele</button>') +
            '</div></div>'
          );
        })
        .join('')
    );
  }

  function renderTenants(app) {
    return app.data.tenants
      .map(function (t) {
        var shown = app.revealedPhones[t.id] ? t.phone : D.maskPhone(t.phone);
        return (
          '<div class="card stack-2">' +
          '<div class="row-between"><strong>' +
          esc(t.name) +
          '</strong><button class="btn btn-ghost btn-sm" data-action="toggle-phone" data-id="' +
          esc(t.id) +
          '">' +
          (app.revealedPhones[t.id] ? 'Gizle' : 'Göster') +
          '</button></div>' +
          '<div class="secondary tabular">' +
          esc(shown) +
          '</div>' +
          '<div class="muted">Kefil: ' +
          esc(t.guarantor) +
          ' · ' +
          esc(t.note) +
          '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  function renderOnboarding() {
    return (
      '<div class="card stack-3">' +
      badge('info', '•', '60 sn Kurulum') +
      '<div class="section-title">İlk Mülkünüzü Ekleyin</div>' +
      '<div class="field"><label class="field-label" for="ob-name">Mülk Adı</label><input id="ob-name" class="input" value="Ataşehir Gardenya Sitesi" /></div>' +
      '<div class="field"><label class="field-label" for="ob-dist">İlçe / İl</label><input id="ob-dist" class="input" value="Ataşehir, İstanbul" /></div>' +
      '<div class="field"><label class="field-label" for="ob-unit">İlk Bağımsız Bölüm</label><input id="ob-unit" class="input" value="Daire 12 (Konut)" /></div>' +
      '<button class="btn btn-primary btn-full" data-action="complete-onboarding">Kaydet ve Panele Geç</button>' +
      '<button class="btn btn-ghost btn-full" data-action="go" data-screen="panel">Vazgeç</button>' +
      '</div>'
    );
  }

  function renderSettings(app) {
    return (
      '<div class="card stack-2">' +
      '<strong>Güvenlik ve Gizlilik</strong>' +
      '<div class="list-item"><span>Uygulama Kilidi (Biyometri / PIN)</span>' +
      badge('success', '✓', 'Açık') +
      '</div>' +
      '<div class="list-item"><span>Önizlemede Ekranı Gizle</span><button class="btn btn-secondary btn-sm" data-action="toggle-privacy-shield">' +
      (app.privacyShield ? 'Kapat' : 'Önizle') +
      '</button></div>' +
      '<div class="list-item"><span>Sessiz Saatler (22:00 – 08:30)</span>' +
      badge('info', '•', 'Etkin') +
      '</div>' +
      '</div>' +
      '<div class="card stack-2">' +
      '<strong>KVKK ve Veri Yönetimi</strong>' +
      '<button class="btn btn-secondary btn-full" data-action="toast" data-msg="Verileriniz güvenli CSV/JSON paketi olarak hazırlanıyor.">Verilerimi Dışa Aktar</button>' +
      '<button class="btn btn-danger btn-full" data-action="open-delete-dialog">Hesabımı Kalıcı Olarak Sil</button>' +
      '</div>'
    );
  }

  function renderNotifications(app) {
    return app.data.notifications
      .map(function (n) {
        return (
          '<button class="card card-interactive stack-2" data-action="go" data-screen="' +
          esc(n.targetScreen) +
          '">' +
          '<div class="row-between"><strong>' +
          esc(n.title) +
          '</strong>' +
          (n.read ? badge('info', '•', 'Okundu') : badge('warning', '!', 'Yeni')) +
          '</div>' +
          '<div class="secondary">' +
          esc(n.body) +
          '</div>' +
          '<div class="muted">' +
          esc(n.time) +
          '</div>' +
          '</button>'
        );
      })
      .join('');
  }

  return {
    esc: esc,
    renderStateScreen: renderStateScreen,
    renderPanel: renderPanel,
    renderProperties: renderProperties,
    renderPropertyDetail: renderPropertyDetail,
    renderContractUpload: renderContractUpload,
    renderIncreaseRule: renderIncreaseRule,
    renderCalendar: renderCalendar,
    renderTenants: renderTenants,
    renderOnboarding: renderOnboarding,
    renderSettings: renderSettings,
    renderNotifications: renderNotifications,
  };
})();
