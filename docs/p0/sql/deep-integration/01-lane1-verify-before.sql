-- lane1 before verification: expect 0 rows (241 guards)
SELECT 8316 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=8316 AND NOT (sieve_2 IS NOT DISTINCT FROM '(國文+數學A)17')
UNION ALL
SELECT 3476 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=3476 AND NOT (sieve_2 IS NOT DISTINCT FROM '(國文+數學A)19')
UNION ALL
SELECT 5913 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=5913 AND NOT (sieve_2 IS NOT DISTINCT FROM '(國文+數學A)19')
UNION ALL
SELECT 1134 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=1134 AND NOT (sieve_2 IS NOT DISTINCT FROM '(國文+數學A)26')
UNION ALL
SELECT 8546 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8546 AND NOT (sieve_1 IS NOT DISTINCT FROM '(國文+英文)16')
UNION ALL
SELECT 2013 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=2013 AND NOT (sieve_1 IS NOT DISTINCT FROM '(國文+英文+數學B+社會)1')
UNION ALL
SELECT 583 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=583 AND NOT (sieve_2 IS NOT DISTINCT FROM '(國文+英文+社會)1')
UNION ALL
SELECT 7587 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=7587 AND NOT (sieve_1 IS NOT DISTINCT FROM '(國文+英文+社會)3')
UNION ALL
SELECT 634 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=634 AND NOT (sieve_1 IS NOT DISTINCT FROM '(國文+英文+社會)5')
UNION ALL
SELECT 1138 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1138 AND NOT (sieve_1 IS NOT DISTINCT FROM '(國文+英文+自然)1')
UNION ALL
SELECT 4513 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=4513 AND NOT (sieve_1 IS NOT DISTINCT FROM '(數學A)18')
UNION ALL
SELECT 1514 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1514 AND NOT (sieve_1 IS NOT DISTINCT FROM '(數學B+社會)2')
UNION ALL
SELECT 1144 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=1144 AND NOT (sieve_2 IS NOT DISTINCT FROM '(英文+數學A)13')
UNION ALL
SELECT 543 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=543 AND NOT (sieve_2 IS NOT DISTINCT FROM '(英文+數學A)29')
UNION ALL
SELECT 544 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=544 AND NOT (sieve_2 IS NOT DISTINCT FROM '(英文+數學A)29')
UNION ALL
SELECT 7446 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=7446 AND NOT (sieve_2 IS NOT DISTINCT FROM '(英文+數學A)29')
UNION ALL
SELECT 7308 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=7308 AND NOT (sieve_1 IS NOT DISTINCT FROM '(英文+數學A+自然)1')
UNION ALL
SELECT 7451 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=7451 AND NOT (sieve_1 IS NOT DISTINCT FROM '(英文+自然)8')
UNION ALL
SELECT 813 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=813 AND NOT (sieve_2 IS NOT DISTINCT FROM '主修53')
UNION ALL
SELECT 815 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=815 AND NOT (sieve_2 IS NOT DISTINCT FROM '主修53.3')
UNION ALL
SELECT 4499 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=4499 AND NOT (sieve_1 IS NOT DISTINCT FROM '主修6.64')
UNION ALL
SELECT 6665 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6665 AND NOT (sieve_1 IS NOT DISTINCT FROM '主修7')
UNION ALL
SELECT 9023 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=9023 AND NOT (sieve_1 IS NOT DISTINCT FROM '主修7.43')
UNION ALL
SELECT 9376 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=9376 AND NOT (sieve_1 IS NOT DISTINCT FROM '主修7.64')
UNION ALL
SELECT 6746 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6746 AND NOT (sieve_1 IS NOT DISTINCT FROM '主修76.14')
UNION ALL
SELECT 1913 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1913 AND NOT (sieve_1 IS NOT DISTINCT FROM '主修76.3')
UNION ALL
SELECT 9114 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=9114 AND NOT (sieve_1 IS NOT DISTINCT FROM '主修79.21')
UNION ALL
SELECT 8635 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8635 AND NOT (sieve_1 IS NOT DISTINCT FROM '主修79.33')
UNION ALL
SELECT 1234 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=1234 AND NOT (sieve_2 IS NOT DISTINCT FROM '主修8')
UNION ALL
SELECT 1190 AS id, 'sieve_5' AS field, sieve_5::text AS cur FROM sieve_standard_ocr WHERE id=1190 AND NOT (sieve_5 IS NOT DISTINCT FROM '創意表現34')
UNION ALL
SELECT 402 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=402 AND NOT (sieve_2 IS NOT DISTINCT FROM '創意表現7')
UNION ALL
SELECT 1129 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=1129 AND NOT (sieve_2 IS NOT DISTINCT FROM '國10')
UNION ALL
SELECT 1128 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=1128 AND NOT (sieve_2 IS NOT DISTINCT FROM '國12')
UNION ALL
SELECT 2297 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=2297 AND NOT (sieve_2 IS NOT DISTINCT FROM '國4')
UNION ALL
SELECT 1570 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1570 AND NOT (sieve_1 IS NOT DISTINCT FROM '國6')
UNION ALL
SELECT 1573 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1573 AND NOT (sieve_1 IS NOT DISTINCT FROM '國6')
UNION ALL
SELECT 1905 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1905 AND NOT (sieve_1 IS NOT DISTINCT FROM '國6')
UNION ALL
SELECT 1452 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1452 AND NOT (sieve_1 IS NOT DISTINCT FROM '國8')
UNION ALL
SELECT 1462 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=1462 AND NOT (sieve_3 IS NOT DISTINCT FROM '國8')
UNION ALL
SELECT 930 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=930 AND NOT (sieve_3 IS NOT DISTINCT FROM '國9')
UNION ALL
SELECT 1190 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=1190 AND NOT (sieve_3 IS NOT DISTINCT FROM '國9')
UNION ALL
SELECT 1421 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1421 AND NOT (sieve_1 IS NOT DISTINCT FROM '國9')
UNION ALL
SELECT 2018 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=2018 AND NOT (sieve_1 IS NOT DISTINCT FROM '國9')
UNION ALL
SELECT 2172 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=2172 AND NOT (sieve_3 IS NOT DISTINCT FROM '國9')
UNION ALL
SELECT 2174 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=2174 AND NOT (sieve_1 IS NOT DISTINCT FROM '國9')
UNION ALL
SELECT 3876 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=3876 AND NOT (sieve_3 IS NOT DISTINCT FROM '國9')
UNION ALL
SELECT 4439 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=4439 AND NOT (sieve_1 IS NOT DISTINCT FROM '國9')
UNION ALL
SELECT 4713 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=4713 AND NOT (sieve_1 IS NOT DISTINCT FROM '國9')
UNION ALL
SELECT 6864 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6864 AND NOT (sieve_1 IS NOT DISTINCT FROM '國9')
UNION ALL
SELECT 7358 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=7358 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文+英2')
UNION ALL
SELECT 3968 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=3968 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文+英文)16')
UNION ALL
SELECT 3950 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=3950 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文+英文)5')
UNION ALL
SELECT 4461 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=4461 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文+英文16')
UNION ALL
SELECT 4391 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=4391 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文1')
UNION ALL
SELECT 4401 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=4401 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文1')
UNION ALL
SELECT 6533 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6533 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文1')
UNION ALL
SELECT 6615 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6615 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文1')
UNION ALL
SELECT 7168 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=7168 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文1')
UNION ALL
SELECT 4383 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=4383 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文12')
UNION ALL
SELECT 4390 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=4390 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文12')
UNION ALL
SELECT 6547 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6547 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文12')
UNION ALL
SELECT 8919 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8919 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文13')
UNION ALL
SELECT 8960 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8960 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文13')
UNION ALL
SELECT 5726 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=5726 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文14')
UNION ALL
SELECT 6118 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6118 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文15')
UNION ALL
SELECT 6611 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6611 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文15')
UNION ALL
SELECT 8312 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8312 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文15')
UNION ALL
SELECT 8911 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8911 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文4')
UNION ALL
SELECT 8922 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8922 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文4')
UNION ALL
SELECT 7153 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=7153 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文6')
UNION ALL
SELECT 8895 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8895 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文6')
UNION ALL
SELECT 8913 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8913 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文8')
UNION ALL
SELECT 7156 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=7156 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文9')
UNION ALL
SELECT 9492 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=9492 AND NOT (sieve_1 IS NOT DISTINCT FROM '國文9')
UNION ALL
SELECT 2279 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=2279 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社1')
UNION ALL
SELECT 4718 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=4718 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社14')
UNION ALL
SELECT 6410 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=6410 AND NOT (sieve_3 IS NOT DISTINCT FROM '國社14')
UNION ALL
SELECT 9251 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=9251 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社14')
UNION ALL
SELECT 7132 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=7132 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社18')
UNION ALL
SELECT 8872 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8872 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社18')
UNION ALL
SELECT 832 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=832 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社2')
UNION ALL
SELECT 2323 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=2323 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社2')
UNION ALL
SELECT 4705 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=4705 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社21')
UNION ALL
SELECT 9554 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=9554 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社24')
UNION ALL
SELECT 6489 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6489 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社26')
UNION ALL
SELECT 9552 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=9552 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社26')
UNION ALL
SELECT 8179 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8179 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社27')
UNION ALL
SELECT 6245 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=6245 AND NOT (sieve_2 IS NOT DISTINCT FROM '國社28')
UNION ALL
SELECT 6594 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6594 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社28')
UNION ALL
SELECT 3746 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=3746 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社29')
UNION ALL
SELECT 5935 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=5935 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社29')
UNION ALL
SELECT 3334 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=3334 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社31')
UNION ALL
SELECT 6106 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6106 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社32')
UNION ALL
SELECT 8309 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8309 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社32')
UNION ALL
SELECT 1383 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1383 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社33')
UNION ALL
SELECT 3668 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=3668 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社33')
UNION ALL
SELECT 2938 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=2938 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社35')
UNION ALL
SELECT 3740 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=3740 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社35')
UNION ALL
SELECT 5379 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=5379 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社35')
UNION ALL
SELECT 91 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=91 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社36')
UNION ALL
SELECT 5780 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=5780 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社36')
UNION ALL
SELECT 5781 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=5781 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社36')
UNION ALL
SELECT 2181 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=2181 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社38')
UNION ALL
SELECT 90 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=90 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社39')
UNION ALL
SELECT 2180 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=2180 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社39')
UNION ALL
SELECT 6120 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6120 AND NOT (sieve_1 IS NOT DISTINCT FROM '國社39')
UNION ALL
SELECT 1731 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1731 AND NOT (sieve_1 IS NOT DISTINCT FROM '國自1')
UNION ALL
SELECT 3283 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=3283 AND NOT (sieve_1 IS NOT DISTINCT FROM '國自11')
UNION ALL
SELECT 6595 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6595 AND NOT (sieve_1 IS NOT DISTINCT FROM '國自17')
UNION ALL
SELECT 4368 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=4368 AND NOT (sieve_1 IS NOT DISTINCT FROM '國自19')
UNION ALL
SELECT 9358 AS id, 'sieve_4' AS field, sieve_4::text AS cur FROM sieve_standard_ocr WHERE id=9358 AND NOT (sieve_4 IS NOT DISTINCT FROM '國自2')
UNION ALL
SELECT 5720 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=5720 AND NOT (sieve_1 IS NOT DISTINCT FROM '國自22')
UNION ALL
SELECT 5933 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=5933 AND NOT (sieve_1 IS NOT DISTINCT FROM '國自29')
UNION ALL
SELECT 6797 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6797 AND NOT (sieve_1 IS NOT DISTINCT FROM '國自33')
UNION ALL
SELECT 564 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=564 AND NOT (sieve_1 IS NOT DISTINCT FROM '國自43')
UNION ALL
SELECT 2287 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=2287 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英13')
UNION ALL
SELECT 6778 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=6778 AND NOT (sieve_2 IS NOT DISTINCT FROM '國英26')
UNION ALL
SELECT 8611 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8611 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英28')
UNION ALL
SELECT 867 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=867 AND NOT (sieve_3 IS NOT DISTINCT FROM '國英48')
UNION ALL
SELECT 1044 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1044 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英49')
UNION ALL
SELECT 292 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=292 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數A3')
UNION ALL
SELECT 294 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=294 AND NOT (sieve_3 IS NOT DISTINCT FROM '國英數A社4')
UNION ALL
SELECT 295 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=295 AND NOT (sieve_3 IS NOT DISTINCT FROM '國英數A社4')
UNION ALL
SELECT 7591 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=7591 AND NOT (sieve_3 IS NOT DISTINCT FROM '國英數A社42')
UNION ALL
SELECT 9287 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=9287 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數A社42')
UNION ALL
SELECT 7790 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=7790 AND NOT (sieve_3 IS NOT DISTINCT FROM '國英數A自0')
UNION ALL
SELECT 70 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=70 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數A自2')
UNION ALL
SELECT 182 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=182 AND NOT (sieve_2 IS NOT DISTINCT FROM '國英數A自2')
UNION ALL
SELECT 565 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=565 AND NOT (sieve_2 IS NOT DISTINCT FROM '國英數A自2')
UNION ALL
SELECT 165 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=165 AND NOT (sieve_2 IS NOT DISTINCT FROM '國英數A自3')
UNION ALL
SELECT 218 AS id, 'sieve_4' AS field, sieve_4::text AS cur FROM sieve_standard_ocr WHERE id=218 AND NOT (sieve_4 IS NOT DISTINCT FROM '國英數A自3')
UNION ALL
SELECT 590 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=590 AND NOT (sieve_3 IS NOT DISTINCT FROM '國英數A自3')
UNION ALL
SELECT 56 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=56 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數A自4')
UNION ALL
SELECT 112 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=112 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數A自4')
UNION ALL
SELECT 731 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=731 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數A自4')
UNION ALL
SELECT 1035 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1035 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數A自4')
UNION ALL
SELECT 1089 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1089 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數A自4')
UNION ALL
SELECT 1090 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1090 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數A自4')
UNION ALL
SELECT 2388 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=2388 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數A自4')
UNION ALL
SELECT 4899 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=4899 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數A自42')
UNION ALL
SELECT 7334 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=7334 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數A自42')
UNION ALL
SELECT 73 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=73 AND NOT (sieve_2 IS NOT DISTINCT FROM '國英數A自5')
UNION ALL
SELECT 593 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=593 AND NOT (sieve_2 IS NOT DISTINCT FROM '國英數A自5')
UNION ALL
SELECT 72 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=72 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數A自6')
UNION ALL
SELECT 6169 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=6169 AND NOT (sieve_2 IS NOT DISTINCT FROM '國英數B23')
UNION ALL
SELECT 3127 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=3127 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數B社3')
UNION ALL
SELECT 1024 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1024 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數B社4')
UNION ALL
SELECT 1340 AS id, 'sieve_4' AS field, sieve_4::text AS cur FROM sieve_standard_ocr WHERE id=1340 AND NOT (sieve_4 IS NOT DISTINCT FROM '國英數B社4')
UNION ALL
SELECT 1254 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1254 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數B社5')
UNION ALL
SELECT 2084 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=2084 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數B社5')
UNION ALL
SELECT 1461 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1461 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英數B自13')
UNION ALL
SELECT 8317 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=8317 AND NOT (sieve_2 IS NOT DISTINCT FROM '國英社2')
UNION ALL
SELECT 8705 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8705 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英社23')
UNION ALL
SELECT 1253 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1253 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英社3')
UNION ALL
SELECT 1265 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1265 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英社3')
UNION ALL
SELECT 8310 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8310 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英社3')
UNION ALL
SELECT 8706 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8706 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英社4')
UNION ALL
SELECT 1053 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1053 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英社自2')
UNION ALL
SELECT 7847 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=7847 AND NOT (sieve_1 IS NOT DISTINCT FROM '國英自43')
UNION ALL
SELECT 3077 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=3077 AND NOT (sieve_2 IS NOT DISTINCT FROM '國英自8')
UNION ALL
SELECT 5276 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=5276 AND NOT (sieve_1 IS NOT DISTINCT FROM '彩繪技法7')
UNION ALL
SELECT 5348 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=5348 AND NOT (sieve_3 IS NOT DISTINCT FROM '數7')
UNION ALL
SELECT 5035 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=5035 AND NOT (sieve_2 IS NOT DISTINCT FROM '數A11')
UNION ALL
SELECT 586 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=586 AND NOT (sieve_1 IS NOT DISTINCT FROM '數學A)18')
UNION ALL
SELECT 578 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=578 AND NOT (sieve_1 IS NOT DISTINCT FROM '數學A)25')
UNION ALL
SELECT 5747 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=5747 AND NOT (sieve_1 IS NOT DISTINCT FROM '數學A+自然)23')
UNION ALL
SELECT 7049 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=7049 AND NOT (sieve_1 IS NOT DISTINCT FROM '數學B)15')
UNION ALL
SELECT 5856 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=5856 AND NOT (sieve_2 IS NOT DISTINCT FROM '數學B0')
UNION ALL
SELECT 2526 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=2526 AND NOT (sieve_2 IS NOT DISTINCT FROM '數學B1')
UNION ALL
SELECT 5929 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=5929 AND NOT (sieve_1 IS NOT DISTINCT FROM '社會)34')
UNION ALL
SELECT 3013 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=3013 AND NOT (sieve_1 IS NOT DISTINCT FROM '社會)35')
UNION ALL
SELECT 584 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=584 AND NOT (sieve_1 IS NOT DISTINCT FROM '社會1')
UNION ALL
SELECT 8881 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8881 AND NOT (sieve_1 IS NOT DISTINCT FROM '社會14')
UNION ALL
SELECT 589 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=589 AND NOT (sieve_1 IS NOT DISTINCT FROM '社會7')
UNION ALL
SELECT 1945 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=1945 AND NOT (sieve_2 IS NOT DISTINCT FROM '素描7')
UNION ALL
SELECT 2674 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=2674 AND NOT (sieve_3 IS NOT DISTINCT FROM '自11')
UNION ALL
SELECT 3178 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=3178 AND NOT (sieve_3 IS NOT DISTINCT FROM '自13')
UNION ALL
SELECT 4858 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=4858 AND NOT (sieve_2 IS NOT DISTINCT FROM '自9')
UNION ALL
SELECT 72 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=72 AND NOT (sieve_2 IS NOT DISTINCT FROM '自然)30')
UNION ALL
SELECT 565 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=565 AND NOT (sieve_1 IS NOT DISTINCT FROM '自然)31')
UNION ALL
SELECT 200 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=200 AND NOT (sieve_1 IS NOT DISTINCT FROM '自然)37')
UNION ALL
SELECT 568 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=568 AND NOT (sieve_1 IS NOT DISTINCT FROM '自然)39')
UNION ALL
SELECT 569 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=569 AND NOT (sieve_1 IS NOT DISTINCT FROM '自然)39')
UNION ALL
SELECT 573 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=573 AND NOT (sieve_1 IS NOT DISTINCT FROM '自然)39')
UNION ALL
SELECT 1132 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=1132 AND NOT (sieve_2 IS NOT DISTINCT FROM '自然)4')
UNION ALL
SELECT 14 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=14 AND NOT (sieve_1 IS NOT DISTINCT FROM '自然)40')
UNION ALL
SELECT 58 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=58 AND NOT (sieve_1 IS NOT DISTINCT FROM '自然)43')
UNION ALL
SELECT 8921 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8921 AND NOT (sieve_1 IS NOT DISTINCT FROM '自然7')
UNION ALL
SELECT 118 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=118 AND NOT (sieve_1 IS NOT DISTINCT FROM '英12')
UNION ALL
SELECT 1130 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=1130 AND NOT (sieve_1 IS NOT DISTINCT FROM '英12')
UNION ALL
SELECT 664 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=664 AND NOT (sieve_1 IS NOT DISTINCT FROM '英3')
UNION ALL
SELECT 1191 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=1191 AND NOT (sieve_2 IS NOT DISTINCT FROM '英3')
UNION ALL
SELECT 828 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=828 AND NOT (sieve_1 IS NOT DISTINCT FROM '英6')
UNION ALL
SELECT 951 AS id, 'sieve_3' AS field, sieve_3::text AS cur FROM sieve_standard_ocr WHERE id=951 AND NOT (sieve_3 IS NOT DISTINCT FROM '英8')
UNION ALL
SELECT 1131 AS id, 'sieve_2' AS field, sieve_2::text AS cur FROM sieve_standard_ocr WHERE id=1131 AND NOT (sieve_2 IS NOT DISTINCT FROM '英8')
UNION ALL
SELECT 8407 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=8407 AND NOT (sieve_1 IS NOT DISTINCT FROM '英9')
UNION ALL
SELECT 7992 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=7992 AND NOT (sieve_1 IS NOT DISTINCT FROM '英數A4')
UNION ALL
SELECT 3161 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=3161 AND NOT (sieve_1 IS NOT DISTINCT FROM '英數A自43')
UNION ALL
SELECT 6325 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=6325 AND NOT (sieve_1 IS NOT DISTINCT FROM '英文+數學B)3')
UNION ALL
SELECT 5919 AS id, 'sieve_4' AS field, sieve_4::text AS cur FROM sieve_standard_ocr WHERE id=5919 AND NOT (sieve_4 IS NOT DISTINCT FROM '英文1')
UNION ALL
SELECT 3657 AS id, 'sieve_1' AS field, sieve_1::text AS cur FROM sieve_standard_ocr WHERE id=3657 AND NOT (sieve_1 IS NOT DISTINCT FROM '體育百分等級30.73')
UNION ALL
SELECT 198 AS id, 'dept_code' AS field, dept_code::text AS cur FROM sieve_standard_ocr WHERE id=198 AND NOT (dept_code IS NOT DISTINCT FROM '004002')
UNION ALL
SELECT 3281 AS id, 'dept_code' AS field, dept_code::text AS cur FROM sieve_standard_ocr WHERE id=3281 AND NOT (dept_code IS NOT DISTINCT FROM '019612')
UNION ALL
SELECT 3287 AS id, 'dept_code' AS field, dept_code::text AS cur FROM sieve_standard_ocr WHERE id=3287 AND NOT (dept_code IS NOT DISTINCT FROM '019672')
UNION ALL
SELECT 5720 AS id, 'dept_code' AS field, dept_code::text AS cur FROM sieve_standard_ocr WHERE id=5720 AND NOT (dept_code IS NOT DISTINCT FROM '019612')
UNION ALL
SELECT 5726 AS id, 'dept_code' AS field, dept_code::text AS cur FROM sieve_standard_ocr WHERE id=5726 AND NOT (dept_code IS NOT DISTINCT FROM '019672')
UNION ALL
SELECT 1201 AS id, 'dept_code' AS field, dept_code::text AS cur FROM sieve_standard_ocr WHERE id=1201 AND NOT (dept_code IS NOT DISTINCT FROM '032002')
UNION ALL
SELECT 1344 AS id, 'dept_code' AS field, dept_code::text AS cur FROM sieve_standard_ocr WHERE id=1344 AND NOT (dept_code IS NOT DISTINCT FROM '035002')
UNION ALL
SELECT 4305 AS id, 'chk_social' AS field, chk_social::text AS cur FROM sieve_standard_ocr WHERE id=4305 AND NOT (chk_social IS NOT DISTINCT FROM '--')
UNION ALL
SELECT 4307 AS id, 'mul_chinese' AS field, mul_chinese::text AS cur FROM sieve_standard_ocr WHERE id=4307 AND NOT (mul_chinese IS NOT DISTINCT FROM 1)
UNION ALL
SELECT 4307 AS id, 'mul_english' AS field, mul_english::text AS cur FROM sieve_standard_ocr WHERE id=4307 AND NOT (mul_english IS NOT DISTINCT FROM 1)
UNION ALL
SELECT 4308 AS id, 'chk_chinese' AS field, chk_chinese::text AS cur FROM sieve_standard_ocr WHERE id=4308 AND NOT (chk_chinese IS NOT DISTINCT FROM '--')
UNION ALL
SELECT 4308 AS id, 'chk_english' AS field, chk_english::text AS cur FROM sieve_standard_ocr WHERE id=4308 AND NOT (chk_english IS NOT DISTINCT FROM '均標')
UNION ALL
SELECT 4308 AS id, 'chk_social' AS field, chk_social::text AS cur FROM sieve_standard_ocr WHERE id=4308 AND NOT (chk_social IS NOT DISTINCT FROM '均標')
UNION ALL
SELECT 4308 AS id, 'mul_chinese' AS field, mul_chinese::text AS cur FROM sieve_standard_ocr WHERE id=4308 AND NOT (mul_chinese IS NOT DISTINCT FROM NULL)
UNION ALL
SELECT 4308 AS id, 'mul_english' AS field, mul_english::text AS cur FROM sieve_standard_ocr WHERE id=4308 AND NOT (mul_english IS NOT DISTINCT FROM NULL)
UNION ALL
SELECT 4308 AS id, 'mul_math_b' AS field, mul_math_b::text AS cur FROM sieve_standard_ocr WHERE id=4308 AND NOT (mul_math_b IS NOT DISTINCT FROM 1)
UNION ALL
SELECT 4308 AS id, 'mul_social' AS field, mul_social::text AS cur FROM sieve_standard_ocr WHERE id=4308 AND NOT (mul_social IS NOT DISTINCT FROM NULL)
UNION ALL
SELECT 4309 AS id, 'chk_chinese' AS field, chk_chinese::text AS cur FROM sieve_standard_ocr WHERE id=4309 AND NOT (chk_chinese IS NOT DISTINCT FROM '--')
UNION ALL
SELECT 4309 AS id, 'chk_english' AS field, chk_english::text AS cur FROM sieve_standard_ocr WHERE id=4309 AND NOT (chk_english IS NOT DISTINCT FROM '均標')
UNION ALL
SELECT 4309 AS id, 'chk_social' AS field, chk_social::text AS cur FROM sieve_standard_ocr WHERE id=4309 AND NOT (chk_social IS NOT DISTINCT FROM '均標')
UNION ALL
SELECT 4309 AS id, 'mul_chinese' AS field, mul_chinese::text AS cur FROM sieve_standard_ocr WHERE id=4309 AND NOT (mul_chinese IS NOT DISTINCT FROM NULL)
UNION ALL
SELECT 4309 AS id, 'mul_english' AS field, mul_english::text AS cur FROM sieve_standard_ocr WHERE id=4309 AND NOT (mul_english IS NOT DISTINCT FROM NULL)
UNION ALL
SELECT 4309 AS id, 'mul_math_b' AS field, mul_math_b::text AS cur FROM sieve_standard_ocr WHERE id=4309 AND NOT (mul_math_b IS NOT DISTINCT FROM 1)
UNION ALL
SELECT 4309 AS id, 'mul_social' AS field, mul_social::text AS cur FROM sieve_standard_ocr WHERE id=4309 AND NOT (mul_social IS NOT DISTINCT FROM NULL)
UNION ALL
SELECT 6744 AS id, 'chk_chinese' AS field, chk_chinese::text AS cur FROM sieve_standard_ocr WHERE id=6744 AND NOT (chk_chinese IS NOT DISTINCT FROM '--')
UNION ALL
SELECT 6744 AS id, 'chk_english' AS field, chk_english::text AS cur FROM sieve_standard_ocr WHERE id=6744 AND NOT (chk_english IS NOT DISTINCT FROM '均標')
UNION ALL
SELECT 6744 AS id, 'chk_social' AS field, chk_social::text AS cur FROM sieve_standard_ocr WHERE id=6744 AND NOT (chk_social IS NOT DISTINCT FROM '均標')
UNION ALL
SELECT 6744 AS id, 'mul_chinese' AS field, mul_chinese::text AS cur FROM sieve_standard_ocr WHERE id=6744 AND NOT (mul_chinese IS NOT DISTINCT FROM NULL)
UNION ALL
SELECT 6744 AS id, 'mul_english' AS field, mul_english::text AS cur FROM sieve_standard_ocr WHERE id=6744 AND NOT (mul_english IS NOT DISTINCT FROM NULL)
UNION ALL
SELECT 6744 AS id, 'mul_math_b' AS field, mul_math_b::text AS cur FROM sieve_standard_ocr WHERE id=6744 AND NOT (mul_math_b IS NOT DISTINCT FROM 1)
UNION ALL
SELECT 6744 AS id, 'mul_social' AS field, mul_social::text AS cur FROM sieve_standard_ocr WHERE id=6744 AND NOT (mul_social IS NOT DISTINCT FROM NULL)
UNION ALL
SELECT 6745 AS id, 'chk_chinese' AS field, chk_chinese::text AS cur FROM sieve_standard_ocr WHERE id=6745 AND NOT (chk_chinese IS NOT DISTINCT FROM '--')
UNION ALL
SELECT 6745 AS id, 'chk_english' AS field, chk_english::text AS cur FROM sieve_standard_ocr WHERE id=6745 AND NOT (chk_english IS NOT DISTINCT FROM '均標')
UNION ALL
SELECT 6745 AS id, 'chk_social' AS field, chk_social::text AS cur FROM sieve_standard_ocr WHERE id=6745 AND NOT (chk_social IS NOT DISTINCT FROM '均標')
UNION ALL
SELECT 6745 AS id, 'mul_chinese' AS field, mul_chinese::text AS cur FROM sieve_standard_ocr WHERE id=6745 AND NOT (mul_chinese IS NOT DISTINCT FROM NULL)
UNION ALL
SELECT 6745 AS id, 'mul_english' AS field, mul_english::text AS cur FROM sieve_standard_ocr WHERE id=6745 AND NOT (mul_english IS NOT DISTINCT FROM NULL)
UNION ALL
SELECT 6745 AS id, 'mul_math_b' AS field, mul_math_b::text AS cur FROM sieve_standard_ocr WHERE id=6745 AND NOT (mul_math_b IS NOT DISTINCT FROM 15)
UNION ALL
SELECT 6745 AS id, 'mul_social' AS field, mul_social::text AS cur FROM sieve_standard_ocr WHERE id=6745 AND NOT (mul_social IS NOT DISTINCT FROM NULL)
UNION ALL
SELECT 6743 AS id, 'mul_chinese' AS field, mul_chinese::text AS cur FROM sieve_standard_ocr WHERE id=6743 AND NOT (mul_chinese IS NOT DISTINCT FROM NULL)
UNION ALL
SELECT 6743 AS id, 'mul_english' AS field, mul_english::text AS cur FROM sieve_standard_ocr WHERE id=6743 AND NOT (mul_english IS NOT DISTINCT FROM NULL);
SELECT count(*) AS sieve_rows FROM sieve_standard_ocr;
