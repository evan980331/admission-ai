#!/usr/bin/env python3
import xlrd, json, re, hashlib, os
BASE=os.path.expanduser('~/workspace/admission-ai-p0-work')
SUBJ={'國文':'chinese','英文':'english','數學A':'math_a','數學B':'math_b','社會':'social','自然':'science'}
STD={'頂標':'top','前標':'front','均標':'mean','後標':'back','底標':'bottom'}
manifest=json.load(open(f'{BASE}/data/ceec/manifest-20270102.json'))
def code_of(fn,table):
    if '原得' in table: return '21'
    if '各科級分' in table: return '22'
    if '組合' in table: return '23'
    return '26'
def num(v):
    if v=='' or v is None: return None
    return float(str(v).strip())
def esc(s): return "'"+str(s).replace("'","''")+"'"
warnings=[]; str_conv=0
sources=[]; subj_rows=[]; combo_rows=[]; std_rows=[]; band_rows=[]
for m in manifest:
    year=m['year']; code=code_of(m['filename'],m['table']); path=f"{BASE}/data/ceec/{m['filename']}"
    sha=hashlib.sha256(open(path,'rb').read()).hexdigest()
    assert sha==m['sha256'], m['filename']
    sid=len(sources)+1
    sources.append((sid,year,code,m['table'],m['url'],m['source_filename'],m['filename'],m['bytes'],sha))
    wb=xlrd.open_workbook(path)
    if code in ('22','23'):
        for sn in wb.sheet_names():
            sh=wb.sheet_by_name(sn)
            # blocks: header row where col1 or col7 contains subject/combo name and next row col1='人數'
            r=0
            while r<sh.nrows-2:
                if str(sh.cell_value(r+1,1)).strip()=='人數' and str(sh.cell_value(r,1)).strip():
                    names=[str(sh.cell_value(r,1)).strip(), str(sh.cell_value(r,7)).strip() if sh.ncols>7 else '']
                    # data rows until grade not numeric descending
                    rows=[]
                    rr=r+3
                    while rr<sh.nrows:
                        g=sh.cell_value(rr,0)
                        try: grade=int(float(str(g)))
                        except: break
                        rows.append(rr); rr+=1
                    for idx,name in enumerate(names):
                        if not name: continue
                        base=1+idx*6
                        vals=[]
                        for rr in rows:
                            grade=int(float(str(sh.cell_value(rr,0))))
                            cells=[sh.cell_value(rr,base+i) for i in range(6)]
                            for c in cells:
                                if isinstance(c,str) and c.strip(): str_conv+=1
                            vals.append((grade,*[num(c) for c in cells]))
                        pop=int(vals[0][3])  # cum_le at max grade
                        assert sum(int(v[1]) for v in vals)==pop, (year,code,name,sum(int(v[1]) for v in vals),pop)
                        for grade,hc,pct,cle,clep,cge,cgep in vals:
                            assert abs(pct-hc/pop*100)<=0.011,(year,name,grade,pct,hc/pop*100)
                            if code=='22':
                                subj_rows.append((year,SUBJ[name],grade,int(hc),pct,int(cle),clep,int(cge),cgep,pop,sid))
                            else:
                                parts=[SUBJ[p.strip()] for p in re.split('[、,]',name)]
                                combo_rows.append((year,'+'.join(parts),len(parts),grade,int(hc),pct,int(cle),clep,int(cge),cgep,pop,sid))
                    r=rr
                else: r+=1
    elif code=='26':
        sh=wb.sheet_by_name(wb.sheet_names()[0])
        # subject columns from row1
        cols={}
        for c in range(sh.ncols):
            v=str(sh.cell_value(1,c)).strip()
            if v in SUBJ: cols[SUBJ[v]]=c
        # find year block start: col0 == year
        start=None
        for r in range(sh.nrows):
            if sh.cell_value(r,0)==float(year): start=r; break
        assert start is not None
        for i in range(5):
            r=start+i; std=STD[str(sh.cell_value(r,1)).strip()]
            for subj,c in cols.items():
                g=num(sh.cell_value(r,c)); p=num(sh.cell_value(r,c+1))
                if g is None: warnings.append(f'{year} std {subj} {std} null'); continue
                std_rows.append((year,subj,std,int(g),p,sid))
        # residual check
        for r in range(sh.nrows):
            if sh.cell_value(r,0)==90.0: warnings.append(f'{year} 26 residual 90 row {r} discarded')
    elif code=='21':
        sh=wb.sheet_by_name(wb.sheet_names()[0])
        cols={}
        for c in range(sh.ncols):
            v=str(sh.cell_value(2,c)).strip()
            if v in SUBJ: cols[SUBJ[v]]=c
        intervals={s:num(sh.cell_value(3,c)) for s,c in cols.items()}
        for r in range(5,21):
            grade=int(sh.cell_value(r,0))
            for subj,c in cols.items():
                text=str(sh.cell_value(r,c)).strip()
                mm=re.match(r'([\d.]+)＜X≦\s*([\d.]+)',text)
                if not mm:
                    m0=re.match(r'X\s*=\s*([\d.]+)',text)
                    assert m0, text
                    band_rows.append((year,subj,grade,intervals[subj],None,float(m0.group(1)),None,text,sid))
                else:
                    lo,hi=float(mm.group(1)),float(mm.group(2))
                    band_rows.append((year,subj,grade,intervals[subj],lo,hi,hi if grade==15 else None,text,sid))
