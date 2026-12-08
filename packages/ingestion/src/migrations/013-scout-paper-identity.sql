CREATE INDEX signals_paper_identity ON signals (json_extract(extra_json, '$.paperId'))
  WHERE source IN ('arxiv', 'hugging-face-papers');
