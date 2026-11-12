# CLAUDE.md — taiwan-trail-map（台灣自然步道地圖）

`taiwan-camping-map`（台灣露營地圖）的姊妹專案（2026-11-12 建立，使用者：「同樣製作台灣的自然步道」）。3D 台灣（地形沿用賞鳥地圖），12 個月份軸：每條步道依「海拔＋各地月均溫＋季風／梅雨／颱風／午後雷陣雨／高山降雪＋當季亮點加分」算健行指數 1～5，估算白天（步道中段）與山頂清晨氣溫、建議裝備；難度篩選（輕鬆／適中／健腳／挑戰，**本工具自訂，不是官方分級**）。畫面是**水彩野外筆記本風**（點格紙、手寫字 LXGW WenKai TC、筆記本紅邊線＋線圈孔、紙吊牌標籤；不是木牌、花布或和紙）：陸地 shader 是水彩暈邊＋紙紋，可疊「體感圖層」（白天氣溫）；每條步道是一座小山丘：紅白石板示意步道、登山客沿路走、依型態放景物（噴氣孔、古道石碑、草原、巨木、高山岩頂、珊瑚礁石、瀑布、高山湖），當月亮點時出現季節景物（🍁楓紅、🌸櫻花、🌾芒花、🌺杜鵑、🍵抹茶草坡、❄雪頂、🦅盤旋猛禽、🦋紫斑蝶、☁雲海環、✨螢火蟲、🍑水蜜桃、🍂秋葉）。**不放步道照片**。無框架、無建置。

## 資料（重要）
- `data.js`（`window.TM`）：`REGIONS / STATIONS / WXTYPES / WX / TYPES / LEVELS / SHAPES / SPOTS / ETIQUETTE / GLOSSARY / PEAKS / ISLANDS`。
- **步道 15 條**，2026-11 網搜查證（台灣山林悠遊網、管理處、縣府、健行筆記）：七星山主峰（小油坑 1.6 km）、草嶺古道（8.5 km 穿越；2026 芒花季因颱風延到 11/14–12/13）、聖母登山步道（官方 1.6 km／400–950 m；**有 status：2026 聯外道路修繕暫停，原訂 11/10 恢復**）、拉拉山神木群（3.7 km 環）、見晴懷古（0.9 km，**status：局部開放到 750 m**）、合歡山石門山（784 m、3,237 m）、小雪山天池（400 m 環）、奧萬大（吊橋區環線 4.7 km；楓香純林區曾因颱風封閉）、溪頭大學池（4.3 km 環）、祝山觀日（2.6 km）、社頂（4.1 km）、雙流瀑布（約 3.2 km）、鯉魚山步道群（總長約 10 km）、嘉明湖（13 km、山屋抽籤）、金門太武山（約 2 km）。**知本榕蔭步道因風災暫停開放，不收**。各來源長度常不一致，卡片與警語都寫「約」與「以公告為準」。
- `p.elev` 由 `lo/hi` 中點自動算；`TM.climate(p,m)` 是唯一入口 → `{th, ttop, wx, score, why, hl}`。規則：`TM.dayScore(th)`（12–25°C 最佳）；ne 北部 −2、花東 −1、中點海拔 ≥2,500 m 不扣 ne；wd −2、my −1、ty −1、tn −0.5（hi≥1500 −1）、hi≥3000 的 12–2 月 sn −1；有季節亮點（hl 非「全年」）+0.5。shader 的體感圖層用同一套氣溫公式（`uSt` uniform＋門檻顏色），改公式兩邊要一起改。
- 改資料後重產手冊：`node tools/build_manual.js . tools/manual_tpl.html`（**manual.html 是產出檔**，含 15×12 指數總表與資料來源連結）。

## 程式
- **`scene.js` 是產出檔**：改 `tools/scene_tpl.js`，再跑 `python tools/build_scene.py ../taiwan-flower-map/scene.js`（組入賞花地圖的幾何地形、標籤、排列、雲、鏡頭、點選段落；`TF` 是指向 `TM` 的別名）。
- 季節景物依 `hl[1]` 的 emoji 決定（`seasonal()`），新增亮點若用新 emoji 要在那裡補對應景物，否則只會顯示文字。
- 山丘放在周圍地形最高點附近，低的一側用同色圓柱裙邊補；近拍距離 3。
- `app.js`：測試 hook `window.__trail`（`state/setMonth/selectSpot/selectRegion/setLevel/setLayer/TM/scene`）；`scene.stats()` 有 `seasonal`（目前顯示中的季節景物組數）。

## 配套
- ✅ 跑馬燈（`taiwanTrailMarquee`）、manual（算法、總表、資料來源、完整創作者）、使用警語（底部＋首訪自動跳，`taiwanTrailSeenWarning`）、⚙常用設定收合式（`taiwanTrailSettings`；展開 `taiwanTrailSetOpen`）、偏好 `taiwanTrailPrefs`、PWA（改 js 記得 `CACHE_NAME` +1）、訪客計數器 `page_id=m255525.taiwantrailmap`、RWD（375px 無橫向捲動；手機收合時只留選單＋難度＋標題）。
- ❌ 序號授權
- GitHub Pages（**2026-11-12 已上線**）：`master`＋`.github/workflows/deploy-pages.yml`，https://m255525.github.io/taiwan-trail-map/ （repo 由使用者自己 `gh repo create`，Pages 由 Claude 用 `gh api` 開啟；push 觸發的部署即會成功）。

## Port／測試
- port **8871**（`.claude/launch.json` 的 `taiwan-trail-map`）。
- 驗證：`__trail.setMonth(1); selectSpot('shimenshan')` 有雪頂；`setMonth(5)` 同步道有杜鵑；`setMonth(10); selectSpot('sheding')` 有盤旋猛禽；`setMonth(11)` 草嶺古道芒花；四月幾乎全部適合、七八月推薦高山；console 無錯誤；375px `scrollWidth===clientWidth`。