print('sources',len(sources),'subj',len(subj_rows),'combo',len(combo_rows),'std',len(std_rows),'band',len(band_rows),'str_conv',str_conv)
print('warnings',warnings[:20],len(warnings))
combos=set((r[0],r[1]) for r in combo_rows); print('combos per year',{y:len([c for c in combos if c[0]==y]) for y in range(111,116)})
json.dump({'sources':sources,'subj':subj_rows,'combo':combo_rows,'std':std_rows,'band':band_rows,'warnings':warnings,'str_conv':str_conv},open(f'{BASE}/reports/ceec-parsed.json','w'),ensure_ascii=False)
# SQL
def vals(rows,fmt):
    out=[]
    for i in range(0,len(rows),500):
        out.append('INSERT INTO %s VALUES\n'%fmt[0]+',\n'.join(fmt[1](r) for r in rows[i:i+500])+';')
    return out
sql=[]
sql.append("""CREATE TABLE IF NOT EXISTS ceec_source_files(id int PRIMARY KEY, academic_year int NOT NULL, table_code text NOT NULL, table_name text NOT NULL, source_url text NOT NULL, source_filename text, local_filename text, bytes int, sha256 text, retrieved_at date NOT NULL DEFAULT DATE '2027-01-02', parser_version text NOT NULL DEFAULT 'ceec_parse_load v1', provenance text NOT NULL DEFAULT 'ceec_official', license_note text NOT NULL DEFAULT 'CEEC all rights reserved; internal research, attribution; raw XLS not in public repo');
CREATE TABLE IF NOT EXISTS ceec_gsat_subject_distribution(academic_year int NOT NULL, subject text NOT NULL, grade int NOT NULL, headcount int NOT NULL, pct_points numeric, cum_le_count int, cum_le_pct numeric, cum_ge_count int, cum_ge_pct numeric, population int NOT NULL, source_file_id int REFERENCES ceec_source_files(id), provenance text NOT NULL DEFAULT 'ceec_official', PRIMARY KEY(academic_year,subject,grade));
CREATE TABLE IF NOT EXISTS ceec_gsat_combo_distribution(academic_year int NOT NULL, combo_key text NOT NULL, combo_size int NOT NULL, total_grade int NOT NULL, headcount int NOT NULL, pct_points numeric, cum_le_count int, cum_le_pct numeric, cum_ge_count int, cum_ge_pct numeric, population int NOT NULL, source_file_id int REFERENCES ceec_source_files(id), provenance text NOT NULL DEFAULT 'ceec_official', PRIMARY KEY(academic_year,combo_key,total_grade));
CREATE TABLE IF NOT EXISTS ceec_gsat_score_standards(academic_year int NOT NULL, subject text NOT NULL, standard text NOT NULL, grade int, pct_ge numeric, basis text NOT NULL DEFAULT 'pre_discipline', source_file_id int REFERENCES ceec_source_files(id), provenance text NOT NULL DEFAULT 'ceec_official', PRIMARY KEY(academic_year,subject,standard));
CREATE TABLE IF NOT EXISTS ceec_gsat_raw_score_bands(academic_year int NOT NULL, subject text NOT NULL, grade int NOT NULL, grade_interval numeric, raw_lower_exclusive numeric, raw_upper_inclusive numeric, raw_max numeric, band_text text, source_file_id int REFERENCES ceec_source_files(id), provenance text NOT NULL DEFAULT 'ceec_official', PRIMARY KEY(academic_year,subject,grade));
COMMENT ON TABLE ceec_gsat_combo_distribution IS 'population=registered for combo and attended at least one subject (111 note; 112-115 definition inferred BLOCKED-3); NOT personal-application applicants';
COMMENT ON TABLE ceec_gsat_subject_distribution IS 'population=subject attendees; NOT personal-application applicants';""")
def n(v): return 'NULL' if v is None else str(v)
sql+=vals(sources,('ceec_source_files(id,academic_year,table_code,table_name,source_url,source_filename,local_filename,bytes,sha256)',lambda r:f"({r[0]},{r[1]},{esc(r[2])},{esc(r[3])},{esc(r[4])},{esc(r[5])},{esc(r[6])},{r[7]},{esc(r[8])})"))
sql+=vals(subj_rows,('ceec_gsat_subject_distribution(academic_year,subject,grade,headcount,pct_points,cum_le_count,cum_le_pct,cum_ge_count,cum_ge_pct,population,source_file_id)',lambda r:f"({r[0]},{esc(r[1])},{r[2]},{r[3]},{n(r[4])},{r[5]},{n(r[6])},{r[7]},{n(r[8])},{r[9]},{r[10]})"))
sql+=vals(combo_rows,('ceec_gsat_combo_distribution(academic_year,combo_key,combo_size,total_grade,headcount,pct_points,cum_le_count,cum_le_pct,cum_ge_count,cum_ge_pct,population,source_file_id)',lambda r:f"({r[0]},{esc(r[1])},{r[2]},{r[3]},{r[4]},{n(r[5])},{r[6]},{n(r[7])},{r[8]},{n(r[9])},{r[10]},{r[11]})"))
sql+=vals(std_rows,('ceec_gsat_score_standards(academic_year,subject,standard,grade,pct_ge,source_file_id)',lambda r:f"({r[0]},{esc(r[1])},{esc(r[2])},{n(r[3])},{n(r[4])},{r[5]})"))
sql+=vals(band_rows,('ceec_gsat_raw_score_bands(academic_year,subject,grade,grade_interval,raw_lower_exclusive,raw_upper_inclusive,raw_max,band_text,source_file_id)',lambda r:f"({r[0]},{esc(r[1])},{r[2]},{n(r[3])},{n(r[4])},{n(r[5])},{n(r[6])},{esc(r[7])},{r[8]})"))
sql.append(f"""DO $$ BEGIN
 ASSERT (SELECT count(*) FROM ceec_source_files)=20;
 ASSERT (SELECT count(*) FROM ceec_gsat_subject_distribution)={len(subj_rows)};
 ASSERT (SELECT count(*) FROM ceec_gsat_combo_distribution)={len(combo_rows)};
 ASSERT (SELECT count(*) FROM ceec_gsat_score_standards)={len(std_rows)};
 ASSERT (SELECT count(*) FROM ceec_gsat_raw_score_bands)={len(band_rows)};
 ASSERT (SELECT count(DISTINCT combo_key) FROM ceec_gsat_combo_distribution WHERE academic_year=115)=50;
END $$;""")
open(f'{BASE}/sql/ceec-load-20270103.sql','w').write('\n'.join(sql))
print('sql bytes',os.path.getsize(f'{BASE}/sql/ceec-load-20270103.sql'))
