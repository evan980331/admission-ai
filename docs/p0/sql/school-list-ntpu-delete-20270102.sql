-- Delete 4 NTPU rows whose source host robots Disallow (user approved 2027-01-02)
DO $$
DECLARE
  n_before int;
  n_target int;
  n_deleted int;
  n_after int;
  n_remaining int;
BEGIN
  SELECT count(*) INTO n_before FROM school_list_aggregate;
  IF n_before <> 2751 THEN RAISE EXCEPTION 'total before % <> 2751', n_before; END IF;
  SELECT count(*) INTO n_target FROM school_list_aggregate
   WHERE school_code='099' AND source_url LIKE 'https://cms-carrier.ntpu.edu.tw/%';
  IF n_target <> 4 THEN RAISE EXCEPTION 'target % <> 4', n_target; END IF;
  DELETE FROM school_list_aggregate
   WHERE school_code='099' AND source_url LIKE 'https://cms-carrier.ntpu.edu.tw/%';
  GET DIAGNOSTICS n_deleted = ROW_COUNT;
  IF n_deleted <> 4 THEN RAISE EXCEPTION 'deleted % <> 4', n_deleted; END IF;
  SELECT count(*) INTO n_after FROM school_list_aggregate;
  IF n_after <> 2747 THEN RAISE EXCEPTION 'total after % <> 2747', n_after; END IF;
  SELECT count(*) INTO n_remaining FROM school_list_aggregate
   WHERE school_code='099' AND source_url LIKE 'https://cms-carrier.ntpu.edu.tw/%';
  IF n_remaining <> 0 THEN RAISE EXCEPTION 'remaining % <> 0', n_remaining; END IF;
END $$;
SELECT count(*) AS total_after FROM school_list_aggregate;
SELECT count(*) AS ntpu_rows_after FROM school_list_aggregate WHERE school_code='099';
SELECT count(*) AS ntpu_target_source_after FROM school_list_aggregate WHERE school_code='099' AND source_url LIKE 'https://cms-carrier.ntpu.edu.tw/%';
SELECT parse_status, count(*) AS n FROM school_list_aggregate GROUP BY parse_status ORDER BY parse_status;
