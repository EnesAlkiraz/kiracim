# Ana Dal (`main`) Koruma Kuralları

Bu belge, `ADR-004` ve Faz 03 gereksinimleri kapsamında `main` dalı için GitHub Repository Settings → **Branches / Rulesets** altında uygulanması gereken zorunlu koruma ayarlarını tanımlar:

1. **Doğrudan push yasağı:** `main` dalına doğrudan push kapatılır; tüm değişiklikler PR (`feat/...`, `fix/...`, `chore/...`) üzerinden alınır.
2. **Zorunlu durum kontrolleri (Required status checks):** PR birleştirilmeden önce `.github/workflows/ci.yml` içindeki `Lint, Typecheck, Test, Build, Audit & Secret Scan` işi yeşil geçmelidir.
3. **Güncel dal şartı:** Birleştirme öncesi dalın `main` ile güncel olması zorunludur (`Require branches to be up to date before merging`).
4. **En az 1 onay (PR Review):** En az 1 kod inceleme onayı ve son commit sonrası eski onayların düşürülmesi (`Dismiss stale pull request approvals`).
5. **Force push ve dal silme yasağı:** `Allow force pushes` ve `Allow deletions` kapalı tutulur.
6. **Doğrusal geçmiş (önerilen):** Squash veya rebase merge ile temiz Conventional Commits geçmişi korunur.
