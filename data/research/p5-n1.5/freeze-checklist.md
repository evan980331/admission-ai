# 凍結與 SHA 稽核清單（工具已測，人待命）

凍結者不判讀內容，只跑工具、登記、封存。

- [ ] 收覆核簽名表單（001／002 任一）。
- [ ] 跑 `python scripts/p5n13-freeze.py --seal <表單> --outdir data/research/p5-n1.3`
     （或 p5-n1.5/sealed/，二選一先定；預設沿用 p5-n1.3 目錄）。
- [ ] 通過：取得 `gt-*-sealed-<UTC>.csv`＋manifest，登記 SHA＋時間＋人員。
- [ ] 失敗：照缺項退回（未完成／無名／狀態非法），不手動放行。
- [ ] 跑 `--verify` 重算確認 OK；抽改一位元組應報 TAMPERED（工具已測）。
- [ ] 封存後才准揭露 OCR 比對；比對程式只讀封存檔。
- [ ] Agent／謄寫者皆不得在凍結後改檔；改即重走全流程。
