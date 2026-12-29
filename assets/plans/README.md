# 方案介紹圖片維護說明（`assets/plans/`）

本資料夾用於存放網站中「諮詢方案介紹」輪播區塊所顯示的圖片，透過 `manifest.json` 搭配 GitHub Actions 自動維護清單。

## 支援格式與排序規則
- **支援副檔名**（不分大小寫）：`.jpg`、`.jpeg`、`.png`、`.webp`、`.gif`
- **自然排序規則**：檔名依自然數字順序排列（例如 `1.jpg`、`2.jpeg`、`3.jpeg` ... `10.png`，不會變成 `1, 10, 2`）。

## 日常維護操作
1. **新增或替換圖片**
   - 直接將圖片上傳或提交至 `main` 分支的 `assets/plans/` 資料夾（建議依序命名如 `1.jpg`、`2.jpeg`、`3.jpeg`）。
   - 若直接替換檔名相同的圖片，前端會依清單顯示新圖；若新增或刪除圖片，GitHub Actions（`.github/workflows/update-plans-manifest.yml`）會於 push 後自動重新產生並 commit `manifest.json`（commit 訊息含 `[skip ci]` 避免重複觸發）。
2. **清空全部圖片**
   - 將資料夾內的圖片全數刪除（保留 `README.md` 與 `manifest.json`），Actions 會將 `manifest.json` 更新為 `[]`。
   - 當清單為空或圖片全部載入失敗時，**前端會自動隱藏整個「方案介紹圖片」區塊**，不留空白也不破版。
3. **只有 1 張圖片**
   - 置中單張呈現，自動隱藏左右切換箭頭、分頁圓點與頁碼指示。
4. **手動觸發更新**
   - 若需手動重新產生清單，可至 GitHub 儲存庫的 **Actions → Update Plans Manifest → Run workflow** 執行，或於本地執行：
     ```bash
     python3 scripts/generate_plans_manifest.py
     ```
