# 114 各校榜單彙總續跑與入庫 2027-01-02

三線平行（只存彙總、無個資、waitlist省略=null、人數null、不用com、robots Disallow不抓）。
註：整合報告未附31校URL明細，三線以 registry aggregable 50校校碼序切分，另補縫隙校020/021/022/026；去重鍵(school,dept或系名,quota)。

## 結果
- Lane A 422列/5校（成大政大中國醫逢甲文化），BLOCKED 6校（臺大東吳高醫東海靜宜大同）
- Lane B 411列/8校（長庚東華臺東體育大葉銘傳北藝大華梵），BLOCKED 7校（中山臺南北市大義守世新實踐長榮）
- Lane C 668列/12校（臺藝大高雄金門高師中山醫暨南慈濟輔仁海洋亞洲佛光北醫），BLOCKED/查無：臺北大嘉義robots、玄奘連線重置、康寧馬偕需live browser、南藝大404、南華臺體中信查無
- 加既有215列（臺師大陽明交大元智中教大），合併去重 1,716列、29校、系組902
- 未確認校盤點：僅清華確認有114官方榜單待分派，其餘查無/個人查詢

## 入庫
備份分支 pre-school-list-114-20270102 (br-purple-grass-b4c8r2bs)。
單一交易+斷言載入 school_list_aggregate 年度114。
驗證：114 rows1716 schools29 depts902 waitlist_null531 actual_nonnull0；115 rows2747不變。
對帳：逢甲114正取2547備取4375、臺藝大正取297備取564與公告吻合。
