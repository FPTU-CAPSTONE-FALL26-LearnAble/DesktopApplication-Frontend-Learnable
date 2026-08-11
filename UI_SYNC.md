# UI_SYNC — repo này là BÊN NHẬN (consumer)

`src/renderer/shared/` được **copy nguyên trạng từ `learnable-web`** — không viết tay ở đây.
Mỗi file mang header `SYNCED FROM learnable-web — do not edit in this repo.`

## Muốn sửa một component trong cây sync?

1. Sửa ở `learnable-web/src/shared/...`
2. Chạy ở repo này:

```
npm run sync:ui -- ../Web-Frontend-LearnAble
```

3. Commit cả `src/renderer/shared/` lẫn `.ui-sync.json` trong MỘT commit.

## CI

`npm run sync:check` chạy trên mọi PR:

- **Bản copy bị sửa tay** → fail cứng. Bản vá thuộc về upstream (learnable-web).
- **Upstream đi trước** → cảnh báo trên PR, fail trên `main` (bật khi hai repo có remote git).

`.ui-sync.json` ghi commit nguồn + SHA-256 của cây — "hai bản copy của một
implementation" là điều chứng minh được bằng hash (RULE-17, §5 spec).

Sau mỗi lần sync, chạy lại `npm test` — bộ test a11y của cây sync chạy trong
host Electron để bắt regression riêng của desktop (§8.3).
