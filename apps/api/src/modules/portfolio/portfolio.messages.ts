export const PORTFOLIO_MESSAGES = {
  notFound: 'Kayıt bulunamadı.',
  version: 'Kayıt başka bir işlemle güncellendi. Yenileyip tekrar deneyin.',
  archived: 'Arşivlenmiş kayıt güncellenemez.',
  overlap: 'Bu bölümde tarihleri çakışan aktif bir kiracılık var.',
  archiveBlocked: 'Aktif kiracılık varken arşivlenemez. Önce kiracılığı sonlandırın.',
  unitNumber: 'Bu mülkte aynı kapı numarası zaten kayıtlı.',
  area: 'Net alan brüt alandan büyük olamaz.',
  unitProperty: 'Bölüm bu mülke ait değil.',
  inactiveParty: 'Arşivlenmiş mülk, bölüm veya kiracı ile kiracılık açılamaz.',
  rollbackEdited:
    'İçe aktarılan kayıtlardan biri sonradan değiştirildiği için geri alma durduruldu.',
  alreadyRolledBack: 'Bu içe aktarma zaten geri alındı.',
  emptyUpdate: 'Güncellenecek bir alan yok.',
  badCursor: 'Sayfalama imleci geçersiz.',
  importFailed: 'İçe aktarma tamamlanamadı.',
} as const;
